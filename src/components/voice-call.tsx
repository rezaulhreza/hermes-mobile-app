import { Feather, MaterialCommunityIcons } from '@expo/vector-icons'
import { useStore } from '@nanostores/react'
import { type ComponentProps, useEffect, useState } from 'react'
import { Animated, Easing, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Svg, { Circle } from 'react-native-svg'

import { defaultLook } from '@/core/avatars'
import type { Bot } from '@/core/bots'

import { requestSummary } from '@/core/requests'
import type { TranscriptItem } from '@/core/transcript'
import { callTimer, type CallPhase, PHASE_HEADING, PHASE_HINT } from '@/core/voice'
import { $requests } from '@/store/requests'
import { $preferences, setPreference } from '@/store/preferences'
import { $call, $callLevel, $engines, type Call, endCall, interruptCall, restartCall, setCallMuted, setCallSpeaker, showCallFull } from '@/store/voice'
import { lineOf, MONO, type Palette, radius, space, type } from '@/theme/tokens'
import { useTheme } from '@/theme/use-theme'

import { BotFace } from './bot-face'
import { BotAvatar } from './bot-sheet'
import { IconButton } from './ui'
import { EngineChoices } from './voice-engines'

interface Props {
  sessionId: string
  title: string
  /** The rows of the conversation. The answer on screen is the one that streams there. */
  items: readonly TranscriptItem[]
  /** The bot on the call. Its face is the face of the call. None: the main bot's drawn face. */
  bot?: Bot
}

function useSeconds(startedAt: number): number {
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)

    return () => clearInterval(timer)
  }, [])

  return Math.max(0, (now - startedAt) / 1000)
}

/** The colour of a phase: green while the microphone is open, the accent while the agent has the turn. */
function phaseColours(phase: CallPhase, muted: boolean, t: Palette): { strong: string; soft: string } {
  if (muted) {
    return { strong: t.muted, soft: t.soft }
  }

  return phase === 'listening' || phase === 'hearing' ? { strong: t.green, soft: t.greenBg } : { strong: t.accent, soft: t.accentBg }
}

const BAR_SHAPE = [0.45, 0.8, 1, 0.7, 0.9]

/** Five bars that follow the level. With no level (the agent's turn) they hold a low, even shape. */
function Bars({ level, colour, height }: { level: number; colour: string; height: number }) {
  return (
    <View style={[styles.bars, { height }]}>
      {BAR_SHAPE.map((shape, index) => (
        <View key={index} style={{ width: height / 7, borderRadius: height / 14, backgroundColor: colour, height: Math.max(height / 6, height * shape * (0.25 + 0.75 * level)) }} />
      ))}
    </View>
  )
}

/** The bars of the live microphone. Only this draws again when the level changes. */
function LiveBars({ colour, height, floor }: { colour: string; height: number; floor: number }) {
  return <Bars colour={colour} height={height} level={Math.max(useStore($callLevel), floor)} />
}

/** What the agent says now: the answer after the last message of the user, as it streams. */
function answerText(items: readonly TranscriptItem[]): string {
  const from = items.map(item => item.kind).lastIndexOf('user')

  return items
    .slice(from + 1)
    .flatMap(item => (item.kind === 'assistant' ? [item.text.trim()] : []))
    .join('\n\n')
}

/**
 * The call, full screen, as a phone call: who you talk to in the middle, with
 * rings that show who has the turn, the words of both sides under it, and the
 * controls of a call at the bottom: mute, speaker, captions, end.
 */
export function VoiceCallScreen({ sessionId, title, items, bot }: Props) {
  const call = useStore($call)

  if (!call || call.sessionId !== sessionId || !call.full) {
    return null
  }

  return <FullCall bot={bot} call={call} items={items} title={title} />
}

/** Three rings that grow out from the face and fade, one after the other. Native-driven: no JavaScript runs per frame. */
function Rings({ colour, fast }: { colour: string; fast: boolean }) {
  const [progress] = useState(() => new Animated.Value(0))

  useEffect(() => {
    progress.setValue(0)
    const loop = Animated.loop(Animated.timing(progress, { toValue: 1, duration: fast ? 1200 : 2400, easing: Easing.out(Easing.quad), useNativeDriver: true }))

    loop.start()

    return () => loop.stop()
  }, [fast, progress])

  return (
    <>
      {[0, 1 / 3, 2 / 3].map(offset => {
        const at = Animated.modulo(Animated.add(progress, offset), 1)

        return (
          <Animated.View
            key={offset}
            pointerEvents="none"
            style={[
              styles.ring,
              { borderColor: colour, opacity: at.interpolate({ inputRange: [0, 1], outputRange: [0.55, 0] }), transform: [{ scale: at.interpolate({ inputRange: [0, 1], outputRange: [1, 1.5] }) }] }
            ]}
          />
        )
      })}
    </>
  )
}

