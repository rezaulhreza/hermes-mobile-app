/**
 * A chat that opens again from the host (the link came back after the app was
 * in the background) gets a new transcript. Its keys are counted from its own
 * first row, so they rarely match the keys on screen: every row of the list was
 * mounted again and the chat flashed. `keepRows` gives each row that the screen
 * already shows its old key, and its old object when nothing in it changed, so
 * the list keeps the rows it has and draws only what is new. Older rows the
 * user had loaded stay above the host's newest page.
 */

import type { Transcript, TranscriptItem } from './transcript'

/** How far ahead in the old rows a new row is looked for, after the first match. */
const LOOK_AHEAD = 50

/** The two rows are one row of the chat, maybe at another stage. */
function sameRow(before: TranscriptItem, after: TranscriptItem): boolean {
  if (before.kind !== after.kind) {
    return false
  }

  switch (after.kind) {
    case 'user':
      return before.kind === 'user' && before.text.trim() === after.text.trim()
    case 'assistant':
    case 'thinking':
      // A streamed text is the start of the text the host stored.
      return (before.kind === 'assistant' || before.kind === 'thinking') && (before.text === after.text || (before.streaming && after.text.startsWith(before.text)))
    case 'tool':
      return before.kind === 'tool' && before.toolId === after.toolId
    case 'arrival':
      return before.kind === 'arrival' && JSON.stringify(before.arrival) === JSON.stringify(after.arrival)
    default:
      return false
  }
}

/** Nothing a person sees differs, apart from the key. */
function sameContent(before: TranscriptItem, after: TranscriptItem): boolean {
  const a = before as unknown as Record<string, unknown>
  const b = after as unknown as Record<string, unknown>
  const names = new Set([...Object.keys(a), ...Object.keys(b)])

  names.delete('key')

  for (const name of names) {
    if (a[name] !== b[name]) {
      return false
    }
  }

  return true
}

function withKey(item: TranscriptItem, key: string): TranscriptItem {
  // A tool row with no call id from the host uses its key as the id: the two move together.
  return item.kind === 'tool' && item.toolId === item.key ? { ...item, key, toolId: key } : { ...item, key }
}

export function keepRows(before: Transcript, after: Transcript): Transcript {
  let counter = Math.max(before.nextKey, after.nextKey)
  let from = 0
  let firstKept = -1
  let lastKept = -1

  const items = after.items.map(item => {
    // The first row is looked for everywhere: the host's page can start far down the rows on screen.
    const end = firstKept === -1 ? before.items.length : Math.min(before.items.length, from + LOOK_AHEAD)

    for (let index = from; index < end; index += 1) {
      const old = before.items[index]

      if (old && sameRow(old, item)) {
        from = index + 1
        firstKept = firstKept === -1 ? index : firstKept
        lastKept = index

        return sameContent(old, item) ? old : withKey(item, old.key)
      }
    }

    return withKey(item, `i${counter++}`)
  })

  // The host stores an answer when it ends. While the turn runs, the part that streamed stays on screen.
  const tail = after.running ? before.items.slice(lastKept + 1).filter(item => (item.kind === 'assistant' || item.kind === 'thinking') && item.streaming) : []

  // The host sends its newest page. Older rows the user had read stay above it.
  const older = firstKept > 0 && sameRow(before.items[firstKept] as TranscriptItem, after.items[0] as TranscriptItem) ? before.items.slice(0, firstKept) : []

  return { ...after, items: [...older, ...items, ...tail], nextKey: counter }
}
