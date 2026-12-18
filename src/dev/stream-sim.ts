/**
 * Development builds only. A streamed turn shaped like a real host's, for a
 * chat with no host: reasoning first, a web search that returns several
 * results, pages read in a row, an answer in Markdown that a tool call cuts in
 * two, and text that comes in bursts with stalls, as a network delivers it.
 * The events go through the same handlers as a host's, so the store batches
 * and the screen draws them as it would live.
 *
 *   node scripts/drive.mjs 'h.toolChat()' 'h.streamTurn()'
 *
 * The result counts the slow frames of the JavaScript thread while it ran.
 */

import type { GatewayEvent } from '@/core/gateway/gateway-events'
import { injectGatewayEvent } from '@/store/link'

interface Step {
  /** Milliseconds after the start of the turn. */
  at: number
  type: string
  payload?: unknown
}

/** The same numbers on every run, so a run before a change and a run after it get the same stream. */
function random(seed: number): () => number {
  let state = seed >>> 0

  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)

    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)

    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
}

const REASONING = 'The user wants the news of today. I should search the web first, then read the main pages, and give a short summary per story with the sources.'

const INTRO = "I'll look up today's main stories first.\n\n"

const PART_ONE = `Here are **today's main stories**, from the pages I read:

## World

- **Climate talks end with a draft deal.** Negotiators agreed a text on adaptation funding late in the night. The final vote is [expected tomorrow](https://news.example/climate).
- **Ceasefire holds for a third day.** Aid lorries crossed at two points this morning, and both sides report fewer incidents.
- **Elections called early.** The prime minister asked for a vote in February after the budget failed in parliament.

`

const PART_TWO = `## Business

- **Markets open higher.** The main index rose \`0.8%\` in early trading, led by chip makers after strong results.
- **Central bank holds rates.** The bank kept its rate at 4.25% and said inflation is "moving the right way".
- **A large retailer cuts 2,000 jobs** as it closes stores and moves more sales online.

## Technology

1. A new phone chip promises *twice the battery life* for the same work.
2. Regulators opened a review of a cloud merger that would join two of the largest providers.
3. A popular messaging app adds end-to-end encrypted backups for every user.

## Science and health

- **A new malaria vaccine** passed its last trial with 77% protection over two years.
- **Space:** the probe that left last spring sent its first close pictures of the asteroid.

> Most outlets lead with the climate deal and the early election.

| Story | Sources | Updated |
|---|---|---|
| Climate deal | 6 | 08:40 |
| Early election | 5 | 09:15 |
| Markets | 4 | 09:30 |

Want me to go deeper on one of these, or set a summary like this for every morning?`

/** Cut text into the pieces a model sends: a few characters each, mostly whole words. */
function tokens(text: string, next: () => number): string[] {
  const words = text.match(/\s*\S+|\s+$/g) ?? []
  const pieces: string[] = []

  for (const word of words) {
    if (word.length > 7 && next() < 0.5) {
      const cut = 2 + Math.floor(next() * (word.length - 3))

      pieces.push(word.slice(0, cut), word.slice(cut))
    } else {
      pieces.push(word)
    }
  }

  return pieces
}

/**
 * The pieces as a network delivers them: small packets close together, and now
 * and then a stall followed by a large packet of everything that waited.
 */
function deliver(type: string, text: string, from: number, next: () => number, steps: Step[]): number {
  const pieces = tokens(text, next)
  let at = from
  let index = 0

  while (index < pieces.length) {
    const stalled = next() < 0.07
    const size = stalled ? 15 + Math.floor(next() * 40) : 1 + Math.floor(next() * 5)

    at += stalled ? 250 + next() * 450 : 18 + next() * 55

    // A packet holds several events: each piece is its own event, as the host sends it.
    for (const piece of pieces.slice(index, index + size)) {
      steps.push({ at, type, payload: { text: piece } })
    }

    index += size
  }

  return at
}

const RESULTS = [
  { title: 'Climate talks end with a draft deal', url: 'https://news.example/climate', snippet: 'Negotiators agreed a text on adaptation funding.' },
  { title: 'Ceasefire holds for a third day', url: 'https://news.example/ceasefire', snippet: 'Aid lorries crossed at two points.' },
  { title: 'Early election called for February', url: 'https://news.example/election', snippet: 'The budget failed in parliament.' },
  { title: 'Markets open higher on chip results', url: 'https://markets.example/open', snippet: 'The main index rose in early trading.' },
  { title: 'Central bank holds rates', url: 'https://markets.example/rates', snippet: 'Inflation is moving the right way.' },
  { title: 'New malaria vaccine passes last trial', url: 'https://health.example/malaria', snippet: '77% protection over two years.' }
]

function tool(steps: Step[], id: string, name: string, args: Record<string, unknown>, preview: string, start: number, ms: number, result: unknown): void {
  steps.push({ at: start, type: 'tool.start', payload: { tool_id: id, name, preview, args } })
  steps.push({ at: start + ms * 0.5, type: 'tool.progress', payload: { tool_id: id, name, preview: `${preview}…` } })
  steps.push({ at: start + ms, type: 'tool.complete', payload: { tool_id: id, name, duration_s: ms / 1000, result } })
}

