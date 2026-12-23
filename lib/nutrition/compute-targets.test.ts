import { describe, expect, it } from 'vitest'
import { activityFactor, computeNutritionTargets } from './compute-targets'

const scan = (patch = {}) => ({ id: 'scan-1', scanned_at: '2026-01-01', bmr_kcal: 1800, ...patch })

describe('daily targets', () => {
  it('uses the scan BMR, activity and a 500 kcal deficit', () => {
    const targets = computeNutritionTargets({ bodyweightKg: 80, trainingDaysPerWeek: 4, scan: scan() })
    expect(targets).toMatchObject({
      kcal_target: 1800 * 1.55 - 500,
      protein_g_target: 144,
      deficit_kcal: 500,
      source_scan_id: 'scan-1',
    })
  })

  it('splits the calories so the macros add back up to the target', () => {
    const t = computeNutritionTargets({ bodyweightKg: 80, scan: scan() })
    const kcal = t.protein_g_target * 4 + t.carbs_g_target! * 4 + t.fat_g_target! * 9
    expect(Math.abs(kcal - t.kcal_target)).toBeLessThan(10)
  })

  it('estimates BMR from bodyweight without a usable scan, and says so', () => {
    for (const input of [null, scan({ bmr_kcal: null }), scan({ bmr_kcal: 0 })]) {
      const targets = computeNutritionTargets({ bodyweightKg: 80, scan: input })
      expect(targets.kcal_target).toBe(Math.round(1718 * 1.55 - 500))
      expect(targets.notes).toMatch(/estimated/i)
    }
  })

  it('sizes the deficit from the fat to lose, between 250 and 750', () => {
    const deficit = (fat_control_kg: number) =>
      computeNutritionTargets({ bodyweightKg: 80, scan: scan({ fat_control_kg }) }).deficit_kcal
    expect(deficit(-5)).toBe(550)
    expect(deficit(-1)).toBe(250)
    expect(deficit(-20)).toBe(750)
    expect(deficit(2)).toBe(500)
  })

  it("moves towards the scan's recommended intake only when it is far off", () => {
    const kcal = (recommended_intake_kcal: number) =>
      computeNutritionTargets({ bodyweightKg: 80, scan: scan({ recommended_intake_kcal }) }).kcal_target
    expect(kcal(2700)).toBe(2290)
    expect(kcal(2000)).toBe((2790 + 2000) / 2 - 500)
  })

  it('never goes below 1200 kcal or gives negative macros', () => {
    const targets = computeNutritionTargets({
      bodyweightKg: 200, trainingDaysPerWeek: 0, scan: scan({ bmr_kcal: 900 }),
    })
    expect(targets.kcal_target).toBe(1200)
    expect(targets.carbs_g_target).toBe(0)
    expect(targets.fat_g_target).toBe(0)
  })

  it('handles training days outside 0–7', () => {
    expect(activityFactor(-3)).toBe(1.2)
    expect(activityFactor(12)).toBe(1.9)
    expect(activityFactor(3.4)).toBe(1.55)
  })
})
