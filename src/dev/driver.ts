/**
 * Development builds only. Lets `scripts/drive.mjs` on the Mac press buttons
 * and type in the running app, because synthetic taps do not reach the iOS
 * Simulator there. The app dials a loopback port, so only a process on the
 * same machine can drive it, and only while that script listens.
 *
 * `_layout.tsx` loads this file behind `__DEV__`. A release bundle has no
 * copy of it.
 */

import * as Notifications from 'expo-notifications'
import { router } from 'expo-router'

import { $attachments, stage } from '@/store/attachments'
import { $previews } from '@/store/browser'
import { $conversations, $shownSession, loadOlderHistory } from '@/store/chat'
import { $linkState, currentApi, observeRequests, onGatewayEvent, rpc } from '@/store/link'
import { $push, answerFromPush, openFromPush, registerPush, unregisterPush } from '@/store/push'
import { $requests } from '@/store/requests'
import { $screen, $screenHold, $screenPicture, screenWatching, sendScreenInput } from '@/store/screen'
import { $sessions, $sessionSource, $sessionView, branchSession, exportSessionText, loadMoreSessions } from '@/store/sessions'
import { duplexAudio } from '@/native/duplex-audio'
import { voiceTrace } from '@/store/voice-engine'
import { GptLiveEngine } from '@/store/voice-gpt-live'
import { pcmBytes } from '@/core/live-voice'
import { $call, $callLevel, $dictation, $engines, injectSpeech, setCallMuted } from '@/store/voice'
import { $preferences, setPreference } from '@/store/preferences'
import { $wake, setWake } from '@/store/wake'
import { $work } from '@/store/work'
import { $pane, $wideOverride } from '@/store/pane'

import { loadSample, loadToolChat, olderPage } from './sample'
import { streamTurn, watchFrames } from './stream-sim'

// Two Simulators on one machine both dial 8099, and the first app to dial wins. A build made with
// EXPO_PUBLIC_DRIVE_PORT dials that port instead; run the script with the same DRIVE_PORT.
const PORT = Number(process.env.EXPO_PUBLIC_DRIVE_PORT) || 8099
const REDIAL_MS = 1500
const IDLE_MS = 4000
const HOST_TEXT = 6

interface Fiber {
  tag: number
  child: Fiber | null
  sibling: Fiber | null
  memoizedProps: Record<string, unknown> | string | null
  /** The instance of a class component: a list has `scrollToOffset`. */
  stateNode?: unknown
}

interface ScrollMetrics {
  offset: number
  contentLength: number
  visibleLength: number
}

interface ScrollingList {
  scrollToOffset?: (to: { offset: number; animated: boolean }) => void
  _scrollMetrics?: ScrollMetrics
  _listRef?: { _scrollMetrics?: ScrollMetrics }
}

interface DevToolsHook {
  renderers: Map<number, unknown>
  getFiberRoots: (id: number) => Set<{ current: Fiber }>
}

function fibers(from?: Fiber | null): Fiber[] {
  const hook = (globalThis as { __REACT_DEVTOOLS_GLOBAL_HOOK__?: DevToolsHook }).__REACT_DEVTOOLS_GLOBAL_HOOK__
  const stack: (Fiber | null)[] = []

  if (from !== undefined) {
    stack.push(from)
  } else {
    hook?.renderers.forEach((_, id) => hook.getFiberRoots(id).forEach(root => stack.push(root.current)))
  }

  const found: Fiber[] = []

  while (stack.length) {
    const fiber = stack.pop()

    if (fiber) {
      found.push(fiber)
      // Child last, so it comes off first: the order is the order on screen.
      stack.push(fiber.sibling, fiber.child)
    }
  }

  return found
}

function props(fiber: Fiber): Record<string, unknown> {
  return fiber.memoizedProps && typeof fiber.memoizedProps === 'object' ? fiber.memoizedProps : {}
}

function textOf(fiber: Fiber): string {
  return fibers(fiber.child)
    .filter(f => f.tag === HOST_TEXT)
    .map(f => String(f.memoizedProps))
    .join('')
    // An icon is a glyph of an icon font. It is not part of the name a person reads.
    .replace(/[\uE000-\uF8FF]/g, '')
    .trim()
}

/** One entry per control: a Pressable passes `onPress` down through several fibers. */
function pressables(): Fiber[] {
  const seen = new Set<unknown>()

  return fibers().filter(fiber => {
    const onPress = props(fiber).onPress

    if (typeof onPress !== 'function' || seen.has(onPress)) {
      return false
    }

    seen.add(onPress)

    return true
  })
}