/** A short arc that runs round the face while the agent works. */
function Arc({ colour }: { colour: string }) {
  const [turn] = useState(() => new Animated.Value(0))

  useEffect(() => {
    const loop = Animated.loop(Animated.timing(turn, { toValue: 1, duration: 1400, easing: Easing.linear, useNativeDriver: true }))

    loop.start()

    return () => loop.stop()
  }, [turn])

  const size = STAGE - 60

  return (
    <Animated.View pointerEvents="none" style={[styles.arc, { transform: [{ rotate: turn.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) }] }]}>
      <Svg height={size} width={size}>
        <Circle cx={size / 2} cy={size / 2} fill="none" r={size / 2 - 2} stroke={colour} strokeDasharray={`${size * 0.5} ${size * 3}`} strokeLinecap="round" strokeWidth={3} />
      </Svg>
    </Animated.View>
  )
}

/** The face of the agent. It grows a little with the voice of the user. Only this reads the level. */
function Face({ bot, open, muted, t }: { bot?: Bot; open: boolean; muted: boolean; t: Palette }) {
  const level = useStore($callLevel)

  return (
    <View style={{ opacity: muted ? 0.45 : 1, transform: [{ scale: 1 + (open ? level * 0.12 : 0) }] }}>
      {bot ? <BotAvatar bot={bot} size={FACE} t={t} /> : <BotFace look={defaultLook('default')} size={FACE} />}
    </View>
  )
}

/** A round control with its name under it. Filled while it is on. */
function CallButton({ icon, name, label, on, onPress, t }: { icon: ComponentProps<typeof Feather>['name']; name: string; label: string; on: boolean; onPress: () => void; t: Palette }) {
  return (
    <Pressable accessibilityLabel={label} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={onPress} style={({ pressed }) => [styles.control, pressed && { opacity: 0.6 }]}>
      <View style={[styles.round, { backgroundColor: on ? t.ink : t.soft }]}>
        <Feather color={on ? t.bg : t.ink} name={icon} size={24} />
      </View>
      <Text style={[type.small, { color: t.muted }]}>{name}</Text>
    </Pressable>
  )
}

