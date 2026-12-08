# Follow-up questions in a RAG chatbot: when a word search misses the code

A retrieval-augmented chatbot that answers only from passages of a document set, and the fix for follow-up questions
that a word search cannot answer, in TypeScript with offline tests and an eval harness. It mirrors the approach of the
Help chatbot at [joelstevick.com/help](https://joelstevick.com/help), where the failure was found, without being its
code: everything here was written for this repository.

The documents are invented: **Ferrylog**, a small MCP server for a ferry timetable, with seven documentation pages,
two blog posts and the server's TypeScript source (`corpus/`). The chatbot cites every fact as
`[section-id "exact sentence"]`, and the citations are checked in code: a quote must appear word for word in the
section it names, or the citation is dropped. With no citation left, the answer is the fixed fallback
"The documents don't cover that."

## The failure

A visitor asked, in one conversation:

1. "in which a blog can I see an example of how an mcp server gets its requests"
2. "but I want a code snippet that shows how an mcp server gets a request"
3. "this is not an example of how an mcp server receives a request from an mcp host"

The first was answered with the two right blog posts. The second got "The Help doesn't cover that." After a first fix,
which also searched the sections the last answer had cited, the second showed the wrong code, the helper that builds
the 401 reply, and the third said the sections given did not include the request handler's code. The code that
answers both, the server's HTTP entry point (`handleRequest` here), was never in the answer model's prompt, for three
reasons:

- **The search for a follow-up used only the questions' words.** "this is not an example of how ..." says nothing
  the search can use about what was shown before or what is wanted now.
- **BM25 ranks prose about code above the code.** BM25 scores a passage by how many of the query's words it contains,
  weighted by how rare each word is, with long passages penalised. A function's words are mostly identifiers
  (`handleRequest`, `readJsonRpc`, `takeCredit`), each one word no question contains, while the documentation and the
  posts say "request", "server" and "code" in plain sentences. On the Help chatbot, for questions 2 and 3, the request
  handler in a blog post ranked 98th and 190th, and the demo's own handler 197th and 317th; 8 passages are kept.
- **The code was not indexed at all**, so no query could have found it.

The corpus here reproduces it. For question 2, `npm run search` ranks the blog section with the 401 snippet 2nd and
the handler 33rd of 61 matches:

```text
rank   score  kind   section
   1    6.50  docs   docs/connecting#intro
   2    6.36  blog   blog/2026-04-02-first-request-401#what-the-server-sends-back
   3    5.56  docs   docs/connecting#listing-the-tools
   ...
Code sections (13):
  46    1.15  code   code/auth#unauthorized
  33    1.90  code   code/server#handleRequest
```

## The fix

1. **Follow-on search.** The page sends which sections the last answer cited, and the follow-up is also searched
   within them (up to 3 passages). A follow-up is usually about what was just shown.
2. **A rewrite, and a pick from the code catalog.** Before searching, a small model (Claude Haiku) rewrites a
   follow-up, or a question that asks for code, as one standalone search query, with structured output
   `{ query, functions }`. When code is wanted it is also given the code catalog, one line per function (name, file,
   the first sentence of its JSDoc), and picks up to 2 functions, whose code is then added to the passages whole,
   whatever their search rank. The rewrite has 3 seconds; on an error, a timeout or a reply that does not parse, the
   pipeline searches with the plain question.
3. **Caps.** The code is now indexed, one section per function, so it can also be found by the search. Code passages
   are capped at 2 unless the question asks for code, and blog passages at 2 unless it asks about the blog, so
   neither crowds the documentation out of the 8 passages.

```mermaid
flowchart LR
  subgraph Before
    Q1[Question] --> W1[The questions' words]
    W1 --> B1[BM25 over docs and posts]
    B1 --> T1[Top 8]
    T1 --> A1[Answer model]
    A1 --> C1{Citations check}
    C1 -->|a quote survives| R1[Answer]
    C1 -->|none survives| F1[Fallback]
  end
```

```mermaid
flowchart LR
  subgraph After
    Q2[Question] --> D{Follow-up, or asks for code?}
    D -->|no| S2[The question]
    D -->|yes| H["Claude Haiku rewrite: query and functions, the catalog when code is wanted, 3 s"]
    H -->|fails or times out| S2
    H --> S3[Standalone query]
    S2 --> B2[BM25 over docs, posts and code]
    S3 --> B2
    S3 --> FO[BM25 within the sections the last answer cited]
    S2 -->|a follow-up| FO
    H --> P[Picked functions, whole]
    P --> M["Merge in order: picked, follow-on, search. Caps: code 2, blog 2 unless asked, 8 in all"]
    FO --> M
    B2 --> M
    M --> A2[Claude Sonnet answer]
    A2 --> C2{Citations check}
    C2 -->|a quote survives| R2[Answer]
    C2 -->|none survives| F2[Fallback]
  end
```

`--before` (or `mode: 'before'`) turns the whole fix off: no follow-on, no rewrite, no catalog, no caps, and the code
is not indexed, so the same conversation can be run both ways.

## BM25 only, and how to add vectors

This repository retrieves with BM25 only, so the effect of the fix is visible without an embeddings service. In
production you would normally fuse BM25 with a vector search, which helps with paraphrase but still does not rank a
function's identifiers well against a question in plain words; the catalog pick is what reaches the code.

To add vectors, implement the `Embedder` type in `src/vector.ts` (`embed(texts: string[]): Promise<number[][]>`, one
vector per text, same order) over your embeddings API, build a `VectorIndex` from the sections and pass it to the
retriever:

```ts
const sections = loadCorpus()
const vectors = await VectorIndex.build(sections, myEmbedder)
const bot = new Chatbot({ mode: 'after', rewriter, answerer, sections, vectors })
```

Every search (the main one and the follow-on) then fuses the two rankings by reciprocal rank fusion: a section's
score is the sum over the lists of 1 / (60 + its rank in that list), `rrf` in `src/vector.ts`.

## Run it

Node 20 or later.

```sh
npm ci
npm test
```

The tests run offline with no key: a scripted model stands in for Haiku and Sonnet. They cover the chunking (code
blocks kept whole, the size limit), BM25's ranking and the corpus reproducing the failure, reciprocal rank fusion, the
follow-on search, the catalog, the rewrite's parsing and its fallback on an error or a timeout, the caps, the citation
check (an exact quote kept, an invented one dropped, the fallback), the request the SDK sends, and the conversation
end to end: with the fix the handler's code reaches the answer prompt for question 3, without it it does not.

See the BM25 ranks for any query, over docs, posts and code, with every function's rank:

```sh
npm run search -- "but I want a code snippet that shows how an mcp server gets a request"
```

Run the three-question conversation before and after the fix, with a table at the end. With no key it uses the
scripted models: the retrieval is real, the answers a word-overlap stand-in.

```sh
npm run demo
```

With the real models (Claude Haiku 5.5 for the rewrite, Claude Sonnet 5.5 for the answers), set the key first; `read`
waits for you to paste it and does not echo it:

```sh
read -rs ANTHROPIC_API_KEY && export ANTHROPIC_API_KEY
npm run demo
```

Chat in the terminal, one conversation, each line a question. `--trace` prints the query, the picked functions and
every passage with how it was found and its search rank; `--before` gives the old behaviour; `--scripted` runs offline.

```sh
npm run chat -- --trace
```

```sh
npm run chat -- --before --trace
```

```sh
npm run chat -- --scripted --trace
```

## The eval

`evals/golden.jsonl` holds 13 cases: the three-turn conversation, first questions, two follow-up conversations, two
questions the documents do not answer (they expect the fallback) and two that ask for code with no conversation. Each
turn is scored on whether it answered or fell back as expected, whether it cited one of the expected sections, whether
every quote it wrote was verified, and whether its code block defines the expected function. It calls the real models,
refuses to start without `ANTHROPIC_API_KEY`, and stops before a turn that could take the run past $0.50, priced from
each reply's token usage.

```sh
read -rs ANTHROPIC_API_KEY && export ANTHROPIC_API_KEY
npm run eval -- --mode before
npm run eval -- --mode after
```

Each run writes `evals/runs/<timestamp>-<mode>/results.json` and `results.md`.

The conversation's second turn carries the answer it really had on the Help chatbot, the 401 helper (`replay` in
`evals/golden.jsonl`), and the third turn is asked after that answer, whatever the run's second turn answered: the
third question only makes sense as a reply to the wrong code.

