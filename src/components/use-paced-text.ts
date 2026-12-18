import { useEffect, useRef, useState } from 'react'

import { PACE_FRESH_CHARS, paceStep } from '@/core/text-pace'

/**
 * How many characters of a streaming text to show now (see `core/text-pace`).
 * The count grows a little on each frame while text waits, and the frames
 * stop as soon as it caught up: an answer at rest costs nothing. A text that
 * is already long when it mounts (a chat opened again mid-answer) shows at
 * once; it is not typed out again.
 */
export function usePacedCount(text: string, streaming: boolean): number {
  const total = text.length
  const [count, setCount] = useState(() => (streaming && total <= PACE_FRESH_CHARS ? 0 : total))
  const shown = useRef(count)
  const latest = useRef({ total, streaming })

  latest.current = { total, streaming }

  // Text that was taken back (a turn sent again) shows what is left, not more.
  if (shown.current > total) {
    shown.current = total
  }

  const behind = shown.current < total

  useEffect(() => {
    if (!behind) {
      return
    }

    let last = performance.now()
    let frame = requestAnimationFrame(function step(now) {
      const next = paceStep(shown.current, latest.current.total, now - last, latest.current.streaming)

      last = now
      shown.current = next
      setCount(next)

      if (next < latest.current.total) {
        frame = requestAnimationFrame(step)
      }
    })

    return () => cancelAnimationFrame(frame)
  }, [behind])

  return Math.min(count, total)
}
