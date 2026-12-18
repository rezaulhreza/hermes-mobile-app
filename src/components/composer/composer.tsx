import { Feather } from '@expo/vector-icons'
import { useStore } from '@nanostores/react'
import { memo, type Ref, useCallback, useEffect, useImperativeHandle, useMemo, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'

import { StagedAttachment } from '@/components/attachments'
import { BotAvatar } from '@/components/bot-sheet'
import { DictationControls, DictationNotice, DictationText, useDictation } from '@/components/dictation'
import { MentionText } from '@/components/mention-text'
import type { Attachment } from '@/core/attachments'
import type { Bot } from '@/core/bots'
import { activeTrigger, applyCompletion } from '@/core/composer'
import { botChoices, chatMentionParts, withBotChoices } from '@/core/mentions'
import { completeDraft, type Completions, type SendMode } from '@/store/chat'
import { $callMuted, $callSession, setCallMuted } from '@/store/voice'
import { TOUCH, type } from '@/theme/tokens'
import { useTheme } from '@/theme/use-theme'

import { ComposerSurface, look, PILL_BUTTON, useComposerColours } from './look'

/** What a screen can do to the field from outside: a prefill, a quoted line, a picked command. */
export interface ComposerHandle {
  /** Put this text in the field, in place of what is there. */
  set(text: string): void
  /** Add this text after what is there, with `separator` between the two when the field is not empty. */
  append(text: string, separator: string): void
}

export interface ComposerProps {
  ref?: Ref<ComposerHandle>
  /** "Message Hermes", or "New chat with Hermes". The one thing that differs between screens. */
  placeholder: string
  /** The conversation, for the completions of `/` and `@`. Null before its session exists. */
  sessionId: string | null
  /** No conversation yet, and Send starts one (the screen of one agent). Without it Send waits for the session. */
  startsChat?: boolean
  /** The link to the host is open: the microphone, Live voice and Send work. */
  linkOpen: boolean
  /** The agent works on a turn: a message can wait for the turn or steer it, and an empty field can stop it. */
  running: boolean
  /** The files picked for the next message. */
  staged: readonly Attachment[]
  /** The attachment list is open. */
  adding: boolean
  bots: readonly Bot[] | null
  /** The bot of this chat, for the mentions. */
  self: string | undefined
  /** The plugins a message can name, for the mentions. */
  plugins: readonly string[]
  /** Send the field. True: it went, and the field is emptied. */
  onSend: (text: string, mode: SendMode) => boolean
  /** Open or close the attachment list. Absent: the screen takes no attachments, and the plus is not shown. */
  onToggleAdding?: () => void
  onOpenAttachment: (index: number) => void
  onRemoveAttachment: (id: string) => void
  onStopTurn: () => void
  /** Start Live voice. Absent: the screen has no Live voice. */
  onStartCall?: () => void
}

/**
 * The message composer of a chat. The text of the field lives here and not in the screen, so a
 * key or a dictated word draws the composer and never the transcript. The screen gives it stable
 * callbacks and writes to the field only through the handle.
 */
export const Composer = memo(function Composer({
  ref,
  placeholder,
  sessionId,
  startsChat = false,
  linkOpen,
  running,
  staged,
  adding,
  bots,
  self,
  plugins,
  onSend,
  onToggleAdding,
  onOpenAttachment,
  onRemoveAttachment,
  onStopTurn,
  onStartCall
}: ComposerProps) {
  const t = useTheme()
  const c = useComposerColours()
  const [draft, setDraft] = useState('')
  // Only whether a call is open: the words and the phase of a call must not draw the composer again.
  const call = useStore($callSession)
  const callMuted = useStore($callMuted)

  useImperativeHandle(
    ref,
    () => ({
      set: text => setDraft(text),
      append: (text, separator) => setDraft(current => (current.trim() ? `${current.trimEnd()}${separator}${text}` : text))
    }),
    []
  )

  const hasContent = draft.trim().length > 0 || staged.some(item => item.state === 'ready')
  const uploading = staged.some(item => item.state === 'uploading')
  const canSend = (Boolean(sessionId) || startsChat) && linkOpen && hasContent && !uploading

  const [completions, setCompletions] = useState<Completions | null>(null)
  const trigger = useMemo(() => activeTrigger(draft), [draft])

  // Ask for completions a moment after the last key, and drop an answer that arrives after the field moved on.
  useEffect(() => {
    if (!sessionId || !trigger) {
      return
    }

    let cancelled = false
    const timer = setTimeout(() => {
      void completeDraft(sessionId, trigger).then(result => !cancelled && setCompletions(result))
    }, 120)

    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [sessionId, trigger])

  // The bots come from the list the phone has, so they show at once and before the files of the host.
  const shown = trigger
    ? (trigger.kind === 'path' ? withBotChoices(botChoices(bots ?? [], trigger.word, self), completions?.items ?? [], bots ?? []) : (completions?.items ?? [])).slice(0, 8)
    : []

  const send = (mode: SendMode, text = draft) => {
    if (onSend(text, mode)) {
      setDraft('')
      setCompletions(null)
    }
  }

  // Send while the microphone listens: the screen gets the field with the final words.
  const sendSpoken = useCallback((text: string) => onSend(text, 'queue'), [onSend])
  const dictation = useDictation({ draft, setDraft, onSend: sendSpoken })
  const dictating = dictation.running && !call

  const mentions = useMemo(() => chatMentionParts(draft, bots ?? [], self, plugins), [draft, bots, self, plugins])

  // During a turn a plain message can wait for the turn (send) or join it (steer).
  const canSteer = running && canSend && !staged.length && !draft.trimStart().startsWith('/')

  const plus = onToggleAdding && (
    <RoundButton disabled={!sessionId || !linkOpen} icon={adding ? 'x' : 'plus'} label={adding ? 'Close the attachment list' : 'Add a photo or a file'} onPress={onToggleAdding} size={dictating ? 40 : PILL_BUTTON} />
  )

  const field = (
    <TextInput
      accessibilityLabel="Message"
      autoCapitalize={draft.startsWith('/') || draft.startsWith('@') ? 'none' : 'sentences'}
      // While a dictation runs the field shows its words as they come: the user edits them after the stop.
      editable={!dictation.running}
      multiline
      onChangeText={setDraft}
      placeholder={placeholder}
      placeholderTextColor={c.muted}
      // An empty field is one line high. iOS keeps the height of the text that was sent until the next key.
      style={[type.body, { color: c.ink }, dictating ? look.dictationInput : [look.input, !draft && look.inputEmpty]]}
    >
      {dictation.running ? <DictationText typed={dictation.typed} /> : <MentionText parts={mentions} typed />}
    </TextInput>
  )

  return (
    <View style={look.dock}>
      {shown.length ? (
        <View style={[look.list, { backgroundColor: c.sheet, borderColor: c.line }]}>
          {shown.map((item, index) => {
            const bot = 'bot' in item ? bots?.find(known => known.name === item.bot) : undefined

            return (
              <Pressable
                accessibilityRole="button"
                key={`${item.text}:${index}`}
                onPress={() => trigger && setDraft(applyCompletion(draft, trigger, item.text, completions?.replaceFrom))}
                style={({ pressed }) => [look.listRow, index > 0 && { borderTopColor: c.line, borderTopWidth: StyleSheet.hairlineWidth }, pressed && { backgroundColor: c.pressed }]}
              >
                {bot ? <BotAvatar bot={bot} size={26} t={t} /> : null}
                <Text numberOfLines={1} style={[type.label, { color: c.ink }]}>
                  {item.display || item.text}
                </Text>
                {item.meta ? (
                  <Text numberOfLines={1} style={[type.small, look.fill, { color: c.muted }]}>
                    {item.meta}
                  </Text>
                ) : null}
              </Pressable>
            )
          })}
        </View>
      ) : null}
      <DictationNotice />
      <ComposerSurface tall={dictating}>
        {staged.length ? (
          <ScrollView contentContainerStyle={look.chips} horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false}>
            {staged.map((item, index) => (
              <StagedAttachment item={item} key={item.id} onOpen={() => onOpenAttachment(index)} onRemove={() => onRemoveAttachment(item.id)} />
            ))}
          </ScrollView>
        ) : null}
        {dictating ? (
          // A dictation: the words take the whole first row; the second has the waveform, Stop and Send.
          <>
            {field}
            <View style={look.dictationRow}>
              {plus}
              <DictationControls onSend={dictation.sendNow} onStop={dictation.toggle} state={dictation.state} />
            </View>
          </>
        ) : (
          <View style={look.row}>
            {plus}
            {field}
            {canSteer ? (
              <Pressable
                accessibilityHint="The agent reads the message after its current step, in this turn"
                accessibilityLabel="Steer"
                accessibilityRole="button"
                hitSlop={6}
                onPress={() => send('steer')}
                style={({ pressed }) => [look.steer, { backgroundColor: c.soft }, pressed && look.dim]}
              >
                <Text style={[type.label, { color: c.ink }]}>Steer</Text>
              </Pressable>
            ) : null}
            {linkOpen ? (
              // The microphone stays, with or without words in the field, and before the session exists.
              call ? (
                // Live voice has the microphone: the same button turns it off and on.
                <RoundButton icon={callMuted ? 'mic-off' : 'mic'} label={callMuted ? 'Turn the microphone on' : 'Mute'} onPress={() => setCallMuted(!callMuted)} />
              ) : (
                <RoundButton icon="mic" label="Dictate a message" onPress={dictation.toggle} />
              )
            ) : null}
            {running && !hasContent ? (
              <RoundButton icon="square" label="Stop" onPress={onStopTurn} />
            ) : !hasContent && sessionId && linkOpen ? (
              call || !onStartCall ? null : <RoundButton icon="phone" label="Start Live voice" onPress={onStartCall} strong />
            ) : (
              <RoundButton disabled={!canSend} icon="arrow-up" label={running ? 'Queue for the next turn' : 'Send'} onPress={() => send('queue')} strong />
            )}
          </View>
        )}
      </ComposerSurface>
    </View>
  )
})

/** A round button inside the composer. `strong`: the filled one, for Live voice and Send. */
function RoundButton({
  icon,
  label,
  onPress,
  strong,
  disabled,
  size = PILL_BUTTON
}: {
  icon: 'plus' | 'x' | 'mic' | 'mic-off' | 'square' | 'phone' | 'arrow-up'
  label: string
  onPress: () => void
  strong?: boolean
  disabled?: boolean
  size?: number
}) {
  const c = useComposerColours()

  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{ disabled: Boolean(disabled) }}
      disabled={disabled}
      hitSlop={Math.max(0, (TOUCH - size) / 2)}
      onPress={() => onPress()}
      style={({ pressed }) => [look.pillButton, size !== PILL_BUTTON && { width: size, height: size, borderRadius: size / 2 }, strong && { backgroundColor: c.strong }, (pressed || disabled) && look.dim]}
    >
      <Feather color={strong ? c.onStrong : c.ink} name={icon} size={strong ? 19 : 20} />
    </Pressable>
  )
}
