import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { draftToGroundedItem, entryFromItems, findBestStaple, per100gFromOpenFoodFacts, recomputeItemMacros } from './grounding'
import type { FoodLogItem } from './types'

const draft = (name: string, qty_g = 100, confidence = 0.9) => ({ name, qty_g, confidence })
const manual: FoodLogItem = { id: 'x', name: 'Soup', qty_g: 200, kcal: 100, protein_g: 4, carbs_g: 10, fat_g: 2 }

describe('matching foods to known staples', () => {
  it('finds a staple by name, alias, case and punctuation', () => {
    expect(findBestStaple('PANEER!')).toMatchObject({ food: { id: 'ifct:paneer' }, score: 1 })
    expect(findBestStaple('chapati')?.food.id).toBe('ifct:roti-wheat')
    expect(findBestStaple('steamed rice')?.food.id).toBe('ifct:rice-boiled')
  })

  it('does not match an unrelated food', () => {
    expect(findBestStaple('sushi')).toBeNull()
  })

  it('does not match a name written in another script', () => {
    expect(findBestStaple('दाल')).toBeNull()
  })
})

describe('turning a detected food into a log item', () => {
  it("uses the staple's nutrients for the portion", () => {
    expect(draftToGroundedItem(draft('paneer', 50))).toMatchObject({
      name: 'Paneer', qty_g: 50, kcal: 133, protein_g: 9.2, carbs_g: 1.3, fat_g: 10.4, food_ref: 'ifct:paneer',
    })
  })

  it('gives an unknown food a rough estimate with low confidence', () => {
    const item = draftToGroundedItem(draft('sushi', 200))
    expect(item).toMatchObject({ name: 'sushi', kcal: 300, ref_source: 'manual', confidence: 0.4 })
    expect(item.food_ref).toBeUndefined()
  })
})

describe('changing a portion', () => {
  it('recalculates a staple and scales a manual item', () => {
    expect(recomputeItemMacros(draftToGroundedItem(draft('paneer')), 200)).toMatchObject({ qty_g: 200, kcal: 530 })
    expect(recomputeItemMacros(manual, 100)).toMatchObject({ qty_g: 100, kcal: 50, protein_g: 2, carbs_g: 5, fat_g: 1 })
  })

  it('scales an item that came from a barcode', () => {
    const scanned: FoodLogItem = { ...manual, food_ref: 'off:soup', ref_source: 'open_food_facts' }
    expect(recomputeItemMacros(scanned, 100)).toMatchObject({ qty_g: 100, kcal: 50 })
  })

  it('totals an entry from its items', () => {
    const entry = entryFromItems({
      id: 'e', eaten_at: '', meal: 'lunch', source: 'manual', items: [manual, manual],
    })
    expect(entry).toMatchObject({ total_kcal: 200, total_protein_g: 8, total_carbs_g: 20, total_fat_g: 4 })
  })
})

describe('Open Food Facts products', () => {
  it('converts kJ when kcal is missing and treats missing macros as zero', () => {
    expect(
      per100gFromOpenFoodFacts({ product_name: ' Bar ', nutriments: { energy_100g: 418.4 } }),
    ).toMatchObject({ name: 'Bar', kcal: 100, protein_g: 0, source: 'open_food_facts' })
  })

  it('rejects a product without a name or energy', () => {
    expect(per100gFromOpenFoodFacts({ product_name: ' ', nutriments: { 'energy-kcal_100g': 1 } })).toBeNull()
    expect(per100gFromOpenFoodFacts({ product_name: 'Bar', nutriments: {} })).toBeNull()
  })
})

describe('barcode lookup', () => {
  let lookup: typeof import('./open-food-facts').lookupBarcode
  const fetchMock = vi.fn()
  const product = (serving_size?: string) =>
    Response.json({ status: 1, product: { product_name: 'Bar', serving_size, nutriments: { 'energy-kcal_100g': 400 } } })

  beforeEach(async () => {
    vi.stubGlobal('fetch', fetchMock.mockReset())
    vi.resetModules() // results are cached in module state
    lookup = (await import('./open-food-facts')).lookupBarcode
  })
  afterEach(() => vi.unstubAllGlobals())

  it('uses the serving size, or 100 g without one', async () => {
    fetchMock.mockResolvedValueOnce(product('1 bar (40.5 g)')).mockResolvedValueOnce(product())
    expect(await lookup('111')).toMatchObject({ name: 'Bar', kcal: 162 })
    expect(await lookup('222')).toMatchObject({ qty_g: 100, kcal: 400 })
  })

  it('asks once per barcode and ignores blank ones', async () => {
    fetchMock.mockResolvedValue(product())
    await lookup('111')
    await lookup(' 111 ')
    expect(await lookup('  ')).toBeNull()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('returns nothing for an unknown product', async () => {
    fetchMock.mockResolvedValue(Response.json({ status: 0 }))
    expect(await lookup('111')).toBeNull()
  })

  it.each([
    ['a network error', () => Promise.reject(new Error('offline'))],
    ['a server error', () => Promise.resolve(new Response('', { status: 503 }))],
  ])('tries again after %s', async (_name, failure) => {
    fetchMock.mockImplementationOnce(failure).mockResolvedValueOnce(product())
    expect(await lookup('111')).toBeNull()
    expect(await lookup('111')).toMatchObject({ name: 'Bar' })
  })
})
