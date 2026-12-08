import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chunkCode, chunkMarkdown, jsdocSummary } from '../src/chunk.js'
import { loadCorpus } from '../src/corpus.js'
import { MAX_SECTION_CHARS } from '../src/config.js'

const paragraph = (n: number) => `Sentence ${n} about the ferry timetable and its sailings between the ports. `.repeat(6).trim()

test('Markdown is cut at headings of levels 1 to 3, each section with an id from its page and heading', () => {
  const md = '# Page\n\nIntro text.\n\n## First\n\nOne.\n\n### Second part\n\nTwo.\n\n#### Not a cut\n\nThree.'
  const sections = chunkMarkdown('docs/page.md', 'docs', md)
  assert.deepEqual(sections.map((s) => s.id), ['docs/page#intro', 'docs/page#first', 'docs/page#second-part'])
  assert.equal(sections[2].title, 'Page > Second part')
  assert.match(sections[2].text, /#### Not a cut\n\nThree\./)
})

test('a long section is cut at paragraphs, each part at most the limit', () => {
  const md = `# Page\n\n### Long\n\n${[1, 2, 3, 4, 5, 6].map(paragraph).join('\n\n')}`
  const sections = chunkMarkdown('docs/page.md', 'docs', md, 1_000)
  assert.ok(sections.length >= 3, `${sections.length} parts`)
  for (const s of sections) assert.ok(s.text.length <= 1_000, `${s.id} is ${s.text.length} characters`)
  assert.deepEqual(sections.slice(0, 2).map((s) => s.id), ['docs/page#long', 'docs/page#long-part-2'])
  assert.equal(sections.map((s) => s.text).join('\n\n'), [1, 2, 3, 4, 5, 6].map(paragraph).join('\n\n'))
})

test('a fenced code block is kept whole, blank lines included, even when longer than the limit', () => {
  const code = ['```ts', ...Array.from({ length: 30 }, (_, i) => (i % 5 === 4 ? '' : `const line${i} = 'a value that takes some room'`)), '```'].join('\n')
  const md = `# Page\n\n### Code\n\n${paragraph(1)}\n\n${code}\n\n${paragraph(2)}`
  const sections = chunkMarkdown('docs/page.md', 'docs', md, 400)
  const holder = sections.filter((s) => s.text.includes('```'))
  assert.equal(holder.length, 1)
  assert.equal(holder[0].text, code)
  assert.ok(holder[0].text.length > 400)
})

test('a # line inside a code block is not a heading', () => {
  const md = '# Page\n\n### Shell\n\n```sh\n# a comment\nnpm test\n```'
  const sections = chunkMarkdown('docs/page.md', 'docs', md)
  assert.deepEqual(sections.map((s) => s.id), ['docs/page#shell'])
})

test('code is one section per function with a JSDoc comment, the comment\'s first sentence as its note', () => {
  const ts = [
    'const x = 1',
    '/**',
    ' * Adds one. Never fails.',
    ' */',
    'export function addOne(n: number): number {',
    '  if (n > 0) {',
    '    return n + 1',
    '  }',
    '  return n + 1',
    '}',
    '',
    'function helper() {',
    '  return 2',
    '}',
    '/** Answers 401 to a request. */',
    'export async function deny(): Promise<Response> {',
    '  return new Response(null, { status: 401 })',
    '}',
  ].join('\n')
  const sections = chunkCode('code/math.ts', ts)
  assert.deepEqual(sections.map((s) => [s.id, s.name, s.note]), [
    ['code/math#addOne', 'addOne', 'Adds one.'],
    ['code/math#deny', 'deny', 'Answers 401 to a request.'],
  ])
  assert.ok(sections[0].text.startsWith('/**') && sections[0].text.endsWith('  return n + 1\n}'))
  assert.equal(jsdocSummary('/**\n * First sentence here. Second.\n */'), 'First sentence here.')
})

test('the corpus loads: docs, posts and every function of the server whole, prose within the limit', () => {
  const sections = loadCorpus()
  const kinds = new Set(sections.map((s) => s.kind))
  assert.deepEqual([...kinds].sort(), ['blog', 'code', 'docs'])
  const handler = sections.find((s) => s.id === 'code/server#handleRequest')
  assert.ok(handler, 'handleRequest is a section')
  assert.match(handler.text, /export async function handleRequest[\s\S]*return Response\.json\(\{ jsonrpc: '2\.0', id: message\.id, \.\.\.result \}\)\n\}$/)
  assert.equal(new Set(sections.map((s) => s.id)).size, sections.length, 'ids are unique')
  for (const s of sections.filter((s) => s.kind !== 'code' && !s.text.includes('```'))) assert.ok(s.text.length <= MAX_SECTION_CHARS)
})