/** The app's own buttons take the name as `label`; a bare Pressable has `accessibilityLabel`. */
function labelOf(fiber: Fiber): unknown {
  return props(fiber).accessibilityLabel ?? props(fiber).label
}

function nameOf(fiber: Fiber): string {
  return String(labelOf(fiber) ?? textOf(fiber))
}

function pressOne(hit: Fiber | undefined, what: string): string {
  if (!hit) {
    return `not found: ${what}`
  }

  if (props(hit).disabled) {
    return `disabled: ${what}`
  }

  ;(props(hit).onPress as (event: unknown) => void)({ nativeEvent: {} })

  return `pressed: ${nameOf(hit)}`
}

/** The last gateway events whose type starts with the traced prefix, each cut to a readable length. */
const traced: string[] = []
const TRACE_ROWS = 60
const TRACE_CHARS = 1200
let stopTrace: (() => void) | null = null

/** Every request since the last `h.times()`: its name, its time and the size of its answer. */
const requestTimes: string[] = []

observeRequests((name, ms, bytes) => void requestTimes.push(`${Math.round(ms)} ms  ${Math.round(bytes / 1024)} KB  ${name.slice(0, 90)}`))

const helpers = {
  router,
  /** Fill the screens with sample data, with no host: see `sample.ts`. */
  sample: loadSample,
  /** A chat with many tool calls; `true` streams a turn of calls too. */
  toolChat: loadToolChat,
  /** Play a streamed turn with tool calls into an open chat, and count the slow frames: see `stream-sim.ts`. */
  streamTurn,
  /** A page of older history for an open chat, as a host sends it: see `sample.ts`. */
  olderPage,
  /**
   * Scroll the chat to its top, load an older page there (see `olderPage`) and
   * follow the scroll position on every frame: the content the user reads must
   * not move. An inverted list counts its offset from the newest row, so the
   * position must never go down while the page comes. A release build has no
   * tree to search: there the chat screen may leave its list in `__chatList`.
   */
  topLoad: async (ms = 500) => {
    const list = fibers()
      .flatMap(fiber => {
        const node = fiber.stateNode as ScrollingList | null | undefined

        return typeof node?.scrollToOffset === 'function' ? [node] : []
      })
      .at(-1) ?? (globalThis as { __chatList?: ScrollingList }).__chatList
    // A FlatList keeps the position in the VirtualizedList it wraps.
    const metrics = list?._scrollMetrics ?? list?._listRef?._scrollMetrics

    if (!list || !metrics) {
      return 'no list'
    }

    list.scrollToOffset?.({ offset: 1e7, animated: false })
    await new Promise(resolve => setTimeout(resolve, 600))
    const start = metrics.offset
    const offsets: number[] = []
    let watching = true
    const frame = () => {
      offsets.push(metrics.offset)

      if (watching) {
        requestAnimationFrame(frame)
      }
    }

    requestAnimationFrame(frame)
    const page = olderPage('sample-tools', ms)

    // The user reaches the top while the page loads, so the spinner is on screen when the rows come.
    await new Promise(resolve => setTimeout(resolve, 150))
    list.scrollToOffset?.({ offset: 1e7, animated: false })
    await page
    await new Promise(resolve => setTimeout(resolve, 1200))
    watching = false

    const top = Math.max(...offsets)

    return { start: Math.round(start), top: Math.round(top), lowestAfterTop: Math.round(Math.min(...offsets.slice(offsets.indexOf(top)))), lowest: Math.round(Math.min(...offsets)), end: Math.round(metrics.offset), downMoves: offsets.filter((offset, index) => index > 0 && offset < offsets[index - 1] - 0.5).length }
  },
  /** Count the slow frames from now until the returned function is called. */
  watchFrames,
  /** The requests since the last call, then an empty list. */
  times: () => requestTimes.splice(0),
  /** Run `action`, then count the milliseconds until a text with `sees` is on screen. */
  timeTo: async (action: () => unknown, sees: string, limitMs = 30_000) => {
    const start = performance.now()

    await action()

    while (performance.now() - start < limitMs) {
      if (helpers.texts().some(text => text.includes(sees))) {
        return `${Math.round(performance.now() - start)} ms to "${sees}"`
      }

      await new Promise(resolve => requestAnimationFrame(resolve))
    }

    return `not seen in ${limitMs} ms: "${sees}"`
  },
  /** Record gateway events by the start of their type (`h.trace("tool.")`); `h.traced()` reads them. `h.trace()` stops. */
  trace: (prefix?: string) => {
    stopTrace?.()
    stopTrace = null
    traced.length = 0

    if (prefix === undefined) {
      return 'trace off'
    }

    stopTrace = onGatewayEvent(event => {
      if (event.type.startsWith(prefix)) {
        traced.push(JSON.stringify(event).slice(0, TRACE_CHARS))
        traced.splice(0, Math.max(0, traced.length - TRACE_ROWS))
      }
    })

    return `tracing ${prefix}`
  },
  traced: () => traced,
  rpc,
  api: currentApi,
  /** Stage a file by its path, past the native picker that a script cannot use. */
  stage,
  /** The call audio, for a check of the microphone with no call. */
  audio: duplexAudio,
  voiceTrace,
  /** The tap on a notification, which a script cannot make. */
  openFromPush,
  /** Answer the approval of a session as a button of its notification does. */
  answerFromPush,
  notifications: Notifications,
  registerPush,
  unregisterPush,
  /** The screen view: is the picture asked for, and a tap on it, which a script cannot make. */
  screenWatching,
  sendScreenInput,
  /** The end of the chat list, which a script cannot scroll to. */
  loadMoreSessions,
  /** The export, past the share sheet that a script cannot close. */
  exportSessionText,
  /** A copy of a chat, for a check that deletes chats. */
  branchSession,
  /** The top of a chat, which a script cannot scroll to. */
  loadOlderHistory,
  setPreference,
  setWake,
  /** Start the gpt-live engine with no call, to see how far a host with no OpenAI key lets it go. Resolves with what happened. */
  gptLive: async () => {
    const seen: string[] = []
    const note = (name: string) => (...values: unknown[]) => void seen.push(`${name} ${values.join(' ')}`)
    const engine = new GptLiveEngine(currentApi()!, () => [], {
      partial: note('partial'),
      hearing: note('hearing'),
      barge: note('barge'),
      transcribing: note('transcribing'),
      utterance: note('utterance'),
      stopWord: note('stopWord'),
      changed: note('changed'),
      lost: note('lost')
    })

    try {
      await engine.start()
      seen.push('started')
    } catch (error) {
      seen.push(`start failed: ${String(error)}`)
    }

    engine.stop()

    return seen
  },
  /** Say a recording into the call with the microphone muted: base64 of mono int16 PCM at 16 kHz. See `scripts/say-to-call.sh`. */
  hear: (base64: string) => {
    setCallMuted(true)
    duplexAudio?.setMuted(true)
    injectSpeech(pcmBytes(base64))

    return 'fed'
  },
  stores: { $callLevel, $screen, $screenHold, $screenPicture, $push, $shownSession, $attachments, $previews, $call, $dictation, $engines, $preferences, $wake, $work, $conversations, $linkState, $requests, $sessions, $sessionSource, $sessionView, $pane },

  /** Move the list of the top screen to an offset, which a script cannot do with a finger. A chat counts from its newest message. */
  scroll: (offset: number) => {
    const lists = fibers().flatMap(fiber => {
      const list = fiber.stateNode as { scrollToOffset?: (to: { offset: number; animated: boolean }) => void } | null | undefined

      return typeof list?.scrollToOffset === 'function' ? [list] : []
    })

    lists.at(-1)?.scrollToOffset?.({ offset, animated: false })

    return `lists: ${lists.length}`
  },

  /**
   * Scroll the list of the top screen down `step` points a frame for `ms`, and
   * count the frames of the JavaScript thread that took too long: a measure
   * of how the list keeps up while new rows come on screen.
   */
  jank: (ms = 4000, step = 24) =>
    new Promise(resolve => {
      const list = fibers()
        .flatMap(fiber => {
          const node = fiber.stateNode as { scrollToOffset?: (to: { offset: number; animated: boolean }) => void } | null | undefined

          return typeof node?.scrollToOffset === 'function' ? [node] : []
        })
        .at(-1)
      const gaps: number[] = []
      const start = performance.now()
      let last = start
      let offset = 0
      const frame = (at: number) => {
        gaps.push(at - last)
        last = at
        offset += step
        list?.scrollToOffset?.({ offset, animated: false })

        if (at - start < ms) {
          requestAnimationFrame(frame)
        } else {
          const sorted = [...gaps].sort((a, b) => a - b)

          resolve({
            frames: gaps.length,
            fps: Math.round((gaps.length * 1000) / (at - start)),
            over25ms: gaps.filter(gap => gap > 25).length,
            over50ms: gaps.filter(gap => gap > 50).length,
            p95ms: Math.round(sorted[Math.floor(sorted.length * 0.95)] ?? 0),
            worstMs: Math.round(sorted.at(-1) ?? 0),
            offset
          })
        }
      }

      requestAnimationFrame(frame)
    }),

  /** Every string on screen, in order. Screens under the current one are included. */
  texts: () => fibers().filter(f => f.tag === HOST_TEXT).map(f => String(f.memoizedProps)),

  /** The name of every control that can be pressed. */
  labels: () => pressables().map(nameOf).filter(Boolean),

  /**
   * Press the control whose accessibility label or text is exactly this. A
   * part of a name never matches here: "Send" must not press a list row named
   * "Send message to ...". Use `pressLike` to press by a part of a name.
   */
  press: (what: string, nth = 0) => pressOne(pressables().filter(fiber => labelOf(fiber) === what || nameOf(fiber) === what).at(nth), what),

  /** Set a switch by the start of its accessibility label ("Airtable"). The label ends in ": on" or ": off". */
  flip: (what: string, on: boolean) => {
    const hit = fibers().find(fiber => typeof props(fiber).onValueChange === 'function' && String(props(fiber).accessibilityLabel ?? '').startsWith(`${what}: `))

    if (!hit) {
      return `not found: ${what}`
    }

    if (props(hit).disabled) {
      return `disabled: ${what}`
    }

    ;(props(hit).onValueChange as (value: boolean) => void)(on)

    return `set ${String(props(hit).accessibilityLabel)} -> ${on ? 'on' : 'off'}`
  },

  /** Show the wide layout (list beside chat) on a phone, or give the choice back to the width with null. */
  wide: (on: boolean | null) => ($wideOverride.set(on), `wide: ${String(on)}`),

  /** The switches on screen, by their labels. */
  switches: () => [...new Set(fibers().filter(fiber => typeof props(fiber).onValueChange === 'function').map(fiber => String(props(fiber).accessibilityLabel ?? '')))],

  /** Press the first control whose name contains this. For a long title; never for a button. */
  pressLike: (what: string, nth = 0) => pressOne(pressables().filter(fiber => nameOf(fiber).includes(what)).at(nth), what),

  /** Hold the first control that has a long press and this name. */
  longPress: (what: string) => {
    const hit = fibers().find(fiber => typeof props(fiber).onLongPress === 'function' && nameOf(fiber).includes(what))

    if (!hit) {
      return `not found: ${what}`
    }

    ;(props(hit).onLongPress as (event: unknown) => void)({ nativeEvent: {} })

    return `held: ${nameOf(hit)}`
  },

  /** Replace the text of the input with this accessibility label. */
  type: (text: string, label = 'Message') => {
    const input = fibers().find(fiber => typeof props(fiber).onChangeText === 'function' && props(fiber).accessibilityLabel === label)

    if (!input) {
      return `no input: ${label}`
    }

    ;(props(input).onChangeText as (text: string) => void)(text)

    return 'typed'
  },

  wait: (ms: number) => new Promise(resolve => setTimeout(resolve, ms))
}

