import { Feather } from '@expo/vector-icons'
import { useStore } from '@nanostores/react'
import { router } from 'expo-router'
import { memo, useCallback, useEffect, useMemo } from 'react'
import { Alert, Pressable, ScrollView, SectionList, type SectionListRenderItem, StyleSheet, Text, TextInput, View } from 'react-native'
import Animated, { useAnimatedKeyboard, useAnimatedStyle } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { AppIcon } from '@/components/app-icon'
import { BotFace } from '@/components/bot-face'
import { BotAvatar } from '@/components/bot-sheet'
import { GlassButton, GlassView } from '@/components/glass'
import { defaultLook } from '@/core/avatars'
import type { Bot } from '@/core/bots'
import { SEARCH_SCOPES, type SearchResult, type SearchScope, type SearchSection } from '@/core/search'
import { rowProfile, snippetParts } from '@/core/sessions'
import { openApp } from '@/store/apps'
import { $bots, $defaultBot } from '@/store/bots'
import { createConversation, openBotChat, sendDraft } from '@/store/chat'
import { openChat } from '@/store/pane'
import { $searchQuery, $searchScope, $searchSections, clearSearch, setSearchQuery, setSearchScope } from '@/store/search'
import { fade, type Palette, space } from '@/theme/tokens'
import { useTheme } from '@/theme/use-theme'

/**
 * Search everything, as Spotlight: one field above the keyboard, scope chips
 * over the results, and groups of results (a top hit, chats, messages,
 * agents, actions, settings and screens). Nothing shows behind the screen.
 */
export default function Search() {
  const t = useTheme()
  const insets = useSafeAreaInsets()
  const sections = useStore($searchSections)
  const keyboard = useAnimatedKeyboard()

  // Words, matches and the timer go when the screen closes.
  useEffect(() => clearSearch, [])

  // The field rides on the keyboard, on the UI thread.
  const lift = useAnimatedStyle(() => ({ paddingBottom: Math.max(keyboard.height.value, insets.bottom) + space.sm }))

  const renderItem = useCallback<SectionListRenderItem<SearchResult, SearchSection>>(({ item, section }) => (section.key === 'top' ? <TopHit result={item} /> : <Row result={item} />), [])

  return (
    <Animated.View style={[styles.fill, { backgroundColor: t.bg, paddingTop: insets.top + space.sm }, lift]}>
      <Scopes />
      <SectionList
        contentContainerStyle={styles.list}
        initialNumToRender={14}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        keyExtractor={keyOf}
        ListEmptyComponent={<Empty />}
        renderItem={renderItem}
        renderSectionHeader={renderHeader}
        sections={sections}
        stickySectionHeadersEnabled={false}
        style={styles.fill}
      />
      <Field />
    </Animated.View>
  )
}

const keyOf = (result: SearchResult) => result.key

const renderHeader = ({ section }: { section: SearchSection }) => <Header title={section.title} />

const Header = memo(function Header({ title }: { title: string }) {
  const t = useTheme()

  return <Text style={[styles.header, { color: t.muted }]}>{title.toUpperCase()}</Text>
})

const Empty = memo(function Empty() {
  const t = useTheme()
  const query = useStore($searchQuery)

  return <Text style={[styles.empty, { color: t.muted }]}>{query.trim() ? 'Nothing found' : 'Search chats, messages, agents and settings'}</Text>
})

const Scopes = memo(function Scopes() {
  const t = useTheme()
  const scope = useStore($searchScope)

  return (
    <ScrollView contentContainerStyle={styles.scopes} horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} style={styles.scopesBar}>
      {SEARCH_SCOPES.map(item => {
        const on = item.id === scope

        return (
          <Pressable
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            key={item.id}
            onPress={() => setSearchScope(item.id as SearchScope)}
            style={[styles.chip, { backgroundColor: on ? t.accentFill : fade(t.ink, 0.08) }]}
          >
            <Text style={[styles.chipText, { color: on ? t.onAccent : t.ink }]}>{item.label}</Text>
          </Pressable>
        )
      })}
    </ScrollView>
  )
})