function FullCall({ call, title, items, bot }: { call: Call; title: string; items: readonly TranscriptItem[]; bot?: Bot }) {
  const t = useTheme()
  const { speaker, captions } = useStore($preferences)
  const insets = useSafeAreaInsets()
  const seconds = useSeconds(call.startedAt)
  const requests = useStore($requests).filter(request => request.sessionId === call.sessionId)
  const colours = phaseColours(call.phase, call.muted, t)
  // The last exchange stays on screen while the call listens again: the user may want to read what was said.
  const answer = call.heard ? answerText(items) : ''
  // The microphone is open in every phase of a duplex call, so the face always follows the voice of the user.
  const open = !call.muted && call.phase !== 'connecting'
  const thinking = !call.muted && (call.phase === 'thinking' || call.phase === 'transcribing')
  const hide = () => showCallFull(false)
  const [choosing, setChoosing] = useState(false)
  const engineLabel = useStore($engines)?.find(choice => choice.name === call.engine)?.label ?? 'Voice'
  const said = call.partial || call.heard
  const name = bot?.title ?? 'Hermes'

  return (
    <Modal animationType="slide" onRequestClose={hide} presentationStyle="fullScreen" visible>
      <View style={[styles.fill, { backgroundColor: t.bg, paddingTop: insets.top + space.sm, paddingBottom: Math.max(insets.bottom, space.md) }]}>
        <View style={styles.head}>
          <IconButton icon="chevron-down" label="Hide the call and show the chat" onPress={hide} soft />
          <View style={styles.who}>
            <Text numberOfLines={1} style={[type.small, { color: t.muted }]}>
              {title || 'New chat'}
            </Text>
            <View style={styles.clock}>
              <View style={[styles.dot, { backgroundColor: call.muted || call.phase === 'connecting' ? t.muted : t.green }]} />
              <Text style={[styles.timer, { color: t.ink }]}>{callTimer(seconds)}</Text>
            </View>
          </View>
          <Pressable
            accessibilityHint="Choose another speech engine for Live voice"
            accessibilityLabel={`Speech engine: ${engineLabel}`}
            accessibilityRole="button"
            hitSlop={8}
            onPress={() => setChoosing(shown => !shown)}
            style={[styles.engine, { backgroundColor: t.soft }]}
          >
            <Feather color={t.muted} name="radio" size={12} />
            <Text numberOfLines={1} style={[type.small, { color: t.muted, fontSize: 12 }]}>
              {engineLabel}
            </Text>
          </Pressable>
        </View>

        {choosing ? (
          <View style={[styles.engines, { backgroundColor: t.paper, borderColor: t.line }]}>
            <EngineChoices
              onChoose={choice => {
                setChoosing(false)

                if (choice.name !== call.engine) {
                  void restartCall().catch(() => undefined)
                }
              }}
            />
          </View>
        ) : null}

        <View style={styles.stage}>
          <Pressable
            accessibilityHint={PHASE_HINT[call.phase]}
            accessibilityLabel={call.muted ? `${name}. Muted` : `${name}. ${PHASE_HEADING[call.phase]}`}
            accessibilityRole="button"
            onPress={interruptCall}
            style={styles.face}
          >
            {open && !thinking ? <Rings colour={colours.strong} fast={call.phase === 'hearing' || call.phase === 'speaking'} /> : null}
            <View style={[styles.disc, { backgroundColor: colours.soft }]} />
            {thinking ? <Arc colour={t.accent} /> : null}
            <Face bot={bot} muted={call.muted} open={open} t={t} />
          </Pressable>

          <View style={styles.heading}>
            <Text style={[type.title, { color: t.ink, textAlign: 'center' }]}>{call.muted ? 'Muted.' : PHASE_HEADING[call.phase]}</Text>
            <Text style={[styles.hint, { color: t.muted }]}>{call.muted ? `The microphone is off. ${name} hears nothing.` : PHASE_HINT[call.phase]}</Text>
          </View>
        </View>

        {/* The words of both sides. This is the part of a call a person checks: "did it hear me right?" */}
        {captions && (said || answer) ? (
          <ScrollView contentContainerStyle={styles.words} style={[styles.captions, { backgroundColor: t.paper, borderColor: t.line }]}>
            {said ? (
              <Text style={[styles.caption, { color: call.partial ? t.ink : t.muted }]}>
                <Text style={[styles.strong, { color: t.green }]}>You </Text>
                {said}
              </Text>
            ) : null}
            {!call.partial && answer ? (
              <Text style={[styles.caption, { color: t.ink }]}>
                <Text style={[styles.strong, { color: t.accent }]}>{name} </Text>
                {answer}
              </Text>
            ) : null}
          </ScrollView>
        ) : null}

        {call.error ? <Text style={[type.small, styles.error, { color: t.red, backgroundColor: t.redBg }]}>{call.error}</Text> : null}

        {requests.length ? (
          <Pressable
            accessibilityHint="Goes to the chat, where you can answer"
            accessibilityRole="button"
            onPress={hide}
            style={[styles.needs, { backgroundColor: t.paper, borderColor: t.line }]}
          >
            <View style={[styles.shield, { backgroundColor: t.accentFill }]}>
              <Feather color={t.onAccent} name="shield" size={16} />
            </View>
            <View style={styles.fill}>
              <Text style={[type.label, { color: t.accent }]}>{name} needs you</Text>
              <Text numberOfLines={2} style={[type.small, { color: t.ink }]}>
                {requestSummary(requests[0])}
              </Text>
            </View>
            <Text style={[type.label, { color: t.accent }]}>Review</Text>
          </Pressable>
        ) : null}

        <View style={styles.controls}>
          <CallButton
            icon={call.muted ? 'mic-off' : 'mic'}
            label={call.muted ? 'Turn the microphone on' : 'Mute'}
            name={call.muted ? 'Unmute' : 'Mute'}
            on={call.muted}
            onPress={() => setCallMuted(!call.muted)}
            t={t}
          />
          <CallButton
            icon="volume-2"
            label={speaker ? 'Loudspeaker is on. Use the earpiece' : 'Earpiece is on. Use the loudspeaker'}
            name="Speaker"
            on={speaker}
            onPress={() => setCallSpeaker(!speaker)}
            t={t}
          />
          <CallButton icon="align-left" label={captions ? 'Hide captions' : 'Show captions'} name="Captions" on={captions} onPress={() => setPreference('captions', !captions)} t={t} />
        </View>

        <View style={styles.endRow}>
          <Pressable
            accessibilityLabel="End Live voice"
            accessibilityRole="button"
            onPress={endCall}
            style={({ pressed }) => [styles.end, { backgroundColor: t.endFill }, pressed && { opacity: 0.7 }]}
          >
            <MaterialCommunityIcons color="#ffffff" name="phone-hangup" size={30} />
          </Pressable>
        </View>
      </View>
    </Modal>
  )
}

