/**
 * The voice call. There is one call at a time, for one conversation. Screens
 * read `$call` and draw it; two views of a call (the full screen and the strip
 * in the chat) are the same call.
 *
 * The call is full duplex: the microphone stays open while the agent speaks,
 * and the answer is spoken while it streams. A speech engine
 * (`voice-engine.ts`) is the ears and the mouth. This file owns the turn:
 * each finished utterance goes to the chat as a normal message, and the
 * events of the answer go to the voice. The rules are those of the desktop's
 * `deepgram-live` plugin.
 *
 * Every await is followed by a check that the call is still this call: the
 * user can end it, or start another, at any point.
 */

import { requestRecordingPermissionsAsync } from 'expo-audio'
import * as Haptics from 'expo-haptics'
import { atom, computed } from 'nanostores'

import { HttpError } from '@/core/api'
import type { GatewayEvent } from '@/core/gateway/gateway-events'
import {
  approvalQuestion,
  type DeepgramSettings,
  FRAME_MS,
  frameLevel,
  INPUT_SAMPLE_RATE,
  isStopPhrase,
  MIC_GAIN_WITH_ECHO_CANCELLING,
  pcmBytes,
  spokenVerdict,
  TOOL_LINE_QUIET_MS,
  afterSentence,
  stillWorkingLine,
  stillWorkingWait,
  toolLine,
  type UserTurn
} from '@/core/live-voice'
import { type GptLiveStatus, liveHistory } from '@/core/gpt-live'
import { requestSummary } from '@/core/requests'
import { dictationFaultLine } from '@/core/dictation'
import { CALL_QUIET_LINE, type CallPhase, callQuietTooLong, DICTATION_QUIET_MS, dictationQuietNotice, speakable } from '@/core/voice'
import { duplexAudio } from '@/native/duplex-audio'

import { $conversations, sendDraft, stopTurn } from './chat'
import { currentApi, onGatewayEvent } from './link'
import { $preferences, setPreference } from './preferences'
import { $requests, answerRequest } from './requests'
import { announceSpokenTurn, DeepgramEngine, deepgramStatus } from './voice-deepgram'
import { type EngineEvents, type EngineName, trace, type VoiceEngine } from './voice-engine'
import { GptLiveEngine } from './voice-gpt-live'
import { DICTATION_PREROLL_FRAMES, RelayEngine } from './voice-relay'

export interface Call {
  sessionId: string
  phase: CallPhase
  muted: boolean
  /** Unix milliseconds. The timer counts from here. */
  startedAt: number
  /** What the user said last, as the engine wrote it down. */
  heard: string
  /** The words of the user so far, while they talk. */
  partial: string
  /** The speech engine of this call. */
  engine: EngineName
  error: string | null
  /** The full-screen view is up. False: only the strip in the chat shows. */
  full: boolean
}

export const $call = atom<Call | null>(null)
/** Why the last call ended by itself (a lost connection). Null after the user has read it. */
export const $callEnded = atom<string | null>(null)
/** Why the last dictation ended on its own, for the message field. Null: it did not. */
export const $dictationNotice = atom<string | null>(null)
/**
 * One-shot dictation into the message field: off, the microphone opens, it is
 * open and waits for words, it hears the user, or the text is on its way.
 */
export const $dictation = atom<'off' | 'starting' | 'listening' | 'hearing' | 'transcribing'>('off')
/** The key of the answer that is read aloud now, outside a call. */
export const $reading = atom<string | null>(null)

let stopPlayback: (() => void) | null = null
let generation = 0

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

/**
 * The microphone level of the call, 0 to 1. It has an atom of its own: it
 * changes many times a second, and only the bars and the circle may draw
 * again for it. In `$call` it made the whole chat screen draw 50 times a second.
 */
export const $callLevel = atom(0)

/** True while a call is open in a conversation, and which one. Changes only when a call starts or ends. */
export const $callSession = computed($call, call => call?.sessionId ?? null)
/** The microphone of the call is off. Changes only on a tap. */
export const $callMuted = computed($call, call => call?.muted ?? false)

const LEVEL_EVERY_MS = 80
let levelShownAt = 0
/** The voice of the agent plays now. The level on screen is then the level of that voice. */
let voicePlays = false

function showLevel(level: number): void {
  const now = Date.now()

  if (now - levelShownAt >= LEVEL_EVERY_MS && Math.abs(level - $callLevel.get()) > 0.02) {
    levelShownAt = now
    $callLevel.set(level)
  }
}

function patch(change: Partial<Call>): void {
  const call = $call.get()

  if (call) {
    $call.set({ ...call, ...change })
  }
}

/** The sound of the call is gone and the phone could not get it back. */
const AUDIO_LOST = 'The sound of Live voice stopped. End Live voice and start it again.'

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/** A way to hold a call on this host. `reason` says why it cannot be chosen. */
export interface EngineChoice {
  name: EngineName
  label: string
  detail: string
  reason: string | null
}

