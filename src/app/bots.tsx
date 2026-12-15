import { Feather } from '@expo/vector-icons'
import { useStore } from '@nanostores/react'
import { router, useFocusEffect } from 'expo-router'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ActivityIndicator, Alert, Image, Pressable, RefreshControl, SectionList, StyleSheet, Text, TextInput, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'

import { AvatarSheet } from '@/components/avatar-sheet'
import { BotFace } from '@/components/bot-face'
import { BotAvatar as Avatar, BotSheet, SectionSheet, SheetFrame } from '@/components/bot-sheet'
import { ChoiceRow, ChoiceSheet } from '@/components/choice'
import { NewRoomSheet } from '@/components/room-sheets'
import { WorkingMark } from '@/components/working-mark'
import { Button, Field, IconButton, Notice } from '@/components/ui'
import { messageWords } from '@/core/attachments'
import { defaultLook, type Look } from '@/core/avatars'
import { type Bot, botGroups, botMark, type BotMark, botNameProblem, botSlug, type BotSection, filterBots, knownSections, type Room } from '@/core/bots'
import type { FaceMood } from '@/core/face'
import { previewLine, relativeTime } from '@/core/format'
import { $botRead, $bots, $defaultBot, $filing, $rooms, createBot, pickBotPicture, setBotLook, setBotPicture, loadBots, makeSection, removeSection, renameSection, setRoomSection } from '@/store/bots'
import { openBotChat } from '@/store/chat'
import { $linkState } from '@/store/link'
import { $roomsWritable, checkRoomsWritable } from '@/store/rooms'
import { $liveSessions, refreshLiveSessions } from '@/store/sessions'
import { radius, space, TOUCH, type } from '@/theme/tokens'
import { usePull } from '@/theme/use-pull'
import { useTheme } from '@/theme/use-theme'

const say = (error: unknown) => Alert.alert('That did not work', error instanceof Error ? error.message : String(error))

/**
 * The bots of this Hermes: each one an agent with its own role. A tap opens
 * the one long conversation with that bot. A long press opens what it is.
 * The Chats home groups the chats by bot; this screen, behind More, keeps
 * what the home does not: sections, pinned bots, group chats and a new bot.
 */
