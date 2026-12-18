import { Feather } from '@expo/vector-icons'
import { useStore } from '@nanostores/react'
import { useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native'

import { barHeight, dictationFaultLine, dictationParts, heardWords, pushLevel, withDictation } from '@/core/dictation'
import { $dictation, $dictationHeard, $dictationLevel, $dictationNotice, cancelDictation, dictate, prepareDictation } from '@/store/voice'
import { radius, space, TOUCH, type } from '@/theme/tokens'
import { useTheme } from '@/theme/use-theme'

import { IconButton } from './ui'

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
export function useDictation({ draft, setDraft, onSend }: { draft: string; setDraft: (text: string) => void; onSend: (text: string) => void }) {
  const state = useStore($dictation)
  const heard = useStore($dictationHeard)
  // The user ended the dictation with the send button: the field goes when the final words are in.
  const sendSpoken = useRef(false)
  // The field as it was at the tap: the words go after it.
  const typed = useRef('')
  // The same, for the screen: the field shows it in ink and the live words after it in grey.
  const [typedShown, setTypedShown] = useState('')
  const latest = useRef(draft)
  const running = state !== 'off'

  // A dictation that starts later needs the field as it is then.
  useEffect(() => {
    latest.current = draft
  }, [draft])

  // The host is asked what it can do before the first tap, so the tap does not wait for it.
  useEffect(() => prepareDictation(), [])

  // The live words, in the field while the user talks. The end of a dictation writes the final words.
  useEffect(() => {
    const words = heardWords(heard)

    if (running && words) {
      setDraft(withDictation(typed.current, words))
    }
  }, [running, heard, setDraft])

  // Each dictation started here has a number. A result for an older number is not used.
  const run = useRef(0)
  // The send of the screen as it is now, not as it was at the tap.
  const send = useRef(onSend)

  useEffect(() => {
    send.current = onSend
  }, [onSend])

  const finish = (text: string) => {
    if (sendSpoken.current && text.trim()) {
      sendSpoken.current = false
      setDraft('')
      send.current(text)
    } else {
      sendSpoken.current = false
      setDraft(text)
    }
  }

  const speak = (andSend = false) => {
    if ($dictation.get() === 'off') {
      typed.current = latest.current
      setTypedShown(latest.current)
      sendSpoken.current = false
      const mine = ++run.current

      dictate()
        .then(said => run.current === mine && finish(withDictation(typed.current, said)))
        .catch(error => {
          // Nothing runs on after a fault: the field keeps what the user typed, and one line says why.
          if (run.current === mine) {
            sendSpoken.current = false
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
      setTimeout(() => {
        if (run.current === mine && sendSpoken.current) {
          run.current += 1
          finish(withDictation(typed.current, heardWords($dictationHeard.get())))
          cancelDictation()
        }
      }, SEND_WAIT_MS)
    }

    // The second tap ends the dictation. Its words come to the call that started it.
    dictate().catch(() => undefined)
  }

  return {
    state,
    speak,
    /** A dictation runs: the field shows its words and is not typed in. */
    running,
    /** The field while a dictation runs: the fixed text, then the words that can still change. Null: no dictation. */
    parts: running ? dictationParts(typedShown, heard) : null
  }
}

/** The microphone of a message field. While a dictation runs, the second row of the field has its controls. */
export function DictationButton({ onPress }: { onPress: () => void }) {
  return <IconButton icon="mic" label="Dictate a message" onPress={() => onPress()} />
}

/**
 * The text of a message field while a dictation runs, as the children of its TextInput: what is
 * typed and final in ink, the words that can still change in grey italic.
 */
export function DictationText({ parts }: { parts: { fixed: string; live: string } }) {
  const t = useTheme()

  return (
    <>
      <Text style={{ color: t.ink }}>{parts.fixed}</Text>
      {parts.live ? <Text style={[styles.live, { color: t.muted }]}>{parts.live}</Text> : null}
    </>
  )
}

/**
 * The second row of a message field while a dictation runs: a waveform of the microphone, then
 * Stop (the words stay in the field to edit) and Send (the field goes with the last words).
 */
export function DictationControls({ state, onStop, onSend }: { state: DictationState; onStop: () => void; onSend: () => void }) {
  const t = useTheme()

  return (
    <View style={styles.controls}>
      <DictationWave />
      <Pressable
        accessibilityLabel={state === 'starting' ? 'Cancel dictation' : 'Stop dictation'}
        accessibilityRole="button"
        hitSlop={(TOUCH - SIZE) / 2}
        onPress={() => onStop()}
        style={({ pressed }) => [styles.square, { backgroundColor: t.soft }, pressed && styles.dim]}
      >
        {state === 'starting' ? <ActivityIndicator color={t.ink} size="small" /> : <Feather color={t.ink} name="square" size={14} />}
      </Pressable>
      <Pressable
        accessibilityLabel="Send"
        accessibilityRole="button"
        hitSlop={(TOUCH - SIZE) / 2}
        onPress={() => onSend()}
        style={({ pressed }) => [styles.square, { backgroundColor: t.accentFill }, pressed && styles.dim]}
      >
        <Feather color={t.onAccent} name="arrow-up" size={18} />
      </Pressable>
    </View>
  )
}

/** How many level samples the waveform shows: about three seconds of the microphone. */
const BARS = 36

/** The loudness of the microphone over the last seconds: a dot while it is quiet, a bar for a voice. */
function DictationWave() {
  const t = useTheme()
  const [levels, setLevels] = useState<number[]>(() => Array.from({ length: BARS }, () => 0))

  useEffect(() => $dictationLevel.listen(level => setLevels(known => pushLevel(known, level, BARS))), [])

  return (
    <View accessibilityLabel="Listening" accessible style={styles.wave}>
      {levels.map((level, index) => {
        const height = barHeight(level)

        return (
          <View key={index} style={styles.slot}>
            <View style={[height ? { height: Math.round(WAVE_HEIGHT * height), borderRadius: 2 } : styles.dot, styles.bar, { backgroundColor: height ? t.ink : t.muted }]} />
          </View>
        )
      })}
    </View>
  )
}

const WAVE_HEIGHT = 26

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
const SIZE = 36

const styles = StyleSheet.create({
  live: { fontStyle: 'italic' },
  controls: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm },
  wave: { flex: 1, height: SIZE, flexDirection: 'row', alignItems: 'center' },
  slot: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  bar: { width: 3 },
  dot: { height: 3, borderRadius: 1.5 },
  square: { width: SIZE, height: SIZE, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center' },
  dim: { opacity: 0.55 },
  notice: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: space.xs, paddingHorizontal: space.md, paddingTop: space.xs },
  noticeText: { flexShrink: 1 }
})