/** The engines of the active workspace. Null until `loadEngines` has answered. */
export const $engines = atom<EngineChoice[] | null>(null)

interface Host {
  deepgram: DeepgramSettings | null
  liveStt: boolean
}

let host: Host | null = null

/** The voice the host is set to for the Deepgram engine. Null before the engines were asked for, or with no such engine. */
export function hostVoice(): string | null {
  return host?.deepgram?.voice ?? null
}

/** The expressivity the host is set to, for a Flux voice on the Deepgram engine. */
export function hostExpressivity(): number {
  return Number(host?.deepgram?.expressivity) || 0
}

/** The words the host's listening model is told to hear right. */
export function hostKeyterms(): string[] {
  return host?.deepgram?.keyterms ?? []
}

/**
 * Save voice settings on the host, so the desktop app, Brah and this phone hear and speak the
 * same way, then read them back.
 */
export async function saveVoiceSettings(change: { voice?: string; language?: string; expressivity?: number; keyterms?: string[] }): Promise<void> {
  const api = currentApi()

  if (!api) {
    throw new Error('Not connected to a Hermes workspace.')
  }

  try {
    await api.request({ path: '/api/plugins/deepgram-live/settings', method: 'POST', body: change, timeoutMs: 10_000 })
  } catch (error) {
    throw error instanceof HttpError && error.status === 404 ? new Error('Update the deepgram-live plugin on your Hermes host to change this from your phone.') : error
  }

  await loadEngines()
}

/** The language the host is set to, for the Deepgram engine. */
export function hostLanguage(): string | null {
  return host?.deepgram?.language ?? null
}

/** Ask the host which engines it has. The answer is kept for the link. */
export async function loadEngines(): Promise<EngineChoice[]> {
  const api = currentApi()

  if (!api) {
    throw new Error('Not connected to a Hermes workspace.')
  }

  const [deepgram, config, live] = await Promise.all([
    deepgramStatus(api),
    api.request<{ stt?: { streaming?: boolean } }>({ path: '/api/audio/voice-config', timeoutMs: 8000 }).catch(() => null),
    api.request<GptLiveStatus>({ path: '/api/audio/voice-live/status', timeoutMs: 8000 }).catch(() => null)
  ])

  // A voice-config answer that did not arrive is not an answer: keep the old state so the next
  // dictation asks again, instead of using the slow recording path for the rest of the session.
  if (config) {
    host = { deepgram, liveStt: Boolean(config.stt?.streaming) }
  }

  const choices: EngineChoice[] = [
    {
      name: 'deepgram',
      label: 'Deepgram',
      detail: 'Your speech goes from this phone to Deepgram.',
      reason: deepgram ? null : 'The deepgram-live plugin is not ready on this host.'
    },
    {
      name: 'relay',
      label: 'Hermes voice',
      detail: 'Your speech goes through your Hermes host and its speech settings.',
      reason: null
    },
    {
      name: 'gpt-live',
      label: 'GPT-Live',
      detail: 'An OpenAI voice talks with you and passes tasks to your agent.',
      reason: live?.available ? null : gptLiveReason(live)
    }
  ]

  $engines.set(choices)

  return choices
}

function gptLiveReason(status: GptLiveStatus | null): string {
  if (!status) {
    return 'This Hermes host has no GPT-Live.'
  }

  return /api key/i.test(status.reason ?? '') ? 'Needs an OpenAI API key on your Hermes host.' : status.reason || 'Not ready on this Hermes host.'
}

/** The engine a call starts with: the choice of the user when the host has it, else the first one that works. */
function pickEngine(choices: readonly EngineChoice[]): EngineName {
  const wanted = $preferences.get().engine
  const usable = choices.filter(choice => !choice.reason)

  return usable.find(choice => choice.name === wanted)?.name ?? usable[0]?.name ?? 'relay'
}

/** The text turns of the chat, for a voice model that starts with the conversation so far. */
function spokenTurns(sessionId: string): { role: 'assistant' | 'user'; text: string }[] {
  return ($conversations.get()[sessionId]?.transcript.items ?? []).flatMap(item =>
    item.kind === 'user' || item.kind === 'assistant' ? [{ role: item.kind, text: item.text }] : []
  )
}

/** One turn of the agent, as the call follows it. */
interface AgentTurn {
  done: boolean
  /** The user talked over this answer, or stopped it. The rest of it stays silent. */
  muted: boolean
  /** Text of this turn went to the voice. */
  spoke: boolean
  /** Only text that streams after the start of this turn is spoken: late text of a stopped answer stays silent. */
  started: boolean
  /** The voice stopped for words over it, and those words are not known yet. */
  barged?: boolean
  /** The voice was stopped by mistake in the middle of a sentence: the rest of that sentence stays silent. */
  skipSentence?: boolean
  /** Unix milliseconds of the start, for the lines of a long silence. */
  since: number
  /** How many lines of a long silence this turn has had. */
  stillWorking: number
}