export default function Bots() {
  const t = useTheme()
  const bots = useStore($bots)
  const linkState = useStore($linkState)
  const [query, setQuery] = useState('')
  const [failure, setFailure] = useState<string | null>(null)
  const [opening, setOpening] = useState<string | null>(null)
  const [detail, setDetail] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const rooms = useStore($rooms)
  const roomsWritable = useStore($roomsWritable)
  const [grouping, setGrouping] = useState(false)
  const filing = useStore($filing)
  const defaultBot = useStore($defaultBot)
  const searching = Boolean(query.trim())
  // The headings of the desktop app's Bots list: pinned, the user's sections, unassigned, put away.
  // A search shows the bots it finds only: no group chat, and no section with nothing found in it.
  const groups = useMemo(
    () =>
      botGroups(filterBots(bots ?? [], query), searching ? [] : rooms, filing)
        .filter(group => group.rows.length || !searching)
        .map(group => ({ ...group, data: group.rows })),
    [bots, query, searching, rooms, filing]
  )
  const sections = useMemo(() => knownSections(bots ?? [], filing.sections), [bots, filing])
  // The pinned bots show as cards over the list. A search lists what it finds, the pinned bots too.
  const pinned = searching ? undefined : groups.find(group => group.key === 'pinned')
  const listed = pinned ? groups.filter(group => group !== pinned) : groups
  // The section sheet: a new section, or one to rename or remove.
  const [editing, setEditing] = useState<BotSection | 'new' | null>(null)
  const [movingRoom, setMovingRoom] = useState<Room | null>(null)
  const open = bots?.find(bot => bot.name === detail)

  const pull = usePull(loadBots)
  const load = () => loadBots().then(() => setFailure(null), error => setFailure(error instanceof Error ? error.message : String(error)))

  useEffect(() => {
    if (linkState === 'open') {
      void checkRoomsWritable()
    }
  }, [linkState])

  // The marks of each row, as on the chat list: the bot works, its chat waits for the user, or it has unread words.
  const live = useStore($liveSessions)
  const read = useStore($botRead)

  // Each time the list shows: the user can come back from a chat in which a bot still works.
  useFocusEffect(
    useCallback(() => {
      if (linkState === 'open') {
        void load()
        void refreshLiveSessions()
      }
    }, [linkState])
  )

  // A bot started or stopped: its last words and their time arrive when it stops.
  const lastLive = useRef(live)

  useEffect(() => {
    if (lastLive.current !== live && linkState === 'open') {
      void load()
    }

    lastLive.current = live
  }, [live, linkState])

  const talk = async (bot: Bot) => {
    setOpening(bot.name)

    try {
      await openBotChat(bot)
    } catch (error) {
      say(error)
    } finally {
      setOpening(null)
    }
  }

  return (
    <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={[styles.fill, { backgroundColor: t.bg }]}>
      <View style={styles.top}>
        <IconButton icon="chevron-left" label="Back" onPress={() => router.back()} />
        <View style={styles.fill}>
          <Text style={[type.small, { color: t.muted }]}>{bots ? `${bots.length} ${bots.length === 1 ? 'bot' : 'bots'}` : ' '}</Text>
          <Text style={[type.title, { color: t.ink }]}>Bots</Text>
        </View>
        {roomsWritable ? <IconButton icon="users" label="New group chat" onPress={() => setGrouping(true)} /> : null}
        <IconButton disabled={!bots} filled icon="plus" label="Add a bot" onPress={() => setAdding(true)} />
      </View>

      {!bots ? (
        failure ? (
          <Notice action={<Button label="Try again" onPress={() => void load()} />} detail={failure} icon="alert-triangle" title="Could not read the bots" />
        ) : (
          <View style={styles.center}>
            <ActivityIndicator color={t.muted} />
          </View>
        )
      ) : (
        <SectionList
          automaticallyAdjustKeyboardInsets
          contentContainerStyle={styles.content}
          initialNumToRender={14}
          keyboardShouldPersistTaps="handled"
          keyExtractor={row => (row.kind === 'bot' ? `bot:${row.bot.name}` : `room:${row.room.id}`)}
          ListFooterComponent={searching ? null : <Button icon="folder-plus" label="Add a section" onPress={() => setEditing('new')} style={styles.addSection} />}
          ListHeaderComponent={
            <>
              {bots.length > 6 ? (
                <TextInput
                  accessibilityLabel="Find a bot"
                  autoCapitalize="none"
                  autoCorrect={false}
                  clearButtonMode="while-editing"
                  onChangeText={setQuery}
                  placeholder="Find a bot: a name or a role"
                  placeholderTextColor={t.muted}
                  style={[type.body, styles.search, { color: t.ink, backgroundColor: t.soft }]}
                  value={query}
                />
              ) : null}
              {pinned ? (
                // The pinned bots are cards, two to a row: the ones the user opens most, with their state on top.
                <>
                  <Text style={[type.small, styles.heading, { color: t.muted }]}>{pinned.title}</Text>
                  <View style={styles.grid}>
                    {pinned.data.map(row =>
                      row.kind === 'bot' ? (
                        <BotCard
                          bot={row.bot}
                          busy={opening === row.bot.name}
                          isDefault={row.bot.name === defaultBot}
                          key={row.bot.name}
                          mark={botMark(row.bot, live, read)}
                          onHold={() => setDetail(row.bot.name)}
                          onOpen={() => void talk(row.bot)}
                        />
                      ) : null
                    )}
                  </View>
                </>
              ) : null}
            </>
          }
          refreshControl={<RefreshControl onRefresh={pull.onRefresh} refreshing={pull.refreshing} tintColor={t.muted} />}
          renderSectionFooter={({ section }) =>
            section.section && !section.data.length ? (
              <Text style={[type.small, styles.empty, { color: t.muted, borderColor: t.line }]}>Nothing here yet. Hold a bot or a group chat, then choose this section.</Text>
            ) : null
          }
          renderSectionHeader={({ section }) => {
            const own = section.section

            if (!section.title) {
              return null
            }

            return own ? (
              <Pressable
                accessibilityHint="Opens the name of this section, and the way to remove it"
                accessibilityLabel={`Section: ${section.title}`}
                accessibilityRole="button"
                hitSlop={space.sm}
                onPress={() => setEditing(own)}
                style={styles.headingRow}
              >
                <Text numberOfLines={1} style={[type.small, styles.headingText, { color: t.muted }]}>
                  {section.title}
                </Text>
                <Feather color={t.muted} name="more-horizontal" size={18} />
              </Pressable>
            ) : (
              <Text style={[type.small, styles.heading, { color: t.muted }]}>{section.title}</Text>
            )
          }}
          sections={listed}
          stickySectionHeadersEnabled={false}
          renderItem={({ item: row, index, section }) => {
            const first = index === 0
            const last = index === section.data.length - 1
            // The rows of a section sit on one card, as on the chat list.
            const card = [styles.card, { backgroundColor: t.paper, borderColor: t.line }, first && styles.cardFirst, last && styles.cardLast]
            const rowStyle = ({ pressed }: { pressed: boolean }) => [styles.row, { backgroundColor: pressed ? t.soft : t.paper, borderBottomColor: t.line }, last && styles.rowLast]

            if (row.kind === 'room') {
              const { room } = row
              const message = room.messages[room.messages.length - 1]

              return (
                <View style={card}>
                  <Pressable
                    accessibilityHint="Opens the group chat. Hold to move it to a section."
                    accessibilityLabel={`Group chat: ${room.name}`}
                    accessibilityRole="button"
                    onLongPress={() => setMovingRoom(room)}
                    onPress={() => router.push({ pathname: '/room', params: { id: room.id } })}
                    style={rowStyle}
                  >
                    <View style={[styles.roomIcon, { backgroundColor: t.accentBg }]}>
                      <Feather color={t.accent} name="users" size={18} />
                    </View>
                    <View style={styles.fill}>
                      <View style={styles.nameRow}>
                        <Text numberOfLines={1} style={[type.label, styles.shrink, { color: t.ink }]}>
                          {room.name}
                        </Text>
                        <View style={styles.fill} />
                        {message ? <Text style={[type.small, { color: t.muted }]}>{relativeTime(message.at / 1000)}</Text> : null}
                      </View>
                      <Text numberOfLines={1} style={[type.small, { color: t.muted }]}>
                        {message ? previewLine(messageWords(message.text)) : `${room.members.length} bots`}
                      </Text>
                    </View>
                  </Pressable>
                </View>
              )
            }

            const item = row.bot
            const mark = botMark(item, live, read)
            const state = mark.live === 'working' ? 'Working' : mark.live ? 'Needs you' : mark.unread ? 'Unread' : ''
            const mood: FaceMood = mark.live ? 'think' : item.working ? 'work' : 'idle'

            return (
              <View style={card}>
                <Pressable
                  accessibilityHint="Opens the conversation with this bot. Hold for its details and its section."
                  accessibilityLabel={state ? `${item.title}, ${state}` : item.title}
                  accessibilityRole="button"
                  onLongPress={() => setDetail(item.name)}
                  onPress={() => void talk(item)}
                  style={rowStyle}
                >
                  <View>
                    <Avatar bot={item} mood={mood} size={40} t={t} />
                    {/* On the picture, so the rows keep one left edge. The ring is the colour of the row. */}
                    {mark.unread ? <View style={[styles.unread, { backgroundColor: t.accent, borderColor: t.paper }]} /> : null}
                  </View>
                  <View style={styles.fill}>
                    <View style={styles.nameRow}>
                      <Text numberOfLines={1} style={[type.label, styles.shrink, { color: t.ink }]}>
                        {item.title}
                      </Text>
                      {item.name === defaultBot ? <Text style={[type.small, styles.badge, { color: t.muted, backgroundColor: t.soft }]}>Default</Text> : null}
                      <View style={styles.fill} />
                      <BotState lastActive={item.lastActive} mark={mark} />
                    </View>
                    <Text numberOfLines={1} style={[type.small, { color: mark.unread ? t.ink : t.muted }]}>
                      {item.preview || item.description || 'No role written yet.'}
                    </Text>
                  </View>
                  {opening === item.name ? <ActivityIndicator color={t.muted} /> : null}
                </Pressable>
              </View>
            )
          }}
          windowSize={7}
        />
      )}

      {open ? <BotSheet bot={open} onClose={() => setDetail(null)} onTalk={() => void talk(open)} /> : null}
      {grouping ? (
        <NewRoomSheet
          onClose={() => setGrouping(false)}
          onMade={id => {
            setGrouping(false)
            router.push({ pathname: '/room', params: { id } })
          }}
        />
      ) : null}
      {adding && bots ? <NewBotSheet bots={bots} onClose={() => setAdding(false)} /> : null}
      {editing ? <SectionEditSheet onClose={() => setEditing(null)} section={editing === 'new' ? null : editing} taken={sections} /> : null}
      {movingRoom ? (
        <SectionSheet
          current={sections.find(section => section.id === filing.rooms[movingRoom.id])?.id ?? null}
          onClose={() => setMovingRoom(null)}
          onPick={section => {
            setMovingRoom(null)
            setRoomSection(movingRoom.id, section).catch(say)
          }}
          sections={sections}
        />
      ) : null}
    </SafeAreaView>
  )
}