The committed runs, with claude-haiku-5-5 and claude-sonnet-5-5:

| Run | Turns passed | Spent |
| --- | --- | --- |
| [before](evals/runs/2026-12-08T20-44-45-476Z-before/results.md) | 13 of 17 | $0.07 |
| [after](evals/runs/2026-12-08T20-45-24-639Z-after/results.md) | 17 of 17 | $0.09 |

Before the fix, the conversation's second and third turns fail, and so do a question for the rate limiter's code and
a follow-up asking for the token check's code.

## Files

| Path | What it is |
| --- | --- |
| `corpus/docs/`, `corpus/blog/` | The Ferrylog documentation and two blog posts, Markdown |
| `corpus/code/` | The Ferrylog server's source: `handleRequest`, `unauthorized`, the tools, the rate limiter |
| `src/chunk.ts` | Markdown cut at headings (levels 1 to 3), then paragraphs up to 1,600 characters, code blocks whole; code cut into one section per function |
| `src/corpus.ts` | Loads the corpus into sections |
| `src/bm25.ts` | BM25 |
| `src/vector.ts` | The optional `Embedder`, `VectorIndex` and reciprocal rank fusion |
| `src/catalog.ts` | The code catalog |
| `src/rewrite.ts` | The rewrite: prompt, JSON schema, parsing, timeout and fallback |
| `src/retrieve.ts` | Retrieval before and after the fix: follow-on, picked functions, caps |
| `src/answer.ts` | The answer prompt and the citation check |
| `src/chatbot.ts` | One conversation |
| `src/model.ts` | The model interface, Claude through `@anthropic-ai/sdk`, and the cost meter |
| `src/scripted.ts` | The offline stand-ins for the two models |
| `src/config.ts` | Every model name, limit and price |
| `src/cli/` | `npm run chat`, `search` and `demo` |
| `evals/` | The golden set, its scoring and `npm run eval` |
| `test/` | The tests |

## What is simplified

- The corpus is small (65 sections), so ranks are tens rather than hundreds; the order of the failure is the same.
- A function's section runs from its `function` line to the first `}` at column 0, the layout the corpus code keeps; a
  real indexer would use the TypeScript compiler's syntax tree.
- Words are not stemmed; "request" and "requests" are different words to BM25 here.
- The conversation lives in memory. On a web page, the page keeps the cited section ids and sends them with the next
  question.

## License

MIT