/** Every event of the turn with its time. `speed` above 1 plays it faster. */
export function streamSteps(seed = 7, speed = 1): Step[] {
  const next = random(seed)
  const steps: Step[] = [{ at: 0, type: 'message.start' }]
  let at = deliver('reasoning.delta', REASONING, 150, next, steps)

  at = deliver('message.delta', INTRO, at + 200, next, steps)
  tool(steps, 'w1', 'web_search', { query: 'news today' }, 'news today', at + 120, 1400, { results: RESULTS })
  at += 1600

  // Pages read one after another: a group that grows while the user watches.
  RESULTS.slice(0, 3).forEach((result, index) => tool(steps, `x${index}`, 'web_extract', { urls: [result.url] }, result.url, at + index * 500, 900, { content: result.snippet }))
  at = deliver('message.delta', PART_ONE, at + 2400, next, steps)

  // The model stops to read two more pages, then goes on in a new piece of text.
  tool(steps, 'x3', 'web_extract', { urls: [RESULTS[3].url] }, RESULTS[3].url, at + 100, 800, { content: RESULTS[3].snippet })
  tool(steps, 'x4', 'web_extract', { urls: [RESULTS[4].url] }, RESULTS[4].url, at + 300, 700, { content: RESULTS[4].snippet })
  at = deliver('message.delta', PART_TWO, at + 1200, next, steps)
  steps.push({ at: at + 150, type: 'message.complete', payload: { status: 'complete' } })

  return steps.map(step => ({ ...step, at: step.at / speed })).sort((a, b) => a.at - b.at)
}

interface Frames {
  frames: number
  over17ms: number
  over34ms: number
  over50ms: number
  worstMs: number
  p95ms: number
}

/** Watch the frames of the JavaScript thread until `stop` is called. */
export function watchFrames(): () => Frames {
  const gaps: number[] = []
  let last = performance.now()
  let running = true
  const frame = (at: number) => {
    gaps.push(at - last)
    last = at

    if (running) {
      requestAnimationFrame(frame)
    }
  }

  requestAnimationFrame(frame)

  return () => {
    running = false
    const sorted = [...gaps].sort((a, b) => a - b)

    return {
      frames: gaps.length,
      over17ms: gaps.filter(gap => gap > 17.5).length,
      over34ms: gaps.filter(gap => gap > 34).length,
      over50ms: gaps.filter(gap => gap > 50).length,
      worstMs: Math.round(sorted.at(-1) ?? 0),
      p95ms: Math.round(sorted[Math.floor(sorted.length * 0.95)] ?? 0)
    }
  }
}

/** Count the commits of React (draws that reached the screen) until the returned function is called. */
function countCommits(): () => number {
  const hook = (globalThis as { __REACT_DEVTOOLS_GLOBAL_HOOK__?: { onCommitFiberRoot?: (...args: unknown[]) => unknown } }).__REACT_DEVTOOLS_GLOBAL_HOOK__

  if (!hook) {
    return () => -1
  }

  const before = hook.onCommitFiberRoot
  let commits = 0

  hook.onCommitFiberRoot = (...args: unknown[]) => {
    commits += 1

    return before?.(...args)
  }

  return () => {
    hook.onCommitFiberRoot = before

    return commits
  }
}

function heapMb(): number | null {
  const stats = (globalThis as { HermesInternal?: { getInstrumentedStats?: () => { js_allocatedBytes?: number } } }).HermesInternal?.getInstrumentedStats?.()

  return stats?.js_allocatedBytes ? Math.round((stats.js_allocatedBytes / 1048576) * 10) / 10 : null
}

/**
 * Play the turn into a chat that is open (the tool chat by default) and
 * resolve with the frames of the JavaScript thread while it played, from the
 * first event to a second after the last. `repeat` plays it again, for a long chat.
 */
export async function streamTurn(sessionId = 'sample-tools', options: { seed?: number; speed?: number; repeat?: number } = {}): Promise<Frames & { ms: number; events: number; commits: number; heapBeforeMb: number | null; heapAfterMb: number | null }> {
  const heapBeforeMb = heapMb()
  const stop = watchFrames()
  const commits = countCommits()
  const start = performance.now()
  let events = 0

  for (let round = 0; round < (options.repeat ?? 1); round += 1) {
    const steps = streamSteps((options.seed ?? 7) + round, options.speed ?? 1)
    const began = performance.now()

    for (const step of steps) {
      const wait = began + step.at - performance.now()

      if (wait > 0) {
        await new Promise(resolve => setTimeout(resolve, wait))
      }

      injectGatewayEvent({ type: step.type, session_id: sessionId, payload: step.payload } as GatewayEvent)
      events += 1
    }

    await new Promise(resolve => setTimeout(resolve, 400))
  }

  await new Promise(resolve => setTimeout(resolve, 1000))

  return { ...stop(), ms: Math.round(performance.now() - start), events, commits: commits(), heapBeforeMb, heapAfterMb: heapMb() }
}
