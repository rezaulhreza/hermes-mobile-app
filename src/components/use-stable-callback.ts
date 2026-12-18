import { useCallback, useLayoutEffect, useRef } from 'react'

/**
 * A function with one identity for the life of the component that always calls the newest
 * `callback`. A memoised child that gets it does not draw again when the parent does.
 * Call it from events and effects, not during a render.
 */
export function useStableCallback<Args extends unknown[], Result>(callback: (...args: Args) => Result): (...args: Args) => Result {
  const latest = useRef(callback)

  useLayoutEffect(() => {
    latest.current = callback
  })

  return useCallback((...args: Args) => latest.current(...args), [])
}