/** The field and the close button. Only this part and the list read the words. */
const Field = memo(function Field() {
  const t = useTheme()
  const query = useStore($searchQuery)

  return (
    <View style={styles.fieldRow}>
      <GlassView style={styles.field}>
        <Feather color={t.muted} name="search" size={18} />
        <TextInput
          accessibilityLabel="Search"
          autoCapitalize="none"
          autoCorrect={false}
          autoFocus
          clearButtonMode="while-editing"
          onChangeText={setSearchQuery}
          onSubmitEditing={openTopHit}
          placeholder="Search"
          placeholderTextColor={t.muted}
          returnKeyType="search"
          selectionColor={t.unread}
          style={[styles.input, { color: t.ink }]}
          value={query}
        />
      </GlassView>
      <GlassButton icon="x" label="Close search" onPress={close} size={50} />
    </View>
  )
})

const close = () => router.back()

/** The return key opens the first result. */
function openTopHit() {
  const first = $searchSections.get()[0]?.data[0]

  if (first) {
    choose(first)
  }
}

function botsByName(bots: readonly Bot[] | null): Map<string, Bot> {
  return new Map((bots ?? []).map(bot => [bot.name, bot]))
}

/** Leave the search, then open what was chosen. */
function choose(result: SearchResult) {
  const query = $searchQuery.get().trim()

  router.back()

  switch (result.kind) {
    case 'chat':
      openChat({ id: result.row.id, title: result.title, profile: rowProfile(result.row) })
      break
    case 'message':
      openChat({ id: result.hit.id, title: result.title, profile: rowProfile(result.hit) })
      break
    case 'agent': {
      const bot = botsByName($bots.get()).get(result.agent.name)

      if (bot) {
        void openBotChat(bot).catch(say)
      }

      break
    }
    case 'action':
      if (result.action === 'new-routine') {
        router.navigate({ pathname: '/(tabs)/routines', params: { add: '1' } })
      } else {
        void startChatAbout(query).catch(say)
      }

      break
    case 'screen':
      openApp(result.entry)
      break
  }
}

/** A new chat with the default agent that starts with the words. */
async function startChatAbout(words: string) {
  const profile = $defaultBot.get()
  const conversation = await createConversation(profile === 'default' ? undefined : profile)

  openChat({ id: conversation.storedId, live: true, profile: profile === 'default' ? undefined : profile })
  await sendDraft(conversation.sessionId, words)
}

function say(error: unknown) {
  Alert.alert('That did not work', error instanceof Error ? error.message : String(error))
}

/** The face of the agent of a chat, or of the agent itself. */
const Face = memo(function Face({ profile, size }: { profile: string | null | undefined; size: number }) {
  const t = useTheme()
  const bots = useStore($bots)
  const name = profile || 'default'
  const bot = useMemo(() => bots?.find(item => item.name === name || (item.isDefault && name === 'default')), [bots, name])

  // Still faces: a moving face starts nine animations on the UI thread, and a result list opens many times.
  return bot ? <BotAvatar bot={bot} size={size} still t={t} /> : <BotFace look={defaultLook(name)} size={size} />
})

function iconOf(result: SearchResult, t: Palette, size: number) {
  switch (result.kind) {
    case 'chat':
      return <Face profile={result.row.profile} size={size} />
    case 'message':
      return <Face profile={result.hit.profile} size={size} />
    case 'agent':
      return <Face profile={result.agent.name} size={size} />
    case 'action':
      return <AppIcon colour={t.unread} icon={{ set: 'feather', name: result.action === 'new-chat' ? 'plus' : 'clock' }} size={size} />
    case 'screen':
      return <AppIcon colour={result.entry.colour} icon={result.entry.icon} size={size} />
  }
}

function linesOf(result: SearchResult): { title: string; line: string } {
  switch (result.kind) {
    case 'chat':
      return { title: result.title, line: result.line }
    case 'message':
      return { title: result.title, line: '' }
    case 'agent':
      return { title: result.agent.title, line: result.agent.description }
    case 'action':
      return { title: result.title, line: result.subtitle }
    case 'screen':
      return { title: result.entry.title, line: result.entry.where }
  }
}

/** A message match: the words found are in bold. */
const Snippet = memo(function Snippet({ snippet, t }: { snippet: string; t: Palette }) {
  const parts = useMemo(() => snippetParts(snippet), [snippet])

  return (
    <Text numberOfLines={1} style={[styles.line, { color: t.muted }]}>
      {parts.map((part, index) =>
        part.hit ? (
          <Text key={index} style={[styles.bold, { color: t.ink }]}>
            {part.text}
          </Text>
        ) : (
          part.text
        )
      )}
    </Text>
  )
})