function newTurn(started: boolean): AgentTurn {
  return { done: false, muted: false, spoke: false, started, since: Date.now(), stillWorking: 0 }
}

let engine: VoiceEngine | null = null
let turn: AgentTurn | null = null
/** The approval that waits for a spoken answer. */
let approval: string | null = null
const announced = new Set<string>()
let subscriptions: { remove(): void }[] = []

let injected: Uint8Array[] = []
/** A check feeds speech. The microphone then stays muted through every start of the audio, so the room is never heard. */
let fedOnly = false

export function isFedOnly(): boolean {
  return fedOnly
}

/**
 * For a check with no sound in the room: this speech (mono int16 PCM at
 * 16 kHz) goes to the call in the place of the microphone, at the speed of
 * speech. Mute the call first, so the room is not heard between the frames.
 */
export function injectSpeech(pcm: Uint8Array): void {
  fedOnly = true
  duplexAudio?.setMuted(true)

  const size = (INPUT_SAMPLE_RATE * FRAME_MS * 2) / 1000

  for (let at = 0; at < pcm.length; at += size) {
    const frame = new Uint8Array(size)

    frame.set(pcm.subarray(at, at + size))
    injected.push(frame)
  }
}

/** The next fed frame of a check, if one waits. */
export function takeInjected(): Uint8Array | undefined {
  return injected.shift()
}

function tap(): void {
  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined)
}

function refreshPhase(): void {
  const call = $call.get()

  if (!call || !engine || call.phase === 'connecting') {
    return
  }

  const phase: CallPhase = engine.speaking() ? 'speaking' : turn && !turn.done ? 'thinking' : 'listening'

  if (phase !== call.phase) {
    patch({ phase })
  }
}

function engineEvents(sessionId: string, mine: number): EngineEvents {
  const alive = () => generation === mine && $call.get()?.sessionId === sessionId

  return {
    partial: text => {
      if (alive()) {
        trace(`partial "${text.slice(-30)}"`)
        patch({ partial: text })
      }
    },
    hearing: () => alive() && $call.get()?.phase !== 'hearing' && patch({ phase: 'hearing' }),
    barge: () => {
      if (alive() && turn && !turn.muted) {
        turn.muted = true
        turn.barged = true
      }

      tap()
    },
    transcribing: () => alive() && patch({ phase: 'transcribing' }),
    utterance: (text, userTurn, context) => {
      if (!alive()) {
        return
      }

      trace(`utterance "${text.slice(0, 40)}"`)
      patch({ partial: '' })
      refreshPhase()

      if (!text && turn?.barged) {
        // The words that stopped the voice were the voice itself, or no words. The answer goes on.
        turn.muted = false
        turn.barged = false
        turn.skipSentence = true
      }

      if (text) {
        void onUtterance(sessionId, text, userTurn, alive, context).catch(error => patch({ error: message(error) }))
      }
    },
    stopWord: () => {
      if (alive()) {
        void interruptIfBusy(sessionId).then(endCall)
      }
    },
    changed: () => alive() && refreshPhase(),
    lost: (text, ended) => {
      if (!alive()) {
        return
      }

      if (ended) {
        // The call cannot go on. The reason stays on the screen of the chat.
        endCall()
        $callEnded.set(text)
      } else {
        patch({ error: text })
      }
    }
  }
}

async function onUtterance(sessionId: string, text: string, userTurn: UserTurn, alive: () => boolean, context?: string): Promise<void> {
  if (approval) {
    return answerApproval(approval, text, userTurn)
  }

  if (isStopPhrase(text)) {
    await interruptIfBusy(sessionId)

    return endCall()
  }

  engine?.hush()
  patch({ heard: text, error: null })
  await interruptIfBusy(sessionId)

  const api = currentApi()

  // Tell the agent half that this turn was spoken, so the answer comes back as plain sentences.
  if (api && host?.deepgram) {
    await announceSpokenTurn(api, text)
  }

  if (!alive()) {
    return
  }

  turn = newTurn(false)
  tap()
  refreshPhase()
  await sendDraft(sessionId, text, 'queue', context)
}

/** Stop the running turn and wait until it is gone, so the next message starts a turn of its own. */
async function interruptIfBusy(sessionId: string): Promise<void> {
  const running = () => $conversations.get()[sessionId]?.transcript.running ?? false

  if (!running()) {
    return
  }

  if (turn) {
    turn.muted = true
  }

  await stopTurn(sessionId).catch(() => undefined)

  const deadline = Date.now() + 4000

  while (running() && Date.now() < deadline) {
    await wait(100)
  }
}