/** Where a bot is now, at the end of its row or on its card: working, waiting for the user, or when it last spoke. */
function BotState({ mark, lastActive }: { mark: BotMark; lastActive: number }) {
  const t = useTheme()

  if (mark.live === 'working') {
    // The bot works now: the mark of the chat screen stands where the time was.
    return <WorkingMark />
  }

  if (mark.live) {
    return (
      <View style={[styles.chip, { backgroundColor: t.inverse }]}>
        <Text style={[type.small, { color: t.onInverse, fontWeight: '700' }]}>Needs you</Text>
      </View>
    )
  }

  return lastActive ? <Text style={[type.small, { color: t.muted }]}>{relativeTime(lastActive)}</Text> : null
}

/** A pinned bot: its picture and its state on top, its name and its role under them. */
function BotCard({ bot, mark, isDefault, busy, onOpen, onHold }: { bot: Bot; mark: BotMark; isDefault: boolean; busy: boolean; onOpen: () => void; onHold: () => void }) {
  const t = useTheme()
  const state = mark.live === 'working' ? 'Working' : mark.live ? 'Needs you' : mark.unread ? 'Unread' : ''

  return (
    <Pressable
      accessibilityHint="Opens the conversation with this bot. Hold for its details and its section."
      accessibilityLabel={state ? `${bot.title}, ${state}` : bot.title}
      accessibilityRole="button"
      onLongPress={onHold}
      onPress={onOpen}
      style={({ pressed }) => [styles.botCard, { backgroundColor: pressed ? t.soft : t.paper, borderColor: t.line }]}
    >
      <View style={styles.cardTop}>
        <View>
          <Avatar bot={bot} mood={mark.live ? 'think' : bot.working ? 'work' : 'idle'} size={44} t={t} />
          {mark.unread ? <View style={[styles.unread, { backgroundColor: t.accent, borderColor: t.paper }]} /> : null}
        </View>
        {busy ? <ActivityIndicator color={t.muted} /> : <BotState lastActive={bot.lastActive} mark={mark} />}
      </View>
      <View style={styles.nameRow}>
        <Text numberOfLines={1} style={[type.label, styles.shrink, { color: t.ink }]}>
          {bot.title}
        </Text>
        {isDefault ? <Text style={[type.small, styles.badge, { color: t.muted, backgroundColor: t.soft }]}>Default</Text> : null}
      </View>
      <Text numberOfLines={2} style={[type.small, { color: mark.unread ? t.ink : t.muted }]}>
        {bot.description || bot.preview || 'No role written yet.'}
      </Text>
    </Pressable>
  )
}

