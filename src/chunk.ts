// Cuts the corpus into sections: Markdown at its headings (levels 1 to 3), then at paragraphs when a section is too
// long, a fenced code block always kept whole; a TypeScript file into one section per function with a JSDoc comment.
import { MAX_SECTION_CHARS } from './config.js'
import type { Kind, Section } from './types.js'

/** A heading's text as a lowercase slug: "The 401 response" -> "the-401-response". */
export function slug(text: string): string {
  return text.toLowerCase().replace(/[`'"]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'section'
}

/** The file name without its folder and extension: "docs/auth.md" -> "auth". */
export function stem(file: string): string {
  return file.replace(/^.*\//, '').replace(/\.[^.]+$/, '')
}

/** Splits a section's body into blocks at blank lines; a fenced code block is one block, blank lines and all. */
export function blocks(body: string): string[] {
  const out: string[] = []
  let current: string[] = []
  let inFence = false
  const flush = () => {
    const text = current.join('\n').trim()
    if (text) out.push(text)
    current = []
  }
  for (const line of body.split('\n')) {
    if (/^\s*```/.test(line)) {
      if (!inFence) flush()
      current.push(line)
      inFence = !inFence
      if (!inFence) flush()
      continue
    }
    if (!inFence && line.trim() === '') flush()
    else current.push(line)
  }
  flush()
  return out
}

/** Packs blocks into parts of at most `max` characters. A block longer than `max` (a long code block) is a part alone. */
export function pack(parts: string[], max = MAX_SECTION_CHARS): string[] {
  const out: string[] = []
  let current = ''
  for (const block of parts) {
    if (current && current.length + 2 + block.length > max) {
      out.push(current)
      current = ''
    }
    current = current ? `${current}\n\n${block}` : block
  }
  if (current) out.push(current)
  return out
}

/** A Markdown page (docs or blog post) as sections. */
export function chunkMarkdown(file: string, kind: Kind, markdown: string, max = MAX_SECTION_CHARS): Section[] {
  const heads: { level: number; heading: string; body: string[] }[] = []
  let inFence = false
  for (const line of markdown.split('\n')) {
    if (/^\s*```/.test(line)) inFence = !inFence
    const match = inFence ? null : /^(#{1,3})\s+(.+?)\s*$/.exec(line)
    if (match) heads.push({ level: match[1].length, heading: match[2], body: [] })
    else if (heads.length) heads[heads.length - 1].body.push(line)
    else heads.push({ level: 1, heading: stem(file), body: [line] })
  }
  const page = heads.find((h) => h.level === 1)?.heading ?? stem(file)
  const used = new Set<string>()
  const sections: Section[] = []
  for (const head of heads) {
    const parts = pack(blocks(head.body.join('\n')), max)
    let base = head.level === 1 ? 'intro' : slug(head.heading)
    for (let n = 2; used.has(base); n++) base = `${slug(head.heading)}-${n}`
    used.add(base)
    parts.forEach((text, i) => {
      sections.push({
        id: `${kind}/${stem(file)}#${i === 0 ? base : `${base}-part-${i + 1}`}`,
        kind,
        file,
        title: head.level === 1 ? page : `${page} > ${head.heading}`,
        text,
      })
    })
  }
  return sections
}

/** The first sentence of a JSDoc comment, without its stars. */
export function jsdocSummary(comment: string): string {
  const text = comment.replace(/^\s*\/\*\*|\*\/\s*$/g, '').split('\n').map((l) => l.replace(/^\s*\*\s?/, '')).join(' ')
  const clean = text.replace(/\s+/g, ' ').trim()
  const end = clean.search(/\.(\s|$)/)
  return end === -1 ? clean : clean.slice(0, end + 1)
}

/**
 * A TypeScript file as sections, one per function that has a JSDoc comment right above it. A function runs from its
 * `function` line to the first line that is a lone `}` at column 0, the layout the corpus code keeps.
 */
export function chunkCode(file: string, source: string): Section[] {
  const lines = source.split('\n')
  const sections: Section[] = []
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i].trim().startsWith('/**')) continue
    let end = i
    while (end < lines.length && !lines[end].includes('*/')) end++
    const signature = lines[end + 1] ?? ''
    const match = /^(?:export\s+)?(?:async\s+)?function\s+(\w+)/.exec(signature)
    if (!match) continue
    let close = end + 1
    while (close < lines.length && lines[close] !== '}') close++
    const name = match[1]
    sections.push({
      id: `code/${stem(file)}#${name}`,
      kind: 'code',
      file,
      title: `${name} in ${file}`,
      text: lines.slice(i, close + 1).join('\n'),
      name,
      note: jsdocSummary(lines.slice(i, end + 1).join('\n')),
    })
    i = close
  }
  return sections
}
