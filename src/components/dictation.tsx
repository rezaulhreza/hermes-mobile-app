import { Feather } from '@expo/vector-icons'
import { useStore } from '@nanostores/react'
import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native'

import { barHeight, dictationFaultLine, dictationParts, heardWords, pushLevel, withDictation } from '@/core/dictation'
import { $dictation, $dictationHeard, $dictationLevel, $dictationNotice, cancelDictation, dictate, prepareDictation } from '@/store/voice'
import { space, TOUCH, type } from '@/theme/tokens'
import { useTheme } from '@/theme/use-theme'

import { DICTATION_BUTTON, look, useComposerColours } from './composer/look'
import { useStableCallback } from './use-stable-callback'

type DictationState = ReturnType<typeof $dictation.get>

/**
 * Dictation for a message field, the same in a chat and in a group chat. The
 * words go into the field while the user talks, after what the user typed
 * before the tap. A pause does not end it: the user ends it. `speak()` starts
 * a dictation, or ends the one that runs: the final words then replace the
 * live ones and the user reads, edits and sends. `speak(true)` ends it and
 * gives the field, typed text and dictated words, to `onSend` when the final
 * words are in, or after a short wait with the words the field shows.
 */
export function useDictation({ draft, setDraft, onSend }: { draft: string; setDraft: (text: string) => void; onSend: (text: string) => boolean | void }) {
  const state = useStore($dictation)
  // A dictation started in this field. Another field (a screen under this one) does not show it.
  const [own, setOwn] = useState(false)
  // The user ended the dictation with the send button: the field goes when the final words are in.
  const sendSpoken = useRef(false)
  // The field as it was at the tap: the words go after it.
  const typed = useRef('')
  // The same, for the screen: the field shows it in ink and the live words after it in grey.
  const [typedShown, setTypedShown] = useState('')
  const latest = useRef(draft)
  const running = own && state !== 'off'

  // A dictation that starts later needs the field as it is then.
  useEffect(() => {
    latest.current = draft
  }, [draft])

  // The host is asked what it can do before the first tap, so the tap does not wait for it.
  useEffect(() => prepareDictation(), [])

  // While the user talks the field shows the heard words from the store (`DictationText`), with no
  // copy in the draft and no render of the composer for a new word. The draft gets the words once,
  // when the dictation ends.
  const lastWords = useRef('')
  // Each dictation started here has a number. A result for an older number is not used.
  const run = useRef(0)

  useEffect(
    () =>
      $dictationHeard.listen(heard => {
        const words = heardWords(heard)

        // The end of a dictation empties the store first: that is not "no words".
        if (words && run.current && $dictation.get() !== 'off') {
          lastWords.current = words
        }
      }),
    []
  )

  // Before the screen is drawn without the dictation, so the words do not blink out until the final ones come.
  useLayoutEffect(() => {
    if (!running && lastWords.current) {
      setDraft(withDictation(typed.current, lastWords.current))
      lastWords.current = ''
    }
  }, [running, setDraft])

  // The send of the screen as it is now, not as it was at the tap.
  const send = useRef(onSend)

  useEffect(() => {
    send.current = onSend
  }, [onSend])

  const finish = (text: string) => {
    // The final words are in: the live ones are not written to the field again.
    lastWords.current = ''
    setOwn(false)

    if (sendSpoken.current && text.trim()) {
      sendSpoken.current = false
      setDraft('')

      // A send the screen refused (no link, an upload still running) keeps the words in the field.
      if (send.current(text) === false) {
        setDraft(text)
      }
    } else {
      sendSpoken.current = false
      setDraft(text)
    }
  }

  // A send that waits for the final words. It is cleared when the screen goes.
  const sendTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  // A screen that goes leaves no microphone open and no timer behind.
  useEffect(
    () => () => {
      if (sendTimer.current) {
        clearTimeout(sendTimer.current)
      }

      if (run.current && $dictation.get() !== 'off') {
        run.current += 1
        cancelDictation()
      }
    },
    []
  )

  const speak = useStableCallback((andSend: boolean = false) => {
    if ($dictation.get() === 'off') {
      typed.current = latest.current
      lastWords.current = ''
      setTypedShown(latest.current)
      setOwn(true)
      sendSpoken.current = false
      const mine = ++run.current

      dictate()
        .then(said => run.current === mine && finish(withDictation(typed.current, said)))
        .catch(error => {
          // Nothing runs on after a fault: the field keeps what the user typed, and one line says why.
          if (run.current === mine) {
            sendSpoken.current = false
            lastWords.current = ''
            setOwn(false)
            setDraft(typed.current)
          }

          $dictationNotice.set(dictationFaultLine(error instanceof Error ? error.message : String(error)))
        })

      return
    }

    if (andSend) {
      sendSpoken.current = true
      const mine = run.current

      // The final words have a short time to come. A slow host does not hold the message: it goes
      // with the words the field shows, and the dictation stops.
      sendTimer.current = setTimeout(() => {
        sendTimer.current = null

        if (run.current === mine && sendSpoken.current) {
          run.current += 1
          finish(withDictation(typed.current, heardWords($dictationHeard.get())))
          cancelDictation()
        }
      }, SEND_WAIT_MS)
    }

    // The second tap ends the dictation. Its words come to the call that started it.
    dictate().catch(() => undefined)
  })

  const toggle = useCallback(() => speak(false), [speak])
  const sendNow = useCallback(() => speak(true), [speak])

  return {
    state,
    speak,
    /** Start a dictation, or stop the one that runs and keep its words in the field. */
    toggle,
    /** Stop the dictation and send the field with its final words. */
    sendNow,
    /** A dictation runs: the field shows its words and is not typed in. */
    running,
    /** The field as it was at the tap: the dictated words go after it. */
    typed: typedShown
  }
}