/** A new section with nothing in it, or the name of a section and the way to remove it. */
function SectionEditSheet({ section, taken, onClose }: { section: BotSection | null; taken: readonly BotSection[]; onClose: () => void }) {
  const t = useTheme()
  const [name, setName] = useState(section?.name ?? '')
  const [busy, setBusy] = useState<string | null>(null)
  const typed = name.trim()
  const problem = typed && taken.some(known => known.id !== section?.id && known.name.toLowerCase() === typed.toLowerCase()) ? `A section named “${typed}” exists already.` : null

  const run = (what: string, work: () => Promise<void>) => {
    setBusy(what)
    work()
      .then(onClose, say)
      .finally(() => setBusy(null))
  }

  return (
    <SheetFrame onClose={onClose} title={section ? 'Section' : 'Add a section'}>
      {section ? null : <Text style={[type.small, { color: t.muted }]}>A section is a heading of the Bots list. File bots and group chats under it.</Text>}
      <Field autoCapitalize="sentences" autoFocus={!section} error={problem} label="Name" onChangeText={setName} placeholder="Clients" value={name} />
      {section ? (
        <>
          <Button busy={busy === 'name'} disabled={!typed || typed === section.name || Boolean(problem)} label="Save the name" onPress={() => run('name', () => renameSection(section, typed))} />
          <Text style={[type.small, { color: t.muted }]}>When you remove the section, its bots and its group chats stay. They go under “Unassigned”.</Text>
          <Button busy={busy === 'remove'} icon="trash-2" label="Remove this section" onPress={() => run('remove', () => removeSection(section))} tone="danger" />
        </>
      ) : (
        <Button busy={busy === 'add'} disabled={!typed || Boolean(problem)} icon="plus" label="Add the section" onPress={() => run('add', () => makeSection(typed))} tone="primary" />
      )}
    </SheetFrame>
  )
}

