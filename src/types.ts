/** Where a section came from: a documentation page, a blog post, or one function of the server's code. */
export type Kind = 'docs' | 'blog' | 'code'

/** The unit that is indexed, retrieved, given to the answer model and cited. */
export type Section = {
  /** Cited as [id "exact sentence"]: `docs/auth#the-401-response`, `code/server#handleRequest`. */
  id: string
  kind: Kind
  /** The corpus file it came from, relative to the corpus folder. */
  file: string
  /** The page's title and the heading, or the function's name. */
  title: string
  text: string
  /** Code only: the function's name and its JSDoc's first sentence, for the code catalog. */
  name?: string
  note?: string
}

/** How a passage reached the answer prompt. */
export type Via = 'picked function' | 'follow-on' | 'search'

export type Passage = { section: Section; via: Via; rank: number }

/** 'before' turns the fix off: no follow-on search, no rewrite, no code catalog, no caps, and the code is not indexed. */
export type Mode = 'before' | 'after'
