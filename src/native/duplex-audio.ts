/**
 * The audio of a live call: the microphone as PCM frames and a PCM queue to
 * the speaker, both at once, with echo cancellation. The native side is
 * `modules/hermes-duplex-audio` (iOS: AVAudioEngine with voice processing).
 */

import { requireOptionalNativeModule } from 'expo'
import type { EventSubscription } from 'expo-modules-core'

import { AudioGate } from '@/core/audio-gate'

export interface DuplexOptions {
  /** The rate of the microphone frames, in Hz. */
  inputRate: number
  /** The length of one frame, in milliseconds. */
  frameMs: number
  /** The gain of the microphone while the voice plays. 1 leaves it alone. */
  duckGain: number
  speaker: boolean
  /** Echo cancellation. On by default; off is for a check of the hardware only. */
  voiceProcessing?: boolean
  /** The speaker only, with no microphone: an answer read aloud outside a call. */
  playbackOnly?: boolean
}

export interface MicFrame {
  /** Mono int16 PCM, little-endian, as base64 text. */
  data: string
  /** 0 to 1. */
  level: number
}

interface DuplexModule {
  /** False: a stop came before the start ended, and the audio is off again. */
  start(options: DuplexOptions): Promise<boolean>
  stop(): void
  /** Numbers for a check of the audio path. */
  stats(): { taps: number; convertFailures: number; hardware: string; running: boolean; voiceProcessing: boolean }
  /** Queue mono int16 PCM at this rate. */
  play(pcm: ArrayBuffer, sampleRate: number): void
  /** Queue one encoded sound (MP3, WAV, M4A) behind what plays now. */
  playEncoded(sound: ArrayBuffer, fileExtension: string): void
  /** Drop what is queued, in the middle of a word. */
  clear(): void
  setMuted(muted: boolean): void
  setSpeaker(speaker: boolean): void
  addListener(event: 'onFrame', listener: (frame: MicFrame) => void): EventSubscription
  /** The level of the voice that plays, 0 to 1, about ten times a second while it plays. */
  addListener(event: 'onOutputLevel', listener: (state: { level: number }) => void): EventSubscription
  addListener(event: 'onPlayback', listener: (state: { playing: boolean }) => void): EventSubscription
  addListener(event: 'onInterruption', listener: (state: { reason: 'began' | 'ended' | 'failed'; message?: string }) => void): EventSubscription
}

type NativeModule = Omit<DuplexModule, 'start'> & { start(options: DuplexOptions): Promise<{ voiceProcessing: boolean }> }

/**
 * The native start runs on its own thread and the stop does not wait for it: every start and
 * stop goes through one gate, so a stop is never overtaken by a start that ends later.
 */
function gated(native: NativeModule): DuplexModule {
  const gate = new AudioGate<DuplexOptions>({ start: options => native.start(options), stop: () => native.stop() })

  return {
    start: options => gate.start(options),
    stop: () => gate.stop(),
    stats: () => native.stats(),
    play: (pcm, sampleRate) => native.play(pcm, sampleRate),
    playEncoded: (sound, fileExtension) => native.playEncoded(sound, fileExtension),
    clear: () => native.clear(),
    setMuted: muted => native.setMuted(muted),
    setSpeaker: speaker => native.setSpeaker(speaker),
    addListener: ((event: never, listener: never) => native.addListener(event, listener)) as DuplexModule['addListener']
  }
}

const native = requireOptionalNativeModule<NativeModule>('HermesDuplexAudio')

/** Null in a build made before the module was added. */
export const duplexAudio: DuplexModule | null = native ? gated(native) : null