function NewBotSheet({ bots, onClose }: { bots: readonly Bot[]; onClose: () => void }) {
  const t = useTheme()
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [like, setLike] = useState<string | null>(null)
  const [choosing, setChoosing] = useState(false)
  const [busy, setBusy] = useState(false)
  const problem = name ? botNameProblem(name, bots.map(bot => bot.name)) : null
  // The avatar of the new bot: a look the user chose, or a photo. With neither, the look that comes from its name.
  const [look, setLook] = useState<Look | null>(null)
  const [photo, setPhoto] = useState<string | null>(null)
  const [avatar, setAvatar] = useState(false)
  const shown = look ?? defaultLook(botSlug(name))

  const add = () => {
    setBusy(true)
    createBot(name, description, like)
      // The bot is there. Its avatar is a second step: a fault in it must not say that the bot was not made.
      .then(made => (photo ? setBotPicture(made, photo) : look ? setBotLook(made, look) : undefined)?.catch(say))
      .then(onClose, say)
      .finally(() => setBusy(false))
  }

  return (
    <SheetFrame onClose={onClose} title="Add a bot">
      <Text style={[type.small, { color: t.muted }]}>A bot is an agent of its own on your Hermes host, with its own role, memory and skills.</Text>
      <Pressable accessibilityHint="Opens the choice of an avatar or a photo" accessibilityLabel="Avatar" accessibilityRole="button" onPress={() => setAvatar(true)} style={[styles.avatarRow, { backgroundColor: t.paper, borderColor: t.line }]}>
        {photo ? <Image accessibilityIgnoresInvertColors source={{ uri: photo }} style={styles.avatarPhoto} /> : <BotFace look={shown} size={48} />}
        <View style={styles.fill}>
          <Text style={[type.small, { color: t.muted }]}>Avatar</Text>
          <Text style={[type.label, { color: t.ink }]}>{photo ? 'A photo' : look ? 'The one you chose' : 'From its name'}</Text>
        </View>
        <Feather color={t.muted} name="chevron-right" size={18} />
      </Pressable>
      <Field autoCapitalize="words" error={problem} label="Name" onChangeText={setName} placeholder="Researcher" value={name} />
      <Field label="Role" multiline onChangeText={setDescription} placeholder="What this bot is for, in a sentence" style={styles.role} value={description} />

      <ChoiceRow icon="copy" label="Start as a copy of" onPress={() => setChoosing(true)} value={bots.find(bot => bot.name === like)?.title ?? 'Nothing: a new bot'} />
      {choosing ? (
        <ChoiceSheet
          choices={[{ id: '', label: 'Nothing: a new bot' }, ...bots.map(bot => ({ id: bot.name, label: bot.title, detail: bot.description, lead: <Avatar bot={bot} size={32} t={t} /> }))]}
          current={like ?? ''}
          onClose={() => setChoosing(false)}
          onPick={picked => (setLike(picked || null), setChoosing(false))}
          title="Start as a copy of"
        />
      ) : null}

      {avatar ? (
        <AvatarSheet
          busy={false}
          onClose={() => setAvatar(false)}
          onPhoto={() =>
            void pickBotPicture().then(data => {
              if (data) {
                setPhoto(data)
                setAvatar(false)
              }
            }, say)
          }
          onUse={chosen => {
            setLook(chosen)
            setPhoto(null)
            setAvatar(false)
          }}
          photo={photo}
          start={shown}
        />
      ) : null}

      <Button busy={busy} disabled={!name.trim() || Boolean(problem)} icon="plus" label="Add the bot" onPress={add} tone="primary" />
    </SheetFrame>
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  roomIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  heading: { fontWeight: '600', marginTop: space.lg, marginBottom: space.sm },
  headingRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.lg, marginBottom: space.sm },
  headingText: { fontWeight: '600', flex: 1 },
  empty: { padding: space.md, borderRadius: radius.md, borderWidth: StyleSheet.hairlineWidth, borderStyle: 'dashed', textAlign: 'center' },
  addSection: { marginTop: space.md },
  shrink: { flexShrink: 1 },
  avatarRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: radius.md, borderWidth: StyleSheet.hairlineWidth },
  avatarPhoto: { width: 48, height: 48, borderRadius: 24 },
  unread: { position: 'absolute', top: -3, right: -3, width: 14, height: 14, borderRadius: 7, borderWidth: 2 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  top: { flexDirection: 'row', alignItems: 'flex-end', gap: space.sm, paddingHorizontal: space.lg, paddingTop: space.lg, paddingBottom: space.xs },
  content: { padding: space.lg, paddingTop: space.sm, paddingBottom: space.xl, maxWidth: 760, width: '100%', alignSelf: 'center' },
  search: { minHeight: TOUCH, paddingHorizontal: space.md, borderRadius: radius.md, marginBottom: space.sm },
  chip: { paddingHorizontal: space.sm, paddingVertical: 3, borderRadius: radius.pill },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderBottomWidth: StyleSheet.hairlineWidth },
  rowLast: { borderBottomWidth: 0 },
  card: { borderLeftWidth: StyleSheet.hairlineWidth, borderRightWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  cardFirst: { borderTopWidth: StyleSheet.hairlineWidth, borderTopLeftRadius: radius.md + 2, borderTopRightRadius: radius.md + 2 },
  cardLast: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomLeftRadius: radius.md + 2, borderBottomRightRadius: radius.md + 2 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm + 2 },
  botCard: { width: '48.5%', flexGrow: 1, maxWidth: '100%', gap: space.sm, padding: space.md + 2, borderRadius: radius.md + 2, borderWidth: StyleSheet.hairlineWidth },
  cardTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: space.sm },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  badge: { paddingHorizontal: space.sm, borderRadius: radius.sm, overflow: 'hidden', fontWeight: '700' },
  initials: { alignItems: 'center', justifyContent: 'center' },
  sheetHead: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, paddingLeft: space.lg, borderBottomWidth: StyleSheet.hairlineWidth },
  sheet: { padding: space.lg, gap: space.md },
  who: { flexDirection: 'row', alignItems: 'center', gap: space.lg },
  talk: { marginTop: space.sm },
  role: { minHeight: 72, textAlignVertical: 'top', paddingTop: space.md },
  soul: { minHeight: 180, maxHeight: 320, textAlignVertical: 'top', paddingTop: space.md },
})