/** A result is made again on each key: a row draws again only when what it shows changed. */
function sameResult(a: { result: SearchResult }, b: { result: SearchResult }): boolean {
  const before = linesOf(a.result)
  const after = linesOf(b.result)

  return a.result.key === b.result.key && before.title === after.title && before.line === after.line && snippetOf(a.result) === snippetOf(b.result)
}

const snippetOf = (result: SearchResult) => (result.kind === 'message' ? result.snippet : '')

const Row = memo(function Row({ result }: { result: SearchResult }) {
  const t = useTheme()
  const { title, line } = linesOf(result)

  return (
    <Pressable accessibilityRole="button" onPress={() => choose(result)} style={({ pressed }) => [styles.row, pressed && { backgroundColor: t.soft }]}>
      {iconOf(result, t, 34)}
      <View style={styles.fill}>
        <Text numberOfLines={1} style={[styles.title, { color: t.ink }]}>
          {title}
        </Text>
        {result.kind === 'message' ? (
          <Snippet snippet={result.snippet} t={t} />
        ) : line ? (
          <Text numberOfLines={1} style={[styles.line, { color: t.muted }]}>
            {line}
          </Text>
        ) : null}
      </View>
    </Pressable>
  )
}, sameResult)

/** The best match, as a card. A chat has Open chat and Reply. */
const TopHit = memo(function TopHit({ result }: { result: SearchResult }) {
  const t = useTheme()
  const { title, line } = linesOf(result)
  const isChat = result.kind === 'chat' || result.kind === 'message'
  const open = () => choose(result)

  return (
    <GlassView style={styles.card}>
      <Pressable accessibilityRole="button" onPress={open} style={styles.cardHead}>
        {iconOf(result, t, 40)}
        <View style={styles.fill}>
          <Text numberOfLines={2} style={[styles.cardTitle, { color: t.ink }]}>
            {title}
          </Text>
          {result.kind === 'message' ? <Snippet snippet={result.snippet} t={t} /> : line ? <Text numberOfLines={1} style={[styles.line, { color: t.muted }]}>{line}</Text> : null}
        </View>
      </Pressable>
      {isChat ? (
        <View style={styles.cardButtons}>
          <Pressable accessibilityRole="button" onPress={open} style={({ pressed }) => [styles.cardButton, { backgroundColor: t.accentFill }, pressed && styles.pressed]}>
            <Text style={[styles.cardButtonText, { color: t.onAccent }]}>Open chat</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={open} style={({ pressed }) => [styles.cardButton, { backgroundColor: fade(t.ink, 0.1) }, pressed && styles.pressed]}>
            <Text style={[styles.cardButtonText, { color: t.ink }]}>Reply</Text>
          </Pressable>
        </View>
      ) : null}
    </GlassView>
  )
})

const styles = StyleSheet.create({
  fill: { flex: 1 },
  scopesBar: { flexGrow: 0 },
  scopes: { gap: space.sm, paddingHorizontal: space.lg, paddingVertical: 6 },
  chip: { height: 32, paddingHorizontal: 13, borderRadius: 16, justifyContent: 'center' },
  chipText: { fontSize: 14, fontWeight: '600' },
  list: { paddingBottom: space.lg },
  header: { fontSize: 12, fontWeight: '600', paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.xs },
  empty: { textAlign: 'center', fontSize: 15, paddingTop: space.xxl, paddingHorizontal: space.xl },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 52, paddingHorizontal: space.lg, paddingVertical: space.xs },
  title: { fontSize: 16 },
  line: { fontSize: 13, paddingTop: 1 },
  bold: { fontWeight: '700' },
  card: { marginHorizontal: space.md, padding: 14, borderRadius: 20 },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  cardTitle: { fontSize: 17, fontWeight: '600' },
  cardButtons: { flexDirection: 'row', gap: space.sm, paddingTop: space.md },
  cardButton: { flex: 1, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  cardButtonText: { fontSize: 14, fontWeight: '600' },
  pressed: { opacity: 0.7 },
  fieldRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.md, paddingTop: space.sm },
  field: { flex: 1, height: 50, borderRadius: 25, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: space.lg },
  input: { flex: 1, fontSize: 16, height: 50 }
})