function answerApproval(id: string, text: string, userTurn: UserTurn): void {
  const verdict = spokenVerdict(text, userTurn)

  if (verdict === 'unclear') {
    engine?.say('I need a clear answer. Should I let it run?')

    return
  }

  approval = null
  answerRequest(id, { kind: 'approval', choice: verdict })
  engine?.say(verdict === 'deny' ? 'Okay, I blocked it.' : 'Okay, going ahead.')
}

/** The agent stopped for the user. Say so: on a call the user may not look at the screen. */
$requests.listen(requests => {
  const call = $call.get()

  if (!call || !engine) {
    return
  }

  const waiting = requests.filter(request => request.sessionId === call.sessionId)

  if (approval && !waiting.some(request => request.id === approval)) {
    // Answered on the screen, or withdrawn.
    approval = null
  }

  const next = waiting.find(request => !announced.has(request.id))

  if (!next) {
    return
  }

  announced.add(next.id)
  engine.feed('', true)

  if (next.kind === 'approval') {
    approval = next.id
    engine.say(approvalQuestion(next))
  } else {
    engine.say(`Hermes needs you. ${requestSummary(next)}. Please answer on the screen.`)
  }
})

const STILL_WORKING_TICK_MS = 1000
let quietMs = 0
/** The last moment of the call with something going on: speech, work of the agent, or sound. */
let busySince = 0
/** The call says goodbye after a long quiet and ends a moment later. */
let quietEnding = false
/** Time for the goodbye line to play before the call ends. */
const QUIET_GOODBYE_MS = 6000

/** A call left open with nobody speaking ends after two minutes, with one line that says why. */
function watchQuiet(): void {
  const call = $call.get()

  if (!call || !engine || quietEnding) {
    return
  }

  const running = $conversations.get()[call.sessionId]?.transcript.running ?? false
  const busy = call.phase !== 'listening' || running || Boolean(turn && !turn.done) || Boolean(approval) || engine.speaking() || engine.audible()
  const now = Date.now()

  if (busy) {
    busySince = now
  } else if (callQuietTooLong(busySince, now)) {
    const mine = generation

    quietEnding = true
    engine.say(CALL_QUIET_LINE)
    void wait(QUIET_GOODBYE_MS).then(() => {
      quietEnding = false
      const phase = $call.get()?.phase

      // The person spoke during the goodbye: the call goes on.
      if (phase === 'hearing' || phase === 'transcribing' || phase === 'thinking') {
        busySince = Date.now()

        return
      }

      if (generation === mine) {
        endCall()
        $callEnded.set(CALL_QUIET_LINE)
      }
    })
  }
}

/**
 * A long silence while the agent works: the voice says that it still works,
 * so the person does not think the call is dead. A tool that starts has its
 * own line; this is for the model that thinks and the tool that runs long.
 */
function keepCompany(): void {
  const call = $call.get()
  const running = call ? ($conversations.get()[call.sessionId]?.transcript.running ?? false) : false
  // A turn that was sent and did not start yet has no answer on its way for some seconds.
  const works = turn && !turn.done && !turn.muted && (running || Date.now() - turn.since < 15_000)

  if (!call || !engine || !works || approval || call.phase === 'hearing' || call.phase === 'transcribing' || engine.speaking() || engine.audible()) {
    quietMs = 0

    return
  }

  quietMs += STILL_WORKING_TICK_MS

  if (quietMs >= stillWorkingWait(turn!.stillWorking)) {
    engine.say(stillWorkingLine(turn!.stillWorking))
    turn!.stillWorking += 1
    quietMs = 0
  }
}

function speaks(): boolean {
  return Boolean(turn?.started && !turn.muted)
}

function payloadText(event: GatewayEvent): string {
  const text = (event.payload as { text?: unknown } | undefined)?.text

  return typeof text === 'string' ? text : ''
}

