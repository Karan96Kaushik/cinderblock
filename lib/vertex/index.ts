export {
  VertexClient,
  VertexApiError,
  createVertexClient,
  isVertexConfigured,
  vertexConfigError,
  resolveVertexRequest,
  toApiModelId,
  VERTEX_MISCONFIGURED_ERROR,
  type VertexClientOptions,
} from './client'

export {
  generateContent,
  generateStructuredContent,
  type GenerateContentRequest,
  type GenerateContentResponse,
  type GenerateContentPart,
  type VertexMediaResolution,
} from './generate-content'