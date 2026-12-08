// Reads the corpus folder: docs/*.md and blog/*.md as Markdown, code/*.ts as code.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chunkCode, chunkMarkdown } from './chunk.js'
import type { Section } from './types.js'

/** The corpus folder at the repository's root (the compiled file is in out/src/). */
export const CORPUS_DIR = fileURLToPath(new URL('../../corpus/', import.meta.url))

export function loadCorpus(dir = CORPUS_DIR): Section[] {
  const read = (folder: string, ext: string) =>
    readdirSync(join(dir, folder)).filter((f) => f.endsWith(ext)).sort().map((f) => ({ file: `${folder}/${f}`, text: readFileSync(join(dir, folder, f), 'utf8') }))
  return [
    ...read('docs', '.md').flatMap(({ file, text }) => chunkMarkdown(file, 'docs', text)),
    ...read('blog', '.md').flatMap(({ file, text }) => chunkMarkdown(file, 'blog', text)),
    ...read('code', '.ts').flatMap(({ file, text }) => chunkCode(file, text)),
  ]
}