/** The events of the answer go to the voice as they come. */
onGatewayEvent(event => {
  const call = $call.get()

  if (!call || !engine || event.session_id !== call.sessionId) {
    return
  }

  switch (event.type) {
    case 'message.start':
      // A typed message during a call is spoken too.
      turn = turn && !turn.done ? { ...turn, started: true } : newTurn(true)
      break

    case 'message.delta':
      if (speaks() && payloadText(event)) {
        if (!turn!.spoke) {
          trace('answer-text')
        }

        const text = turn!.skipSentence ? afterSentence(payloadText(event)) : payloadText(event)

        if (text !== null) {
          turn!.skipSentence = false
          turn!.spoke = true
          engine.feed(text)
        }
      }

      break

    case 'message.interim':
      if (speaks()) {
        turn!.skipSentence = false

        if (!(event.payload as { already_streamed?: boolean } | undefined)?.already_streamed && payloadText(event)) {
          turn!.spoke = true
          engine.feed(payloadText(event))
        }

        // The words before a tool call are a finished thought: say them now.
        engine.feed('', true)
      }

      break

    case 'tool.start':
      if (speaks()) {
        turn!.skipSentence = false
        engine.feed('', true)

        if (Date.now() - engine.lastSayAt() > TOOL_LINE_QUIET_MS && !engine.audible()) {
          engine.say(toolLine((event.payload as { name?: unknown } | undefined)?.name))
        }
      }

      break

    case 'message.complete':
      if (turn?.started) {
        if (!turn.muted) {
          engine.feed(turn.spoke ? '' : payloadText(event), true)
          engine.endReply()
        }

        turn.done = true
      }

      break

    default:
      // A turn that ended with no answer (stopped, or an error) is over too.
      if (turn?.started && !turn.done && !($conversations.get()[call.sessionId]?.transcript.running ?? false)) {
        turn.done = true

        if (!turn.muted) {
          engine.endReply()
        }
      }
  }

  refreshPhase()
})

/**
 * Start a call in this conversation. Throws when the microphone cannot be
 * used. With a `greeting`, the voice says it when the call is open.
 */
export async function startCall(sessionId: string, options: { greeting?: string } = {}): Promise<void> {
  endCall()

  const audio = duplexAudio
  const api = currentApi()

  if (!audio) {
    throw new Error('This build of the app has no Live voice audio. Install the newest build.')
  }

  if (!api) {
    throw new Error('Not connected to a Hermes workspace.')
  }

  const permission = await requestRecordingPermissionsAsync()

  if (!permission.granted) {
    throw new Error('Hermes has no access to the microphone. Turn it on in the Settings app.')
  }

  const mine = ++generation
  const alive = () => generation === mine

  $call.set({ sessionId, phase: 'connecting', muted: false, startedAt: Date.now(), heard: '', partial: '', error: null, full: true, engine: 'relay' })

  try {
    const name = pickEngine(await loadEngines())

    if (!alive()) {
      return
    }

    const events = engineEvents(sessionId, mine)
    const next: VoiceEngine =
      name === 'deepgram' && host?.deepgram
        ? new DeepgramEngine(api, host.deepgram, events)
        : name === 'gpt-live'
          ? new GptLiveEngine(api, () => liveHistory(spokenTurns(sessionId)), events)
          : new RelayEngine(api, host?.liveStt ?? false, events)

    patch({ engine: next.name })
    $callEnded.set(null)

    if (!next.ownsAudio) {
      await audio.start({ inputRate: INPUT_SAMPLE_RATE, frameMs: FRAME_MS, duckGain: MIC_GAIN_WITH_ECHO_CANCELLING, speaker: $preferences.get().speaker })
    }

    if (!alive()) {
      return next.ownsAudio ? undefined : audio.stop()
    }

    if (fedOnly) {
      audio.setMuted(true)
      patch({ muted: true })
    }

    engine = next
    subscriptions = next.ownsAudio ? [] : [
      audio.addListener('onFrame', frame => {
        if (!alive()) {
          return
        }

        // A check feeds a recording in the place of the microphone, one frame for one frame.
        const fed = injected.shift()
        const level = fed ? frameLevel(fed) : frame.level

        if (fed && !injected.length) {
          trace('fed-end')
        }

        next.frame(fed ?? pcmBytes(frame.data), level)

        if (!voicePlays) {
          showLevel(level)
        }
      }),
      audio.addListener('onPlayback', state => {
        if (alive()) {
          trace(`sound ${state.playing}`)
          voicePlays = state.playing
          next.playback(state.playing)
        }
      }),
      // While Hermes speaks the bars show its voice, not the quiet microphone.
      audio.addListener('onOutputLevel', state => alive() && voicePlays && showLevel(state.level)),
      audio.addListener('onInterruption', state => {
        if (alive() && state.reason === 'failed') {
          // The fault of the phone's audio goes to the trace. The person gets what to do.
          trace(`audio lost: ${state.message ?? ''}`)
          patch({ error: AUDIO_LOST })
        }
      })
    ]
    const company = setInterval(() => (keepCompany(), watchQuiet()), STILL_WORKING_TICK_MS)

    quietMs = 0
    busySince = Date.now()
    quietEnding = false
    subscriptions.push({ remove: () => clearInterval(company) })
    await next.start()

    if (!alive()) {
      return
    }

    patch({ phase: 'listening' })
    tap()

    if (options.greeting) {
      next.say(options.greeting)
    }
  } catch (error) {
    if (alive()) {
      endCall()
    }

    throw error
  }
}

