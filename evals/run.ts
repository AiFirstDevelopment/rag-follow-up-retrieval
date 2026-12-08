// npm run eval -- --mode before|after: the golden set through the real models (claude-haiku-5-5 for the rewrite,
// claude-sonnet-5-5 for the answers). Needs ANTHROPIC_API_KEY. Stops before a turn that could take the run past
// $0.50, priced from each reply's token usage. Writes evals/runs/<timestamp>-<mode>/results.json and results.md.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Chatbot } from '../src/chatbot.js'
import { ANSWER_MODEL, REWRITE_MODEL } from '../src/config.js'
import { loadCorpus } from '../src/corpus.js'
import { AnthropicModel, Meter } from '../src/model.js'
import type { Mode } from '../src/types.js'
import { checkGolden, loadGolden, scoreTurn, type Score } from './golden.js'

/** Dollars one run may spend. */
export const RUN_CAP = 0.5

const args = process.argv.slice(2)
const mode = args[args.indexOf('--mode') + 1] as Mode
if (!args.includes('--mode') || (mode !== 'before' && mode !== 'after')) {
  console.error('Usage: npm run eval -- --mode before   (or --mode after)')
  process.exit(1)
}
if (!process.env.ANTHROPIC_API_KEY) {
  console.error('ANTHROPIC_API_KEY is not set. The eval calls the real models; set the key first (see the README).')
  process.exit(1)
}

const sections = loadCorpus()
const cases = loadGolden()
const problems = checkGolden(cases, sections)
if (problems.length) {
  console.error(`The golden set does not match the corpus:\n${problems.join('\n')}`)
  process.exit(1)
}

type Row = { case: string; turn: number; question: string; status: 'run' | 'not run' | 'error'; answer?: string; cited?: string[]; dropped?: number; via_handler?: string; score?: Score; error?: string; cost?: number }
const meter = new Meter(new AnthropicModel())
const rows: Row[] = []
let dearestTurn = 0
let stopped = false

for (const c of cases) {
  const bot = new Chatbot({ mode, rewriter: meter, answerer: meter, sections })
  let broken = false
  for (const [i, t] of c.turns.entries()) {
    const row: Row = { case: c.id, turn: i + 1, question: t.question, status: 'not run' }
    rows.push(row)
    if (stopped || broken) continue
    if (meter.spent + dearestTurn > RUN_CAP) {
      stopped = true
      console.log(`Stopping: $${meter.spent.toFixed(4)} spent, and the next turn could pass the $${RUN_CAP.toFixed(2)} cap.`)
      continue
    }
    const before = meter.spent
    try {
      const { answer } = await bot.ask(t.question)
      Object.assign(row, { status: 'run', answer: answer.text, cited: answer.cited, dropped: answer.dropped.length, score: scoreTurn(t.expect, answer) })
      // The later turns follow the conversation as it happened (golden.ts, Replay).
      if (t.replay) bot.history[bot.history.length - 1] = { question: t.question, ...t.replay }
    } catch (error) {
      Object.assign(row, { status: 'error', error: (error as Error).message })
      broken = true
    }
    row.cost = meter.spent - before
    dearestTurn = Math.max(dearestTurn, row.cost)
    console.log(`${row.status === 'run' ? (row.score?.pass ? 'PASS' : 'FAIL') : 'ERROR'}  ${c.id} turn ${i + 1}  $${row.cost.toFixed(4)}`)
  }
}

const run = rows.filter((r) => r.status === 'run')
const passed = run.filter((r) => r.score?.pass).length
const stamp = new Date().toISOString().replace(/[:.]/g, '-')
const dir = fileURLToPath(new URL(`../../evals/runs/${stamp}-${mode}/`, import.meta.url))
mkdirSync(dir, { recursive: true })
const summary = { mode, models: { rewrite: REWRITE_MODEL, answer: ANSWER_MODEL }, cap: RUN_CAP, spent: meter.spent, turns: rows.length, run: run.length, passed }
writeFileSync(join(dir, 'results.json'), `${JSON.stringify({ summary, rows }, null, 2)}\n`)

const mark = (v: boolean | null | undefined) => (v === null || v === undefined ? '' : v ? 'yes' : 'no')
const md = [
  `# Eval, ${mode} the fix`,
  '',
  `${passed} of ${run.length} turns run passed (${rows.length} in the set). Models: ${REWRITE_MODEL} (rewrite), ${ANSWER_MODEL} (answer). Spent $${meter.spent.toFixed(4)} of the $${RUN_CAP.toFixed(2)} cap.`,
  '',
  '| Case | Turn | Status | Answered | Expected answer | Must cite | Quotes verified | Shows code | Pass | Cited |',
  '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |',
  ...rows.map((r) => `| ${r.case} | ${r.turn} | ${r.status} | ${mark(r.score?.answered)} | ${mark(r.score?.answered_ok)} | ${mark(r.score?.must_cite)} | ${mark(r.score?.quotes_verified)} | ${mark(r.score?.shows_code)} | ${mark(r.score?.pass)} | ${(r.cited ?? []).join(', ')} |`),
  '',
].join('\n')
writeFileSync(join(dir, 'results.md'), md)
console.log(`\n${passed} of ${run.length} passed, $${meter.spent.toFixed(4)} spent. Written to ${dir}`)
