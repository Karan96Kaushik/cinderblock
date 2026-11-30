/** JSON Schema for Gemini structured food identification (names + grams only). */

export const foodIdentifySchema = {
  type: 'object',
  additionalProperties: false,
  required: ['items', 'meal_hint', 'notes'],
  properties: {
    meal_hint: {
      type: 'string',
      enum: ['breakfast', 'lunch', 'dinner', 'snack', 'unknown'],
    },
    notes: { type: 'string' },
    items: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['name', 'qty_g', 'confidence'],
        properties: {
          name: { type: 'string' },
          qty_g: { type: 'number' },
          confidence: { type: 'number' },
        },
      },
    },
  },
} as const

export type FoodIdentifyResponse = {
  meal_hint: 'breakfast' | 'lunch' | 'dinner' | 'snack' | 'unknown'
  notes: string
  items: Array<{ name: string; qty_g: number; confidence: number }>
}