// A fast refresh runs this file again. Only the newest copy may hold a connection.
const slot = globalThis as { __driverCopy?: number }
const copy = (slot.__driverCopy ?? 0) + 1

slot.__driverCopy = copy

function dial(): void {
  if (slot.__driverCopy !== copy) {
    return
  }

  const socket = new WebSocket(`ws://127.0.0.1:${PORT}`)
  let pending = 0
  let idle: ReturnType<typeof setTimeout> | null = null

  // A script that ended with no close frame leaves this socket open and deaf. Drop a socket that is quiet after its last answer.
  const watch = () => {
    if (idle) {
      clearTimeout(idle)
    }

    idle = pending ? null : setTimeout(drop, IDLE_MS)
  }

  // The close event of a deaf socket may never come, so the next dial does not wait for it.
  const drop = () => {
    socket.onclose = null
    socket.onmessage = null
    socket.close()
    setTimeout(dial, REDIAL_MS)
  }

  const answer = (body: object) => {
    pending -= 1
    socket.send(JSON.stringify(body))
    watch()
  }

  socket.onmessage = event => {
    const { id, code } = JSON.parse(String(event.data)) as { id: number; code: string }

    pending += 1
    watch()

    // The script is the developer's own. Running its text is the purpose of this file.
    Promise.resolve((0, eval)(`(async h => (${code}))`)(helpers))
      .then(value => answer({ id, value: value ?? null }))
      .catch(error => answer({ id, error: String(error) }))
  }

  socket.onclose = () => {
    if (idle) {
      clearTimeout(idle)
    }

    setTimeout(dial, REDIAL_MS)
  }
}

dial()