/** Go on with the same call on the engine the user just chose. */
export async function restartCall(): Promise<void> {
  const call = $call.get()

  if (call) {
    await startCall(call.sessionId)
  }
}

export function endCall(): void {
  generation += 1
  stopPlayback?.()
  subscriptions.forEach(subscription => subscription.remove())
  subscriptions = []

  if (engine) {
    engine.stop()
    engine = null
    duplexAudio?.stop()
  } else if ($call.get()) {
    duplexAudio?.stop()
  }

  turn = null
  approval = null
  injected = []
  announced.clear()
  $callLevel.set(0)
  voicePlays = false
  $call.set(null)
}

export function setCallMuted(muted: boolean): void {
  duplexAudio?.setMuted(muted)
  engine?.setMuted?.(muted)
  patch({ muted, partial: '' })
}

/** Play the call through the loudspeaker, or through the earpiece as a phone call. The choice stays for the next call. */
export function setCallSpeaker(speaker: boolean): void {
  duplexAudio?.setSpeaker(speaker)
  setPreference('speaker', speaker)
}

export function showCallFull(full: boolean): void {
  patch({ full })
}

/**
 * The tap on the circle. While the user talks: send what was said now. While
 * the agent works: stop the turn. While the voice plays: stop it. The
 * microphone stays open through all of them.
 */
export function interruptCall(): void {
  const call = $call.get()

  if (!call || !engine) {
    return
  }

  if (call.phase === 'hearing') {
    engine.finishTurn()
  } else if (call.phase === 'thinking' || call.phase === 'speaking') {
    if (turn) {
      turn.muted = true
      turn.barged = false
    }

    engine.hush()

    if (turn && !turn.done) {
      void stopTurn(call.sessionId).catch(() => undefined)
    }

    refreshPhase()
  }
}

/**
 * The words of a dictation while the user talks: `said` is final (the parts before the last
 * pause), `partial` is the live guess for the part the user says now and can still change.
 */
export const $dictationHeard = atom({ said: '', partial: '' })
/** The loudness of the dictation microphone, 0 to 1, about twelve times a second. */
export const $dictationLevel = atom(0)

let endDictation: ((words: string) => void) | null = null
/** End the listen that runs and give its words: the user is done talking. Null when no listen runs. */
let finishDictation: (() => void) | null = null

/**
 * Listen and give the words back, for the message field. The user talks for
 * as long as they want: a pause does not end the listen, it ends one part,
 * and the parts add up. The listen ends when the user says so, with a second
 * call or with `finishDictation`. The words show in `$dictationHeard` while
 * the user talks, on a host with live speech-to-text, and after each part on
 * every host.
 */
