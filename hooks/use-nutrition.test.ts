// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readFoodLogsLocal, writeFoodLogsLocal } from '@/lib/nutrition/local-store'
import type { FoodLogEntry } from '@/lib/nutrition/types'
import { useNutrition } from './use-nutrition'

vi.mock('@/hooks/use-auth', () => ({ useAuth: () => ({ user: null, isAuthenticated: false }) }))

const DAY = '2026-01-02'
const entry = (id: string, day = DAY, kcal = 100): FoodLogEntry => ({
  id, eaten_at: `${day}T12:00:00.000Z`, meal: 'lunch', source: 'manual',
  items: [{ id: `${id}-item`, name: 'Soup', qty_g: 100, kcal, protein_g: 1, carbs_g: 1, fat_g: 1 }],
  total_kcal: kcal, total_protein_g: 1, total_carbs_g: 1, total_fat_g: 1,
})

async function open() {
  const { result } = renderHook(() => useNutrition(DAY))
  await waitFor(() => expect(result.current.loading).toBe(false))
  return result
}
const savedIds = () => readFoodLogsLocal().map((log) => log.id).sort()

beforeEach(() => localStorage.clear())
afterEach(cleanup)

describe('food log while signed out', () => {
  it("shows and totals only the selected day's food", async () => {
    writeFoodLogsLocal([entry('a'), entry('b', DAY, 250), entry('old', '2026-01-01')])
    const result = await open()
    expect(result.current.totals.kcal).toBe(350)
    expect(result.current.logsByMeal.lunch).toHaveLength(2)
  })

  it('saves a new entry on the device', async () => {
    const result = await open()
    await act(() => result.current.saveLog(entry('a')))
    expect(savedIds()).toEqual(['a'])
  })

  it('shows a new entry straight away', async () => {
    const result = await open()
    await act(() => result.current.saveLog(entry('a')))
    await waitFor(() => expect(result.current.totals.kcal).toBe(100))
  })

  it('keeps every entry when several are saved in a row', async () => {
    const result = await open()
    for (const id of ['a', 'b', 'c']) await act(() => result.current.saveLog(entry(id)))
    expect(savedIds()).toEqual(['a', 'b', 'c'])
    await waitFor(() => expect(result.current.logs).toHaveLength(3))
  })

  it('recalculates totals when an entry is edited', async () => {
    writeFoodLogsLocal([entry('a'), entry('old', '2026-01-01')])
    const result = await open()
    await act(() => result.current.patchLog({ ...entry('a', DAY, 300), total_kcal: 1 }))
    await waitFor(() => expect(result.current.totals.kcal).toBe(300))
    expect(savedIds()).toEqual(['a', 'old'])
  })

  it('removes one entry and keeps the rest', async () => {
    writeFoodLogsLocal([entry('a'), entry('b'), entry('old', '2026-01-01')])
    const result = await open()
    await act(() => result.current.removeLog('a'))
    expect(savedIds()).toEqual(['b', 'old'])
  })

  it("keeps other days' food when a new entry is saved", async () => {
    writeFoodLogsLocal([entry('old', '2026-01-01')])
    const result = await open()
    await act(() => result.current.saveLog(entry('a')))
    expect(savedIds()).toEqual(['a', 'old'])
  })
})
