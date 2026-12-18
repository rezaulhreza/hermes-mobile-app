import { useFocusEffect } from 'expo-router'
import { useCallback, useState } from 'react'

const MINUTE = 60_000

/**
 * The time, to the minute, for the words "6m" and "Today". It moves on each
 * minute while the screen is on view, and stops when the screen is hidden.
 */
export function useMinute(): number {
  const [now, setNow] = useState(() => Math.floor(Date.now() / MINUTE) * MINUTE)

  useFocusEffect(
    useCallback(() => {
      const tick = () => setNow(Math.floor(Date.now() / MINUTE) * MINUTE)
      let timer: ReturnType<typeof setTimeout>
      const next = () => {
        timer = setTimeout(() => (tick(), next()), MINUTE - (Date.now() % MINUTE) + 50)
      }

      tick()
      next()

      return () => clearTimeout(timer)
    }, [])
  )

  return now
}
