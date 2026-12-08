// The three timetable tools and their registry.
import { timetable, type Sailing } from './timetable.js'

const PORTS = ['Wrenhaven', 'Gullmere', 'Saltcombe Point', 'Otter Quay']

const TOOLS = [
  { name: 'list_departures', description: 'Sailings that leave one port on one day.', inputSchema: { type: 'object', required: ['port', 'date'], properties: { port: { enum: PORTS }, date: { type: 'string' } } } },
  { name: 'find_crossing', description: 'The next sailing from one port to another after a time.', inputSchema: { type: 'object', required: ['from', 'to', 'after'], properties: { from: { enum: PORTS }, to: { enum: PORTS }, after: { type: 'string' } } } },
  { name: 'fare_for', description: 'The published fare for one crossing.', inputSchema: { type: 'object', required: ['from', 'to', 'passenger'], properties: { from: { enum: PORTS }, to: { enum: PORTS }, passenger: { enum: ['adult', 'child', 'cyclist'] } } } },
]

/**
 * Returns the tool definitions that tools/list sends to the host.
 */
export function toolList() {
  return TOOLS
}

/**
 * Runs the named tool with its arguments and returns MCP tool result content.
 */
export async function callTool(name: string, args: unknown) {
  const input = (args ?? {}) as Record<string, string>
  if (name === 'list_departures') return text(listDepartures(input.port, input.date))
  if (name === 'find_crossing') return text(findCrossing(input.from, input.to, input.after))
  if (name === 'fare_for') return text(fareFor(input.from, input.to, input.passenger))
  return { isError: true, content: [{ type: 'text', text: `Unknown tool: ${name}` }] }
}

/**
 * Lists the sailings that leave a port on a date, one line each.
 */
export function listDepartures(port: string, date: string): string {
  if (!PORTS.includes(port)) return `Unknown port: ${port}`
  const day = new Date(`${date}T00:00:00`).getDay()
  const sailings = timetable.filter((s: Sailing) => s.from === port && s.days.includes(day))
  return sailings.map((s: Sailing) => `${s.departs} to ${s.to} on ${s.vessel}`).join('\n') || 'No sailings that day.'
}

/**
 * Finds the first sailing from one port to another after a time, or the first one the next morning.
 */
export function findCrossing(from: string, to: string, after: string): string {
  const route = timetable.filter((s: Sailing) => s.from === from && s.to === to)
  const next = route.find((s: Sailing) => s.departs > after)
  if (next) return `${next.departs} on ${next.vessel}, arriving ${next.arrives}`
  return route.length ? `No more sailings today; the first tomorrow is ${route[0].departs}` : 'No such route.'
}

/**
 * Returns the fare in dollars for one passenger on one crossing, harbour fee included.
 */
export function fareFor(from: string, to: string, passenger: string): string {
  const sailing = timetable.find((s: Sailing) => s.from === from && s.to === to)
  if (!sailing) return 'No such route.'
  return `$${sailing.fares[passenger as 'adult' | 'child' | 'cyclist'].toFixed(2)}`
}

function text(value: string) {
  return { content: [{ type: 'text', text: value }] }
}
