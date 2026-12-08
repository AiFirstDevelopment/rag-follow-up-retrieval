// One conversation: each question is retrieved, answered and checked, and the turn (with the sections its answer
// cited) is kept for the next question.
import { answer, type Answer } from './answer.js'
import { loadCorpus } from './corpus.js'
import type { Model } from './model.js'
import { Retriever, type Retrieval, type RetrieverOptions } from './retrieve.js'
import type { Turn } from './rewrite.js'
import type { Mode, Section } from './types.js'

export type ChatbotOptions = RetrieverOptions & {
  mode: Mode
  /** The model for the rewrite (Haiku); unused in 'before'. */
  rewriter: Model
  /** The model for the answer (Sonnet). */
  answerer: Model
  sections?: Section[]
}

export class Chatbot {
  readonly history: Turn[] = []
  readonly retriever: Retriever

  constructor(private readonly options: ChatbotOptions) {
    this.retriever = new Retriever(options.sections ?? loadCorpus(), options)
  }

  async ask(question: string): Promise<{ answer: Answer; retrieval: Retrieval }> {
    const { mode, rewriter, answerer } = this.options
    const retrieval = await this.retriever.retrieve(question, this.history, mode, mode === 'after' ? rewriter : undefined)
    const result = await answer(answerer, question, this.history, retrieval.passages)
    this.history.push({ question, answer: result.text, cited: result.cited })
    return { answer: result, retrieval }
  }
}