/**
 * The text of a message field while a dictation runs, as the children of its TextInput: what is
 * typed and final in ink, the words that can still change in grey italic.
 */
export function DictationText({ typed }: { typed: string }) {
  const c = useComposerColours()
  // The words come from the store here, so a new word draws this text and not the composer.
  const parts = dictationParts(typed, useStore($dictationHeard))

  return (
    <>
      <Text style={{ color: c.ink }}>{parts.fixed}</Text>
      {parts.live ? <Text style={[look.live, { color: c.muted }]}>{parts.live}</Text> : null}
    </>
  )
}

/**
 * The second row of a message field while a dictation runs: a waveform of the microphone, then
 * Stop (the words stay in the field to edit) and Send (the field goes with the last words).
 * Both are round, 40 points.
 */
export const DictationControls = memo(function DictationControls({ state, onStop, onSend }: { state: DictationState; onStop: () => void; onSend: () => void }) {
  const c = useComposerColours()

  return (
    <>
      <DictationWave />
      <Pressable
        accessibilityLabel={state === 'starting' ? 'Cancel dictation' : 'Stop and edit'}
        accessibilityRole="button"
        hitSlop={(TOUCH - DICTATION_BUTTON) / 2}
        onPress={() => onStop()}
        style={({ pressed }) => [look.dictationButton, { backgroundColor: c.soft }, pressed && look.dim]}
      >
        {state === 'starting' ? <ActivityIndicator color={c.ink} size="small" /> : <View style={[look.stopMark, { backgroundColor: c.ink }]} />}
      </Pressable>
      <Pressable
        accessibilityLabel="Send now"
        accessibilityRole="button"
        hitSlop={(TOUCH - DICTATION_BUTTON) / 2}
        onPress={() => onSend()}
        style={({ pressed }) => [look.dictationButton, { backgroundColor: c.strong }, pressed && look.dim]}
      >
        <Feather color={c.onStrong} name="arrow-up" size={19} />
      </Pressable>
    </>
  )
})

/** How many level samples the waveform shows: about four seconds of the microphone. */
const BARS = 48
/** The tallest bar, in points. */
const WAVE_HEIGHT = 16

/**
 * The loudness of the microphone over the last seconds: a dot while it is quiet, a bar for a
 * voice. It listens to the level itself, so a new level draws the waveform and nothing else.
 */
const DictationWave = memo(function DictationWave() {
  const c = useComposerColours()
  const [levels, setLevels] = useState<number[]>(() => Array.from({ length: BARS }, () => 0))

  useEffect(() => $dictationLevel.listen(level => setLevels(known => pushLevel(known, level, BARS))), [])

  return (
    <View accessibilityLabel="Listening" accessible style={look.wave}>
      {levels.map((level, index) => {
        const height = barHeight(level)

        return <View key={index} style={[look.bar, { height: height ? Math.max(4, Math.round(WAVE_HEIGHT * height)) : 2, backgroundColor: height ? c.ink : c.quiet }]} />
      })}
    </View>
  )
})

/** Why the last dictation stopped, in one line next to the microphone. It goes after a short time, or with a tap. */
export function DictationNotice() {
  const t = useTheme()
  const notice = useStore($dictationNotice)

  useEffect(() => {
    if (!notice) {
      return
    }

    const timer = setTimeout(() => $dictationNotice.set(null), NOTICE_MS)

    return () => clearTimeout(timer)
  }, [notice])

  return notice ? (
    <Pressable accessibilityHint="Closes the message" accessibilityLiveRegion="polite" accessibilityRole="button" onPress={() => $dictationNotice.set(null)} style={styles.notice}>
      <Feather color={t.muted} name="mic-off" size={13} />
      <Text numberOfLines={1} style={[type.small, styles.noticeText, { color: t.muted }]}>
        {notice}
      </Text>
    </Pressable>
  ) : null
}

/** How long a send during a dictation waits for the final words. */
const SEND_WAIT_MS = 2500
/** How long the reason for a stop stays next to the microphone. */
const NOTICE_MS = 10_000

const styles = StyleSheet.create({
  notice: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: space.xs, paddingHorizontal: space.md, paddingTop: space.xs },
  noticeText: { flexShrink: 1 }
})