export async function dictate(): Promise<string> {
  if ($dictation.get() === 'starting') {
    // The tap came before the microphone was open: it calls the listen off.
    $dictation.set('off')

    return ''
  }

  if ($dictation.get() !== 'off' && finishDictation) {
    finishDictation()

    return ''
  }

  if ($dictation.get() !== 'off' || dictating || $call.get()) {
    return ''
  }

  const audio = duplexAudio
  const api = currentApi()

  if (!audio) {
    throw new Error('This build of the app has no Live voice audio. Install the newest build.')
  }

  if (!api) {
    throw new Error('Not connected to a Hermes workspace.')
  }

  $dictation.set('starting')
  $dictationHeard.set({ said: '', partial: '' })
  $dictationNotice.set(null)
  dictating = true
  const mine = ++dictationRun

  const listeners: { remove(): void }[] = []
  let idle: ReturnType<typeof setTimeout> | null = null
  let ears: RelayEngine | null = null
  // A watchdog for a microphone that goes quiet, not only one that never starts: the phone can
  // drop the input after a route or audio session change. Restart the input, keep the words.
  let lastFrameAt = Date.now()
  let silentRestarts = 0
  let restarting = false

  const restartMicrophone = async (): Promise<void> => {
    restarting = true

    try {
      audio.stop()
      await wait(MIC_RESTART_PAUSE_MS)

      if (dictationRun !== mine || $dictation.get() === 'off') {
        return
      }

      const ok = await Promise.race([audio.start(DICTATION_AUDIO).then(() => true).catch(() => false), wait(MIC_OPEN_MS).then(() => false)])

      if (dictationRun !== mine || !dictating || $dictation.get() === 'off') {
        // A dictation that ended while the input was starting leaves no microphone open.
        if (ok && !dictating && $dictation.get() === 'off') {
          audio.stop()
        }

        return
      }

      if (ok && fedOnly) {
        audio.setMuted(true)
      }

      lastFrameAt = Date.now()
    } finally {
      restarting = false
    }
  }

  try {
    const permission = await requestRecordingPermissionsAsync()

    if (!permission.granted) {
      throw new Error('Hermes has no access to the microphone. Turn it on in the Settings app.')
    }

    if ($dictation.get() !== 'starting') {
      return ''
    }

    stopPlayback?.()

    // The frames before the speech engine exists are kept, not lost: the microphone
    // opens first, then the host is asked what speech engines it has.
    const early: { pcm: Uint8Array; level: number }[] = []
    listeners.push(
      audio.addListener('onFrame', frame => {
        lastFrameAt = Date.now()
        silentRestarts = 0
        const fed = injected.shift()
        const pcm = fed ?? pcmBytes(frame.data)
        const level = fed ? frameLevel(fed) : frame.level

        $dictationLevel.set(level)

        const engine = ears as RelayEngine | null

        if (engine) {
          engine.frame(pcm, level)
        } else if (early.length < EARLY_FRAMES_MAX) {
          early.push({ pcm, level })
        }
      })
    )

    // A microphone that does not open must not hold every later dictation off for ever.
    // Dictation needs only the microphone: voice processing (echo cancellation) is for a call
    // and takes a moment to start, so it stays off here and the first word has no wait.
    const opened = await Promise.race([audio.start(DICTATION_AUDIO).then(() => true), wait(MIC_OPEN_MS).then(() => false)])

    if (!opened) {
      audio.stop()

      throw new Error('The microphone did not open. Try again.')
    }

    if (fedOnly) {
      audio.setMuted(true)
    }

    if ($dictation.get() !== 'starting') {
      return ''
    }

    // The microphone is open and its frames are kept: the user can talk now.
    $dictation.set('listening')
    // A stop before the speech engine exists keeps what was said: the engine takes it when it starts.
    let stopAsked = false
    finishDictation = () => {
      stopAsked = true
    }

    // Whether the host writes the words down live. A busy host answers late: the
    // microphone is open already, and the words then come when the user stops.
    if (!host) {
      await Promise.race([loadEngines().catch(() => undefined), wait(HOST_WAIT_MS)])
    }

    if (dictationRun !== mine || $dictation.get() === 'off') {
      return ''
    }

    return await new Promise<string>(resolve => {
      endDictation = resolve

      // The parts the user said so far, one for each stretch of speech between two pauses.
      const said: string[] = []
      // The user talks now, or the words of the last stretch are on their way.
      let inTurn = false
      // The user said "done": the listen ends with the part that is in flight.
      let finishing = false
      const words = (partial = '') => [...said, partial.trim()].filter(Boolean).join(' ')
      const done = () => resolve(words())
      // A microphone that gives no sound, or goes quiet, ends the listen with what was said.
      // The user gets one line at the microphone, not a fault screen.
      dictationFault = message => {
        $dictationNotice.set(dictationFaultLine(message))
        done()
      }
      // A listen that hears nothing does not hold the microphone open for ever. The words said so far are kept.
      const waitForSpeech = () => {
        clearTimeout(idle ?? undefined)
        idle = setTimeout(() => {
          if (!inTurn) {
            $dictationNotice.set(dictationQuietNotice(Boolean(words())))
            done()
          }
        }, DICTATION_QUIET_MS)
      }

      waitForSpeech()

      const localEars = new RelayEngine(api, host?.liveStt ?? false, {
        partial: text => $dictationHeard.set({ said: words(), partial: text.trim() }),
        hearing: () => {
          inTurn = true
          clearTimeout(idle ?? undefined)
          $dictation.set('hearing')
        },
        barge: () => undefined,
        transcribing: () => $dictation.set('transcribing'),
        utterance: text => {
          inTurn = false

          if (text) {
            said.push(text.trim())
          }

          $dictationHeard.set({ said: words(), partial: '' })

          if (finishing) {
            return done()
          }

          // A pause, or a sound that was not speech. The listen goes on until the user ends it.
          $dictation.set('listening')
          waitForSpeech()
        },
        stopWord: () => undefined,
        changed: () => undefined,
        // A host that does not answer must not throw away the words the user already said,
        // and must not open a fault screen. Say why at the microphone and keep the words.
        lost: text => {
          $dictationNotice.set(dictationFaultLine(text))
          done()
        }
      }, DICTATION_PREROLL_FRAMES, true)

      finishDictation = () => {
        finishing = true

        if (inTurn) {
          // The part in flight ends now, with no wait for a pause.
          localEars.finishTurn()
        } else {
          done()
        }
      }

      ears = localEars
      dictationEngine = localEars
      // A microphone that stops sending frames is restarted, not reported as a fault at once.
      const micWatch = setInterval(() => {
        if (restarting || Date.now() - lastFrameAt < MIC_SILENCE_MS) {
          return
        }

        if (silentRestarts >= MIC_RESTARTS_MAX) {
          dictationFault?.('the microphone gave no sound')
          clearInterval(micWatch)

          return
        }

        silentRestarts += 1
        void restartMicrophone()
      }, MIC_WATCH_STEP_MS)
      listeners.push({ remove: () => clearInterval(micWatch) })
      void localEars.start()
      early.splice(0).forEach(item => localEars.frame(item.pcm, item.level))

      if (stopAsked) {
        finishDictation?.()
      }
    })
  } finally {
    clearTimeout(idle ?? undefined)

    dictating = false
    if (dictationRun === mine) {
      dictationRun += 1
    }

    listeners.forEach(listener => listener.remove())
    dictationEngine?.stop()
    dictationEngine = null
    endDictation = null
    finishDictation = null
    dictationFault = null
    ears = null

    // The audio of this dictation ends here. A newer dictation cannot start before this block ends.
    audio.stop()

    $dictationHeard.set({ said: '', partial: '' })
    $dictationLevel.set(0)
    $dictation.set('off')
  }
}

