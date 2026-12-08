// The code catalog: one line per function (name, file, the first sentence of its JSDoc), small enough to give the
// rewrite model whole so it can pick the functions whose code answers the question.
import type { Section } from './types.js'

export type CatalogEntry = { name: string; file: string; summary: string; id: string }

export function buildCatalog(sections: Section[]): CatalogEntry[] {
  return sections
    .filter((s) => s.kind === 'code' && s.name)
    .map((s) => ({ name: s.name as string, file: s.file, summary: s.note ?? '', id: s.id }))
}

export function catalogText(catalog: CatalogEntry[]): string {
  return catalog.map((c) => `${c.name} (${c.file}): ${c.summary}`).join('\n')
}
