/**
 * One card of Catch up: the agent, the chat, its last messages, the request
 * that waits (if any) and a reply field. The card follows the finger on the
 * UI thread: to the right it is read (a green cover with a tick), to the left
 * it is kept unread. The JavaScript side hears only the end of the swipe.
 */

import { Feather } from '@expo/vector-icons'
import { forwardRef, memo, useImperativeHandle, useState } from 'react'
import { Alert, Pressable, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import Animated, { Extrapolation, FadeIn, interpolate, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated'

import { scheduleOnRN } from 'react-native-worklets'

import { RequestCard } from '@/components/request-card'
import type { Bot } from '@/core/bots'
import { type CardMessage, type CatchUpAction, type CatchUpItem, swipeOutcome } from '@/core/catch-up'
import { faultWords, previewLine, relativeTime } from '@/core/format'
import type { AgentAnswer, AgentRequest } from '@/core/requests'
import { fade, radius, space, type } from '@/theme/tokens'
import { useTheme } from '@/theme/use-theme'

import { AgentFace } from './rows'

export interface CardHandle {
  /** Send the card away as a swipe would: from a button. */
  fling: (action: CatchUpAction) => void
}

interface Props {
  item: CatchUpItem
  agentKey: string
  agentTitle: string
  bot?: Bot
  title: string
  messages: CardMessage[]
  request?: AgentRequest
  /** The card is under the top one: it does not move and takes no touch. */
  under?: boolean
  onDone: (action: CatchUpAction) => void
  onAnswer: (request: AgentRequest, answer: AgentAnswer) => void
  onReply: (text: string) => Promise<void>
  onOpenChat: () => void
}

export const CatchUpCard = memo(
  forwardRef<CardHandle, Props>(function CatchUpCard({ item, agentKey, agentTitle, bot, title, messages, request, under, onDone, onAnswer, onReply, onOpenChat }, ref) {
    const t = useTheme()
    const { width } = useWindowDimensions()
    const x = useSharedValue(0)
    const [reply, setReply] = useState('')
    const [sending, setSending] = useState(false)
    const at = item.row.last_active ?? item.row.started_at
    const asks = item.reason === 'needs-you'

    const fling = (action: CatchUpAction) => {
      'worklet'

      x.value = withTiming(action === 'read' ? width * 1.3 : -width * 1.3, { duration: 220 }, finished => {
        if (finished) {
          scheduleOnRN(onDone, action)
        }
      })
    }

    useImperativeHandle(ref, () => ({ fling: action => fling(action) }))

    const pan = Gesture.Pan()
      .enabled(!under)
      .activeOffsetX([-14, 14])
      .failOffsetY([-14, 14])
      .onChange(event => {
        x.value = event.translationX
      })
      .onEnd(event => {
        const action = swipeOutcome(event.translationX, event.velocityX, width)

        if (action) {
          fling(action)
        } else {
          x.value = withSpring(0, { damping: 18, stiffness: 220 })
        }
      })

    const cardStyle = useAnimatedStyle(() => ({
      transform: [{ translateX: x.value }, { rotate: `${interpolate(x.value, [-width, width], [-8, 8], Extrapolation.CLAMP)}deg` }]
    }))
    const readCover = useAnimatedStyle(() => ({ opacity: interpolate(x.value, [0, width * 0.3], [0, 0.92], Extrapolation.CLAMP) }))
    const keepCover = useAnimatedStyle(() => ({ opacity: interpolate(x.value, [-width * 0.3, 0], [0.92, 0], Extrapolation.CLAMP) }))

    const send = async () => {
      if (!reply.trim() || sending) {
        return
      }

      setSending(true)

      try {
        await onReply(reply)
        setReply('')
      } catch (error) {
        Alert.alert('That did not work', faultWords(error))
      } finally {
        setSending(false)
      }
    }

    return (
      <GestureDetector gesture={pan}>
        <Animated.View
          accessibilityElementsHidden={under}
          entering={under ? undefined : FadeIn.duration(160)}
          importantForAccessibility={under ? 'no-hide-descendants' : 'auto'}
          pointerEvents={under ? 'none' : 'auto'}
          style={[styles.card, { backgroundColor: t.paper, borderColor: t.line }, under ? styles.under : cardStyle]}
        >
          <View style={styles.head}>
            <AgentFace agentKey={agentKey} bot={bot} mood="idle" size={36} t={t} />
            <View style={styles.fill}>
              <Text numberOfLines={1} style={[styles.title, { color: t.ink }]}>
                {title}
              </Text>
              <Text numberOfLines={1} style={[type.small, { color: asks ? t.needsYou : t.muted }]}>
                {[agentTitle, at ? relativeTime(at) : '', asks ? 'needs you' : 'unread'].filter(Boolean).join(' · ')}
              </Text>
            </View>
            <Pressable accessibilityLabel={`Open ${title}`} accessibilityRole="button" hitSlop={8} onPress={onOpenChat} style={styles.open}>
              <Feather color={t.muted} name="maximize-2" size={18} />
            </Pressable>
          </View>

          <View style={styles.messages}>
            {messages.map((message, index) =>
              message.role === 'user' ? (
                <Text key={index} numberOfLines={4} style={[styles.me, { backgroundColor: t.inverse, color: t.onInverse }]}>
                  {previewLine(message.text)}
                </Text>
              ) : (
                <Text key={index} numberOfLines={8} style={[type.body, { color: t.ink }]}>
                  {message.text}
                </Text>
              )
            )}
          </View>

          {request ? (
            <RequestCard onAnswer={answer => onAnswer(request, answer)} request={request} />
          ) : asks ? (
            <Pressable accessibilityRole="button" onPress={onOpenChat} style={[styles.asks, { borderColor: t.needsYou }]}>
              <Text style={[type.small, { color: t.ink }]}>{agentTitle} waits for you. Open the chat to answer.</Text>
            </Pressable>
          ) : null}

          <View style={[styles.reply, { backgroundColor: fade(t.ink, 0.06) }]}>
            <TextInput
              accessibilityLabel={`Reply to ${agentTitle}`}
              editable={!sending && !under}
              onChangeText={setReply}
              onSubmitEditing={() => void send()}
              placeholder={`Reply to ${agentTitle}`}
              placeholderTextColor={t.muted}
              returnKeyType="send"
              style={[styles.replyField, { color: t.ink }]}
              value={reply}
            />
            {reply.trim() ? (
              <Pressable accessibilityLabel="Send the reply" accessibilityRole="button" disabled={sending} hitSlop={8} onPress={() => void send()} style={[styles.send, { backgroundColor: t.accentFill }]}>
                <Feather color={t.onAccent} name="arrow-up" size={18} />
              </Pressable>
            ) : null}
          </View>

          <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.cover, { backgroundColor: t.readFill }, readCover]}>
            <Feather color="#ffffff" name="check" size={56} />
            <Text style={styles.coverText}>Read</Text>
          </Animated.View>
          <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.cover, { backgroundColor: t.soft }, keepCover]}>
            <Feather color={t.ink} name="bookmark" size={48} />
            <Text style={[styles.coverText, { color: t.ink }]}>Keep unread</Text>
          </Animated.View>
        </Animated.View>
      </GestureDetector>
    )
  })
)

const styles = StyleSheet.create({
  fill: { flex: 1 },
  card: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, padding: space.lg, gap: space.md, overflow: 'hidden' },
  under: { position: 'absolute', left: 0, right: 0, top: 0, transform: [{ scale: 0.95 }, { translateY: 14 }], opacity: 0.6 },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  title: { fontSize: 17, fontWeight: '600' },
  open: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  messages: { gap: space.sm },
  me: { alignSelf: 'flex-end', maxWidth: '85%', paddingHorizontal: 12, paddingVertical: 9, borderRadius: 18, borderBottomRightRadius: 4, overflow: 'hidden', fontSize: 15, lineHeight: 21 },
  asks: { padding: space.md, borderRadius: radius.md, borderWidth: 1 },
  reply: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 44, borderRadius: 22, paddingLeft: space.lg, paddingRight: 4 },
  replyField: { flex: 1, fontSize: 16, minHeight: 44 },
  send: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  cover: { alignItems: 'center', justifyContent: 'center', gap: space.sm, borderRadius: radius.lg },
  coverText: { color: '#ffffff', fontSize: 20, fontWeight: '700' }
})
