// The one interface the pipeline calls a model through, its Anthropic implementation, and a meter that adds up what
// the calls cost. Tests and the offline demo give the pipeline scripted models instead (src/scripted.ts).
import Anthropic from '@anthropic-ai/sdk'
import { PRICES } from './config.js'

export type ModelRequest = {
  model: string
  system: string
  messages: { role: 'user' | 'assistant'; content: string }[]
  maxTokens: number
  /** A JSON schema the reply must follow (structured outputs). */
  schema?: Record<string, unknown>
  signal?: AbortSignal
}

export type ModelReply = { text: string; inputTokens: number; outputTokens: number }

export type Model = { complete(request: ModelRequest): Promise<ModelReply> }

/** Claude through the official SDK. Reads ANTHROPIC_API_KEY from the environment. */
export class AnthropicModel implements Model {
  constructor(private readonly client = new Anthropic()) {}

  async complete(request: ModelRequest): Promise<ModelReply> {
    const message = await this.client.messages.create(
      {
        model: request.model,
        max_tokens: request.maxTokens,
        system: request.system,
        messages: request.messages,
        output_config: {
          effort: 'low',
          ...(request.schema ? { format: { type: 'json_schema' as const, schema: request.schema } } : {}),
        },
      },
      { signal: request.signal, maxRetries: request.signal ? 0 : 2 },
    )
    const text = message.content.flatMap((block) => (block.type === 'text' ? [block.text] : [])).join('')
    return { text, inputTokens: message.usage.input_tokens, outputTokens: message.usage.output_tokens }
  }
}

/** Dollars for one call at the prices in config.ts. */
export function cost(model: string, inputTokens: number, outputTokens: number): number {
  const price = PRICES[model]
  if (!price) throw new Error(`No price for ${model}`)
  return (inputTokens * price.input + outputTokens * price.output) / 1_000_000
}

/** Wraps a model and adds up the dollars its calls cost, from the token usage each reply reports. */
export class Meter implements Model {
  spent = 0
  calls = 0
  constructor(private readonly inner: Model) {}

  async complete(request: ModelRequest): Promise<ModelReply> {
    const reply = await this.inner.complete(request)
    this.spent += cost(request.model, reply.inputTokens, reply.outputTokens)
    this.calls++
    return reply
  }
}
