import { bcaDocumentSchema, type BcaDocument } from './schema'
import { mergeReviewFlags, runBcaSanityChecks, type SanityIssue } from './sanity'

export type BcaValidationResult =
  | {
      ok: true
      document: BcaDocument
      needsReview: boolean
      lowConfidenceFields: string[]
      sanityIssues: SanityIssue[]
    }
  | {
      ok: false
      zodError: string
      sanityIssues: SanityIssue[]
    }

export function validateBcaDocument(raw: unknown): BcaValidationResult {
  const parsed = bcaDocumentSchema.safeParse(raw)
  if (!parsed.success) {
    return {
      ok: false,
      zodError: parsed.error.message,
      sanityIssues: [],
    }
  }

  const sanityIssues = runBcaSanityChecks(parsed.data)
  const review = mergeReviewFlags(parsed.data, sanityIssues)

  const document: BcaDocument = {
    ...parsed.data,
    extraction: {
      ...parsed.data.extraction,
      lowConfidenceFields: review.lowConfidenceFields,
    },
  }

  return {
    ok: true,
    document,
    needsReview: review.needsReview,
    lowConfidenceFields: review.lowConfidenceFields,
    sanityIssues,
  }
}