// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createDefaultActivePlan, getActiveProgram, writeActiveProgram, invalidateActiveProgramCache } from '@/lib/active-plan'
import { activateLocalDataScope } from '@/lib/local-user-scope'
import { DEFAULT_RUNNING_PLAN } from '@/lib/running'
import { readGymLog, writeGymLog } from '@/lib/sync/storage'
import { pullAndMergeCloudConfig, pushCloudActiveProgramPlan } from './cloud-sync'
import { bindLocalDataToAccount } from './account-scope'
import { fetchRemoteActivePlan, upsertRemoteActivePlan } from './plan-sync'
import { insertProgramVersion } from './program-version-sync'

vi.mock('./plan-sync', () => ({ fetchRemoteActivePlan: vi.fn(), upsertRemoteActivePlan: vi.fn() }))
vi.mock('./settings-sync', () => ({ fetchRemoteSettings: vi.fn(async () => null), upsertRemoteSettings: vi.fn() }))
vi.mock('./program-version-sync', () => ({ insertProgramVersion: vi.fn() }))
vi.mock('./training-log-sync', () => ({ pullAndMergeTrainingLog: vi.fn() }))
vi.mock('@/lib/device-id', () => ({ migrateLegacyDeviceIdIfNeeded: vi.fn() }))

const fetchPlan = vi.mocked(fetchRemoteActivePlan)
const upsertPlan = vi.mocked(upsertRemoteActivePlan)
const planNamed = (name: string) => {
  const plan = createDefaultActivePlan(DEFAULT_RUNNING_PLAN)
  return { ...plan, programId: name, program: { ...plan.program, name } }
}
const remote = (name: string, seeded = false) => ({
  plan: planNamed(name), updatedAt: '', needsUpgrade: false, seeded,
})

beforeEach(() => {
  localStorage.clear()
  vi.clearAllMocks()
  fetchPlan.mockResolvedValue(null)
  activateLocalDataScope(null, 'session')
  activateLocalDataScope('me', 'session')
  invalidateActiveProgramCache()
})

describe('signing in', () => {
  it('uses the plan stored for the account', async () => {
    fetchPlan.mockResolvedValue(remote('Mine'))
    await pullAndMergeCloudConfig('me')
    expect(getActiveProgram().name).toBe('Mine')
    expect(upsertPlan).not.toHaveBeenCalled()
  })

  it('seeds a new account and marks it so onboarding still runs', async () => {
    await pullAndMergeCloudConfig('me')
    expect(upsertPlan).toHaveBeenCalledWith('me', expect.objectContaining({ seeded: true }))
  })

  it('keeps an onboarded plan whose upload never arrived', async () => {
    localStorage.setItem('cinderblock_onboarding_complete_v2:me', 'true')
    writeActiveProgram('custom', planNamed('Onboarded').program)
    fetchPlan.mockResolvedValue(remote('Seed', true))
    await pullAndMergeCloudConfig('me')
    expect(getActiveProgram().name).toBe('Onboarded')
    expect(upsertPlan.mock.calls[0]![1].program.name).toBe('Onboarded')
  })

  it("never uploads the previous account's plan or logs to a new one", async () => {
    writeActiveProgram('custom', planNamed('Private').program)
    writeGymLog({ '2026-01-01': {} } as never)
    bindLocalDataToAccount('someone-else')
    await pullAndMergeCloudConfig('me')
    expect(upsertPlan.mock.calls[0]![1].program.name).not.toBe('Private')
    expect(readGymLog()).toEqual({})
  })
})

describe('saving a plan', () => {
  it("does nothing while the device holds another account's data", async () => {
    bindLocalDataToAccount('someone-else')
    await pushCloudActiveProgramPlan('me', planNamed('X'))
    expect(upsertPlan).not.toHaveBeenCalled()
  })

  it('reports a failed upload, but not a failed version-history entry', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(insertProgramVersion).mockRejectedValueOnce(new Error('history down'))
    await expect(pushCloudActiveProgramPlan('me', planNamed('X'))).resolves.toBeUndefined()
    upsertPlan.mockRejectedValueOnce(new Error('offline'))
    await expect(pushCloudActiveProgramPlan('me', planNamed('X'))).rejects.toThrow('offline')
  })
})