/** The same call as a strip above the message field, for when the user wants the chat on screen. */
export function VoiceStrip({ sessionId }: { sessionId: string }) {
  const t = useTheme()
  const call = useStore($call)

  if (!call || call.sessionId !== sessionId || call.full) {
    return null
  }

  return <Strip call={call} t={t} />
}

function Strip({ call, t }: { call: Call; t: Palette }) {
  const seconds = useSeconds(call.startedAt)
  const colours = phaseColours(call.phase, call.muted, t)

  return (
    <View style={[styles.strip, { backgroundColor: colours.soft }]}>
      <Pressable accessibilityLabel="Show Live voice" accessibilityRole="button" onPress={() => showCallFull(true)} style={styles.stripMain}>
        {!call.muted && call.phase !== 'connecting' ? <LiveBars colour={colours.strong} floor={0.15} height={18} /> : <Bars colour={colours.strong} height={18} level={0.3} />}
        <Text numberOfLines={1} style={[type.small, styles.shrink, { color: t.ink, fontWeight: '700' }]}>
          {call.muted ? 'Muted' : PHASE_HEADING[call.phase].replace(/\.$/, '')}
        </Text>
        <Text style={[styles.timer, { color: t.muted }]}>{callTimer(seconds)}</Text>
      </Pressable>
      <Pressable accessibilityLabel={call.muted ? 'Turn the microphone on' : 'Mute'} accessibilityRole="button" hitSlop={10} onPress={() => setCallMuted(!call.muted)}>
        <Feather color={t.ink} name={call.muted ? 'mic-off' : 'mic'} size={18} />
      </Pressable>
      <Pressable accessibilityLabel="Show Live voice" accessibilityRole="button" hitSlop={10} onPress={() => showCallFull(true)}>
        <Feather color={t.ink} name="maximize-2" size={18} />
      </Pressable>
      <Pressable accessibilityLabel="End Live voice" accessibilityRole="button" hitSlop={10} onPress={endCall}>
        <Feather color={t.red} name="x" size={18} />
      </Pressable>
    </View>
  )
}

const STAGE = 236
const FACE = 120
const RING = 160
const BUTTON = 64

const styles = StyleSheet.create({
  fill: { flex: 1 },
  shrink: { flexShrink: 1 },
  strong: { fontWeight: '700' },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md, paddingHorizontal: space.lg },
  who: { flex: 1, alignItems: 'center', gap: 2, minWidth: 0 },
  clock: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  timer: { fontFamily: MONO, fontSize: 13, fontVariant: ['tabular-nums'] },
  engine: { flexDirection: 'row', alignItems: 'center', gap: space.xs, maxWidth: 120, paddingHorizontal: 10, minHeight: 32, borderRadius: 16 },
  engines: { marginHorizontal: space.lg, marginTop: space.sm, borderRadius: radius.md, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  stage: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.lg, paddingHorizontal: space.xl },
  face: { width: STAGE, height: STAGE, alignItems: 'center', justifyContent: 'center' },
  ring: { position: 'absolute', width: RING, height: RING, borderRadius: RING / 2, borderWidth: 2 },
  disc: { position: 'absolute', width: STAGE - 60, height: STAGE - 60, borderRadius: (STAGE - 60) / 2 },
  arc: { position: 'absolute', width: STAGE - 60, height: STAGE - 60 },
  heading: { alignItems: 'center', gap: 6 },
  hint: { fontSize: 14, lineHeight: lineOf(20), textAlign: 'center', maxWidth: 280 },
  captions: { flexGrow: 0, maxHeight: 150, marginHorizontal: space.lg, marginBottom: space.lg, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth },
  words: { gap: space.sm, paddingHorizontal: space.lg, paddingVertical: 14 },
  caption: { fontSize: 15, lineHeight: lineOf(21) },
  error: { marginHorizontal: space.lg, marginBottom: space.md, padding: space.md, borderRadius: radius.md, textAlign: 'center' },
  needs: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginHorizontal: space.lg, marginBottom: space.lg, padding: space.lg, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth },
  shield: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  controls: { flexDirection: 'row', justifyContent: 'space-around', paddingHorizontal: space.lg },
  control: { alignItems: 'center', gap: 6, minWidth: 80 },
  round: { width: BUTTON, height: BUTTON, borderRadius: BUTTON / 2, alignItems: 'center', justifyContent: 'center' },
  endRow: { alignItems: 'center', marginTop: space.lg },
  end: { width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center' },
  bars: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  strip: { flexDirection: 'row', alignItems: 'center', gap: space.lg, marginHorizontal: space.md, paddingHorizontal: space.md, minHeight: 44, borderRadius: radius.md },
  stripMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm }
})
