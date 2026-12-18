/**
 * PLACEHOLDER for the shared Composer. A plain field that starts a new chat
 * with the words typed in it. The shared Composer (work/dictation-live-98cd7b,
 * `src/components/composer/composer.tsx`) takes its place: it has the same
 * `placeholder` and `onSend`, and adds dictation and attachments.
 */

import { memo, useState } from 'react'
import { Alert, type StyleProp, StyleSheet, TextInput, type ViewStyle } from 'react-native'

import { GlassButton, GlassView } from '@/components/glass'
import { faultWords } from '@/core/format'
import { useTheme } from '@/theme/use-theme'

const HEIGHT = 52

export const NewChatField = memo(function NewChatField({
  placeholder,
  onSend,
  disabled,
  style
}: {
  placeholder: string
  onSend: (text: string) => Promise<void>
  disabled?: boolean
  style?: StyleProp<ViewStyle>
}) {
  const t = useTheme()
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)

  const send = async () => {
    if (busy || !text.trim()) {
      return
    }

    setBusy(true)

    try {
      await onSend(text)
      setText('')
    } catch (error) {
      Alert.alert('That did not work', faultWords(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <GlassView interactive style={[styles.field, style]}>
      <TextInput
        accessibilityLabel={placeholder}
        editable={!disabled && !busy}
        multiline
        onChangeText={setText}
        placeholder={placeholder}
        placeholderTextColor={t.muted}
        style={[styles.input, { color: t.ink }]}
        value={text}
      />
      <GlassButton disabled={disabled || busy || !text.trim()} icon="arrow-up" label="Start the chat" onPress={() => void send()} primary size={40} />
    </GlassView>
  )
})

const styles = StyleSheet.create({
  field: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, minHeight: HEIGHT, borderRadius: HEIGHT / 2, paddingLeft: 18, paddingRight: 6, paddingVertical: 6 },
  input: { flex: 1, fontSize: 16, maxHeight: 120, paddingTop: 10, paddingBottom: 10 }
})