let dictationEngine: RelayEngine | null = null
/** A dictation runs, from the tap to the end of its clean-up. */
let dictating = false
/** Counts starts and ends, so a late microphone start from an ended dictation stops itself. */
let dictationRun = 0
/** Ends the listen in progress with a line above the field. */
let dictationFault: ((message: string) => void) | null = null
/** The audio options of a dictation: the microphone only, without the echo cancellation of a call. */
const DICTATION_AUDIO = { inputRate: INPUT_SAMPLE_RATE, frameMs: FRAME_MS, duckGain: 1, speaker: true, voiceProcessing: false }
/** How long a dictation waits to learn what the host can do, before it starts with no live words. */
const HOST_WAIT_MS = 1500
/** The microphone must open, or the dictation fails and can be tried again. */
const MIC_OPEN_MS = 8000
/** Frames kept while the microphone opens and the host answers. */
const EARLY_FRAMES_MAX = 120
/** No frames for this long while listening: the input stopped, restart it. */
const MIC_SILENCE_MS = 1500
/** Time between checks of the microphone frames. */
const MIC_WATCH_STEP_MS = 500
/** Restarts of a silent microphone before the dictation ends with its words kept. */
const MIC_RESTARTS_MAX = 2
/** Time between the stop and the start of a restarted microphone. */
const MIC_RESTART_PAUSE_MS = 150

/** End a dictation with no words. */
export function cancelDictation(): void {
  if (endDictation) {
    endDictation('')
  } else if ($dictation.get() !== 'off') {
    // The microphone opens, or the host is asked what it can do: the dictation stops there.
    $dictation.set('off')
  }
}

/**
 * Ask the host what speech engines it has before the first dictation, so the tap on the
 * microphone does not wait for that answer. A host that does not answer is asked again at the tap.
 */
export function prepareDictation(): void {
  if (!host && currentApi()) {
    void loadEngines().catch(() => undefined)
  }
}

const READ_STEP_MS = 200
// The first sound of a long answer may take this long on a slow host.
const READ_START_MS = 20_000

/**
 * Read one answer aloud, outside a call. The sound starts with the first
 * sentence: the host streams it. The same button stops it.
 */
export async function readAloud(key: string, text: string): Promise<void> {
  if ($reading.get() === key) {
    stopPlayback?.()

    return
  }

  stopPlayback?.()

  const audio = duplexAudio
  const api = currentApi()
  const words = speakable(text)

  if (!audio || !api || !words || $call.get() || $dictation.get() !== 'off') {
    return
  }

  $reading.set(key)

  let stopped = false
  let failure: string | null = null
  const mouth = new RelayEngine(api, false, {
    partial: () => undefined,
    hearing: () => undefined,
    barge: () => undefined,
    transcribing: () => undefined,
    utterance: () => undefined,
    stopWord: () => undefined,
    changed: () => undefined,
    lost: message => {
      failure = message
    }
  })
  let listener: { remove(): void } | null = null

  stopPlayback = () => {
    stopped = true
  }

  try {
    await audio.start({ inputRate: INPUT_SAMPLE_RATE, frameMs: FRAME_MS, duckGain: 1, speaker: true, playbackOnly: true })
    listener = audio.addListener('onPlayback', state => mouth.playback(state.playing))
    await mouth.start()
    mouth.say(words)

    const startedAt = Date.now()
    let sounded = false

    while (!stopped && !failure) {
      await wait(READ_STEP_MS)
      sounded ||= mouth.audible()

      if (sounded ? mouth.quiet() : Date.now() - startedAt > READ_START_MS) {
        break
      }
    }

    if (failure) {
      throw new Error(failure)
    }
  } finally {
    listener?.remove()
    mouth.stop()
    audio.clear()
    audio.stop()
    stopPlayback = null

    if ($reading.get() === key) {
      $reading.set(null)
    }
  }
}

export function clearVoice(): void {
  endCall()
  cancelDictation()
  $reading.set(null)
}
