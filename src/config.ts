// Every number and model name the pipeline uses, in one place.

/** The small model that rewrites a follow-up as a standalone search query and picks functions from the code catalog. */
export const REWRITE_MODEL = 'claude-haiku-5-5'
/** The model that writes the answer from the passages. */
export const ANSWER_MODEL = 'claude-sonnet-5-5'

/** How long the rewrite may take before the pipeline gives up on it and searches with the plain question. */
export const REWRITE_TIMEOUT_MS = 3_000
/** A Markdown section longer than this is cut into paragraphs (code blocks are never cut). */
export const MAX_SECTION_CHARS = 1_600

/** Passages given to the answer model. */
export const PASSAGES = 8
/** Passages taken from the search within the sections the last answer cited. */
export const FOLLOW_ON_PASSAGES = 3
/** Functions the rewrite may pick from the code catalog. */
export const MAX_PICKED_FUNCTIONS = 2
/** Code passages allowed when the question does not ask for code. */
export const CODE_CAP = 2
/** Blog passages allowed when the question does not ask about the blog. */
export const BLOG_CAP = 2

/** Reciprocal rank fusion's constant: a document's fused score is the sum of 1 / (RRF_K + rank) over the lists. */
export const RRF_K = 60

/** BM25's term-frequency saturation and length normalisation. */
export const BM25_K1 = 1.2
export const BM25_B = 0.75

/** The one answer the chatbot gives when no citation survives the check. */
export const FALLBACK = "The documents don't cover that."

/** Dollars per million tokens, input and output, for the eval's spending cap. */
export const PRICES: Record<string, { input: number; output: number }> = {
  [REWRITE_MODEL]: { input: 0.1, output: 0.5 },
  [ANSWER_MODEL]: { input: 2, output: 10 },
}
