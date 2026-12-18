import { Feather } from '@expo/vector-icons'
import { useStore } from '@nanostores/react'
import { useEffect, useRef } from 'react'
import { ActivityIndicator, Pressable, StyleSheet, Text } from 'react-native'

import { dictationFaultLine, withDictation } from '@/core/dictation'
import { $dictation, $dictationNotice, $dictationWords, dictate, prepareDictation } from '@/store/voice'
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
 * gives the field to `onSend`, with no look at it.
 */
export function useDictation({ draft, setDraft, onSend }: { draft: string; setDraft: (text: string) => void; onSend: (text: string) => void }) {
  const state = useStore($dictation)
  const words = useStore($dictationWords)
  // The user ended the dictation with the send button.
  const sendSpoken = useRef(false)
  // The field as it was at the tap: the words go after it.
  const typed = useRef('')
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
    if (running && words) {
      setDraft(withDictation(typed.current, words))
    }
  }, [running, words, setDraft])

  const speak = (andSend = false) => {
    sendSpoken.current = andSend
    const starts = $dictation.get() === 'off'

    if (starts) {
      typed.current = latest.current
    }

    dictate()
      .then(said => {
        // The call that ended a dictation gets no words: the words come to the call that started it.
        if (!starts) {
          return
        }

        const text = withDictation(typed.current, said)

        if (sendSpoken.current && text.trim()) {
          sendSpoken.current = false
          setDraft('')
          onSend(text)
        } else {
          setDraft(text)
        }
      })
      .catch(error => {
        // Nothing runs on after a fault: the field is as the user left it, and one line says why.
        if (starts) {
          setDraft(typed.current)
        }

        $dictationNotice.set(dictationFaultLine(error instanceof Error ? error.message : String(error)))
      })
  }

  return {
    state,
    speak,
    /** A dictation runs: the field shows its words and is not typed in. */
    running,
    /** The text of an empty field while the user is heard. */
    placeholder: running ? (state === 'starting' ? 'Opening the microphone…' : 'Listening…') : null
  }
}

const BUTTON: Record<DictationState, { label: string }> = {
  off: { label: 'Dictate a message' },
  starting: { label: 'Cancel dictation' },
  listening: { label: 'Stop dictation' },
  hearing: { label: 'Stop dictation' },
  transcribing: { label: 'Stop dictation' }
}

/**
 * The microphone of a message field. While a dictation runs it is the button that stops it. A
 * microphone that is still opening shows that on the button itself.
 */
export function DictationButton({ state, onPress }: { state: DictationState; onPress: () => void }) {
  const t = useTheme()

  if (state === 'off') {
    return <IconButton icon="mic" label={BUTTON.off.label} onPress={() => onPress()} />
  }

  return (
    <Pressable
      accessibilityLabel={BUTTON[state].label}
      accessibilityRole="button"
      hitSlop={(TOUCH - SIZE) / 2 + 2}
      onPress={() => onPress()}
      style={({ pressed }) => [styles.button, { backgroundColor: t.greenBg }, pressed && styles.dim]}
    >
      {state === 'starting' ? <ActivityIndicator color={t.green} size="small" /> : <Feather color={t.green} name="square" size={15} />}
    </Pressable>
  )
}

/** The short way out of a dictation: the words go as they are, with no look at them. */
export function SendSpokenButton({ onPress }: { onPress: () => void }) {
  return <IconButton filled icon="arrow-up" label="Send what I said" onPress={() => onPress()} />
}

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

/** How long the reason for a stop stays next to the microphone. */
const NOTICE_MS = 10_000
const SIZE = 36

const styles = StyleSheet.create({
  button: { width: SIZE, height: SIZE, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  dim: { opacity: 0.55 },
  notice: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: space.xs, paddingHorizontal: space.md, paddingTop: space.xs },
  noticeText: { flexShrink: 1 }
})
