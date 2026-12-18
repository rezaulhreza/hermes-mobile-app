/**
 * The pieces of a streaming answer, joined before they reach the screen. A
 * host sends a piece for every few characters. Drawing the chat for each one
 * cost more than the eye sees; the store keeps the pieces for a short time and
 * gives them to the transcript as one.
 */

import type { GatewayEvent } from './gateway/gateway-events'

/** How long the store keeps pieces before it draws them. About 16 draws a second. */
export const STREAM_FLUSH_MS = 60

type DeltaType = 'message.delta' | 'reasoning.delta'

/** The event carries a piece of the answer or of the reasoning. */
export function isStreamDelta(event: GatewayEvent): boolean {
  return event.type === 'message.delta' || event.type === 'reasoning.delta'
}

function textOf(event: GatewayEvent): string {
  const text = (event.payload as { text?: unknown } | undefined)?.text

  return typeof text === 'string' ? text : ''
}

/** Pieces of one kind that come one after another become one piece. The order of the kinds stays. */
export function joinDeltas(events: readonly GatewayEvent[]): GatewayEvent[] {
  const joined: GatewayEvent[] = []

  for (const event of events) {
    const last = joined[joined.length - 1]

    if (last && last.type === event.type && isStreamDelta(event)) {
      // The newest event wins for every other field, such as the generation of the turn.
      joined[joined.length - 1] = { ...event, payload: { ...(event.payload as object), text: textOf(last) + textOf(event) } } as GatewayEvent<DeltaType>
    } else {
      joined.push(event)
    }
  }

  return joined
}

/**
 * Pieces that wait to be drawn, by chat. `draw` gets the joined pieces of one
 * chat, every STREAM_FLUSH_MS or at once with `drawNow`: a change of the chat
 * that came after the pieces must not overtake them.
 */
export class DeltaWait {
  private waiting = new Map<string, GatewayEvent[]>()
  private timer: ReturnType<typeof setTimeout> | null = null

  constructor(private readonly draw: (sessionId: string, events: GatewayEvent[]) => void) {}

  add(sessionId: string, event: GatewayEvent): void {
    const events = this.waiting.get(sessionId)

    if (events) {
      events.push(event)
    } else {
      this.waiting.set(sessionId, [event])
    }

    this.timer ??= setTimeout(() => this.drawAll(), STREAM_FLUSH_MS)
  }

  drawNow(sessionId: string): void {
    const events = this.waiting.get(sessionId)

    if (events) {
      this.waiting.delete(sessionId)
      this.draw(sessionId, joinDeltas(events))
    }
  }

  drop(sessionId: string): void {
    this.waiting.delete(sessionId)
  }

  clear(): void {
    this.waiting.clear()
  }

  private drawAll(): void {
    this.timer = null
    ;[...this.waiting.keys()].forEach(sessionId => this.drawNow(sessionId))
  }
}
