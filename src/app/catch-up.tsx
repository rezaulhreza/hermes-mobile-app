/**
 * Catch up: one card for each chat that needs you or is unread, across all
 * agents. Swipe right or "Mark as read" reads it; swipe left or "Keep
 * unread" leaves it; Undo brings the last card back. The queue is taken once
 * as the screen opens and emptied when it closes.
 */

import { useStore } from '@nanostores/react'
import { router } from 'expo-router'
import { useCallback, useEffect, useRef } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { type CardHandle, CatchUpCard } from '@/components/agents/catch-up-card'
import { useStable } from '@/components/agents/use-stable'
import { GlassButton, GlassPill } from '@/components/glass'
import { KeyboardRoom } from '@/components/keyboard'
import { Button } from '@/components/ui'
import { type CatchUpAction, cardFallback, cardsLeft, caughtUpLine, currentCard } from '@/core/catch-up'
import { chatTitle } from '@/core/home'
import type { AgentAnswer, AgentRequest } from '@/core/requests'
import { rowProfile } from '@/core/sessions'
import { tap } from '@/native/haptics'
import { $bots } from '@/store/bots'
import { $cardMessages, $catchUp, actCatchUp, closeCatchUp, loadCardMessages, openCatchUp, replyToCard, undoCatchUp } from '@/store/catch-up'
import { $requestsByChat } from '@/store/home'
import { openChat } from '@/store/pane'
import { answerRequest } from '@/store/requests'
import { space, type } from '@/theme/tokens'
import { useTheme } from '@/theme/use-theme'

export default function CatchUp() {
  const t = useTheme()
  const insets = useSafeAreaInsets()
  const state = useStore($catchUp)
  const messages = useStore($cardMessages)
  const requests = useStore($requestsByChat)
  const bots = useStore($bots)
  const card = useRef<CardHandle>(null)
  const main = bots?.find(bot => bot.isDefault)?.name ?? 'default'

  useEffect(() => {
    openCatchUp()

    return closeCatchUp
  }, [])

  const item = state ? currentCard(state) : null
  const next = state ? (state.queue[state.index + 1] ?? null) : null

  // The messages of the card on top and of the one under it: the next card is ready when it comes up.
  useEffect(() => {
    if (item) {
      void loadCardMessages(item.row)
    }

    if (next) {
      void loadCardMessages(next.row)
    }
  }, [item, next])

  const agentOf = useCallback(
    (profile: string | undefined) => {
      const key = profile ?? main
      const bot = bots?.find(known => known.name === key)

      return { key, bot, title: bot?.title ?? key.charAt(0).toUpperCase() + key.slice(1) }
    },
    [bots, main]
  )

  const onDone = useStable((action: CatchUpAction) => {
    tap()
    actCatchUp(action)
  })
  const onAnswer = useStable((request: AgentRequest, answer: AgentAnswer) => {
    tap()
    answerRequest(request.id, answer)
  })
  const onReply = useStable(async (text: string) => {
    if (!item) {
      return
    }

    await replyToCard(item.row, text)
    card.current?.fling('read')
  })
  const onOpenChat = useStable(() => {
    if (item) {
      openChat({ id: item.row.id, profile: rowProfile(item.row) })
    }
  })

  const left = state ? cardsLeft(state) : 0
  const canUndo = Boolean(state?.index)

  const cardFor = (shown: NonNullable<typeof item>, under: boolean) => {
    const agent = agentOf(rowProfile(shown.row))

    return (
      <CatchUpCard
        agentKey={agent.key}
        agentTitle={agent.title}
        bot={agent.bot}
        item={shown}
        key={shown.row.id}
        messages={messages[shown.row.id] ?? cardFallback(shown.row)}
        onAnswer={onAnswer}
        onDone={onDone}
        onOpenChat={onOpenChat}
        onReply={onReply}
        ref={under ? undefined : card}
        request={requests.get(shown.row.id)?.[0]}
        title={chatTitle(shown.row, agent.title)}
        under={under}
      />
    )
  }

  return (
    <KeyboardRoom reserve={insets.bottom} style={[styles.fill, { backgroundColor: t.bg }]}>
      <View style={[styles.top, { paddingTop: insets.top }]}>
        <GlassButton icon="chevron-left" label="Back to Agents" onPress={() => router.back()} />
        <View style={styles.fill}>
          {item ? (
            <GlassPill style={styles.left}>
              <Text accessibilityLiveRegion="polite" style={[styles.leftText, { color: t.ink }]}>
                {left} left
              </Text>
            </GlassPill>
          ) : null}
        </View>
        <GlassPill label="Undo" onPress={canUndo ? () => (tap(), undoCatchUp()) : undefined} style={!canUndo && styles.dim}>
          <Text style={[styles.leftText, { color: t.ink }]}>Undo</Text>
        </GlassPill>
      </View>

      {item ? (
        <>
          <ScrollView contentContainerStyle={styles.stack} keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled">
            <View>
              {next ? cardFor(next, true) : null}
              {cardFor(item, false)}
            </View>
          </ScrollView>
          <View style={[styles.actions, { paddingBottom: insets.bottom + space.sm }]}>
            <Pressable
              accessibilityHint="Leaves this chat unread and shows the next card"
              accessibilityRole="button"
              onPress={() => card.current?.fling('kept')}
              style={({ pressed }) => [styles.action, { backgroundColor: t.soft }, pressed && styles.pressed]}
            >
              <Text style={[type.label, { color: t.ink }]}>Keep unread</Text>
            </Pressable>
            <Pressable
              accessibilityHint="Marks this chat read and shows the next card"
              accessibilityRole="button"
              onPress={() => card.current?.fling('read')}
              style={({ pressed }) => [styles.action, { backgroundColor: t.readFill }, pressed && styles.pressed]}
            >
              <Text style={[type.label, styles.readText]}>Mark as read</Text>
            </Pressable>
          </View>
        </>
      ) : state ? (
        <View style={styles.end}>
          <Text accessibilityRole="header" style={[styles.endTitle, { color: t.ink }]}>
            All caught up
          </Text>
          <Text style={[type.body, styles.endLine, { color: t.muted }]}>{caughtUpLine(state, requests.size)}</Text>
          <Button label="Back to Agents" onPress={() => router.back()} tone="primary" />
        </View>
      ) : null}
    </KeyboardRoom>
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  top: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.lg, paddingBottom: space.md },
  left: { alignSelf: 'center' },
  leftText: { fontSize: 15, fontWeight: '600' },
  dim: { opacity: 0.4 },
  stack: { padding: space.lg, paddingBottom: space.xl },
  actions: { flexDirection: 'row', gap: space.md, paddingHorizontal: space.lg, paddingTop: space.sm },
  action: { flex: 1, minHeight: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  readText: { color: '#ffffff' },
  pressed: { opacity: 0.7 },
  end: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.md, padding: space.xl },
  endTitle: { fontSize: 28, fontWeight: '700' },
  endLine: { textAlign: 'center' }
})
