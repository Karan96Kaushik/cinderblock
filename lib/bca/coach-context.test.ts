import { describe, expect, it } from 'vitest'
import { buildScanCoachContext, pickCoachScans, type CoachScanInput } from './coach-context'

function scan(date: string, patch: Partial<CoachScanInput> = {}): CoachScanInput {
  return {
    scanned_at: `${date}T09:00:00.000Z`,
    source: 'upload',
    device_brand: 'InBody',
    device_model: '570',
    weight_kg: 82,
    smm_kg: 36,
    bfm_kg: 17.6,
    pbf_pct: 21.5,
    visceral_fat_level: 8,
    bmr_kcal: 1720,
    phase_angle_deg: null,
    needs_review: false,
    extraction_confidence: 0.95,
    data: null,
    ...patch,
  }
}

const NOW = new Date('2026-12-20T12:00:00Z')

describe('buildScanCoachContext', () => {
  it('says plainly when there are no scans', () => {
    expect(buildScanCoachContext([], NOW)).toBe('No body scans on record.')
  })

  it('flags a single scan as having no trend', () => {
    const text = buildScanCoachContext([scan('2026-12-18')], NOW)
    expect(text).toContain('1 scan on record')
    expect(text).toContain('2026-12-18 (InBody 570, 2 days ago)')
    expect(text).toContain('Only one scan')
  })

  it('works out the change between the last two scans', () => {
    const text = buildScanCoachContext(
      [
        scan('2026-11-20', { weight_kg: 83.2, smm_kg: 35.8, pbf_pct: 22.6, bfm_kg: 18.8 }),
        scan('2026-12-18', { weight_kg: 82, smm_kg: 36.2, pbf_pct: 21.5, bfm_kg: 17.6 }),
      ],
      NOW,
    )
    expect(text).toContain(
      'Change since the previous scan (2026-11-20, 28 days earlier): weight -1.2 kg, skeletal muscle +0.4 kg, body fat -1.1 points, fat mass -1.2 kg, visceral fat 0.',
    )
    expect(text).not.toContain('oldest scan shown')
  })

  it('adds the change since the oldest scan when there are three or more', () => {
    const text = buildScanCoachContext(
      [scan('2026-10-01', { weight_kg: 85 }), scan('2026-11-01', { weight_kg: 83.5 }), scan('2026-12-01')],
      NOW,
    )
    expect(text).toContain('3 scans on record, newest first:')
    expect(text).toContain('Change since the previous scan (2026-11-01, 30 days earlier): weight -1.5 kg')
    expect(text).toContain('Change since the oldest scan shown (2026-10-01, 61 days earlier): weight -3 kg')
  })

  it('shows only the latest four and says how many exist', () => {
    const rows = ['2026-08-01', '2026-09-01', '2026-10-01', '2026-11-01', '2026-12-01'].map((d) => scan(d))
    const text = buildScanCoachContext(rows, NOW)
    expect(text).toContain('5 scans on record; the latest 4')
    expect(text).not.toContain('2026-08-01')
  })

  it('warns when the devices differ', () => {
    const text = buildScanCoachContext(
      [scan('2026-11-01', { device_brand: 'Tanita', device_model: 'MC-780' }), scan('2026-12-01')],
      NOW,
    )
    expect(text).toContain('Different devices')
  })

  it('names lagging segments and unchecked readings', () => {
    const text = buildScanCoachContext(
      [
        scan('2026-12-01', {
          needs_review: true,
          data: {
            segmental: [
              { segment: 'LA', leanKg: 3.1, leanPctIdeal: 86.4, fatKg: 1, fatPctIdeal: 120 },
              { segment: 'RA', leanKg: 3.4, leanPctIdeal: 98, fatKg: 1, fatPctIdeal: 110 },
            ],
          } as unknown as CoachScanInput['data'],
        }),
      ],
      NOW,
    )
    expect(text).toContain('not checked by the user')
    expect(text).toContain('Lagging: left arm (86.4% of ideal lean)')
    expect(text).not.toContain('right arm')
  })
})

describe('pickCoachScans', () => {
  it('prefers an upload over a printout history row on the same day', () => {
    const picked = pickCoachScans([
      scan('2026-12-01', { source: 'printout_history', weight_kg: 80 }),
      scan('2026-12-01', { weight_kg: 82 }),
    ])
    expect(picked).toHaveLength(1)
    expect(picked[0].source).toBe('upload')
  })

  it('keeps printout history rows on days with no upload', () => {
    const text = buildScanCoachContext(
      [scan('2026-10-01', { source: 'printout_history', bfm_kg: null }), scan('2026-12-01')],
      NOW,
    )
    expect(text).toContain('partial row from a printout history table')
  })
})
