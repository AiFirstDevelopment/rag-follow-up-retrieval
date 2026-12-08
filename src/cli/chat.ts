// npm run chat: one conversation in the terminal. Flags: --before (the old retrieval), --trace (the query, the picked
// functions and every passage with its rank), --scripted (offline stand-ins for the models, no key needed).
import { createInterface } from 'node:readline/promises'
import { Chatbot } from '../chatbot.js'
import { chooseModels, printAnswer, printTrace } from './shared.js'

const args = process.argv.slice(2)
const models = chooseModels(args, true)
const mode = args.includes('--before') ? 'before' : 'after'
const trace = args.includes('--trace')
const bot = new Chatbot({ mode, rewriter: models.rewriter, answerer: models.answerer })
console.log(`Ferrylog chat, ${mode} the fix${models.scripted ? ', scripted models' : ''}.`)
console.log('Each line is a question in one conversation; an empty line or Ctrl-D ends it.')

const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: process.stdin.isTTY })
rl.setPrompt('\n> ')
rl.prompt()
for await (const line of rl) {
  const question = line.trim()
  if (!question) break
  const { answer, retrieval } = await bot.ask(question)
  if (trace) printTrace(retrieval)
  printAnswer(answer)
  if (models.meter) console.log(`($${models.meter.spent.toFixed(4)} so far)`)
  rl.prompt()
}
rl.close()
