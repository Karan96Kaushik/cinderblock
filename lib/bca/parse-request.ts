// Relative imports: amplify/tsconfig.json has no `@/` alias, and function
// bundling resolves modules with esbuild rather than the app tsconfig.
import { createVertexClient } from '../vertex/client'
import type { CerebrasMessage } from '../cerebras/types'
import type { BcaDocument } from './schema'
import { BCA_PARSE_CONTEXT, bcaParseJsonSchema } from './json-schema'
import { validateBcaDocument } from './validate'

export async function parseBcaFromMediaBase64(args: {
  base64: string
  mimeType: string
  model?: string
}): Promise<ReturnType<typeof validateBcaDocument> & { raw?: string }> {
  const dataUrl = `data:${args.mimeType};base64,${args.base64}`
  const client = createVertexClient({ model: args.model })

  const messages: CerebrasMessage[] = [
    { role: 'system', content: BCA_PARSE_CONTEXT },
    {
      role: 'user',
      content: [
        {
          type: 'text',
          text: 'Extract all body-composition fields from this BCA report image or PDF.',
        },
        { type: 'image_url', image_url: { url: dataUrl, detail: 'high' } },
      ],
    },
  ]

  const response = await client.chatCompletion({
    model: args.model,
    messages,
    temperature: 0,
    responseFormat: {
      type: 'json_schema',
      jsonSchema: {
        name: 'bca_parse',
        strict: false,
        schema: bcaParseJsonSchema,
      },
    },
  })

  let data: BcaDocument
  try {
    data = JSON.parse(response.content) as BcaDocument
  } catch (err) {
    throw new Error(
      err instanceof Error ? `Model returned non-JSON: ${err.message}` : 'Model returned non-JSON',
    )
  }

  const validated = validateBcaDocument(data)
  return { ...validated, raw: response.content }
}