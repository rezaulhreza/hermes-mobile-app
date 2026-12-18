/**
 * One owner for the phone's audio device. The native start runs on its own
 * thread and can take seconds; the native stop is immediate. A stop that comes
 * while a start is still running is overtaken by it: the start ends after the
 * stop and leaves the microphone open with nobody listening. The gate runs the
 * starts one after the other and stops the device again when a start ends
 * after a stop.
 */

export interface AudioDevice<Options> {
  start(options: Options): Promise<unknown>
  stop(): void
}

export class AudioGate<Options> {
  /** Counts starts and stops: a start that ends in an older count is not wanted any more. */
  private count = 0
  /** The start at the device now, or null. */
  private running: Promise<unknown> | null = null

  constructor(private readonly device: AudioDevice<Options>) {}

  /** A start or a running device is wanted: no stop came after the last start. */
  get wanted(): boolean {
    return this.count % 2 === 1
  }

  /**
   * Start the device after any start that runs now. True: the device runs.
   * False: a stop came first, and the device is stopped again. Rejects with
   * the error of the device.
   */
  start(options: Options): Promise<boolean> {
    this.count += this.wanted ? 2 : 1
    const mine = this.count

    const run = async (): Promise<boolean> => {
      if (mine !== this.count) {
        return false
      }

      await this.device.start(options)

      if (mine !== this.count) {
        this.device.stop()

        return false
      }

      return true
    }

    // With no start at the device the start goes now: the first word does not wait a tick.
    const result = this.running ? this.running.then(run) : run()
    const tracked: Promise<unknown> = result.catch(() => undefined).then(() => {
      if (this.running === tracked) {
        this.running = null
      }
    })

    this.running = tracked

    return result
  }

  stop(): void {
    if (this.wanted) {
      this.count += 1
    }

    this.device.stop()
  }
}
