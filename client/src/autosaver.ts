export type SaveStatus = 'saved' | 'unsaved' | 'saving' | 'retrying' | 'conflict' | 'rejected'

interface Options<T> {
  version: number
  save: (content: T, baseVersion: number) => Promise<{ version: number }>
  /** Decides what a failed save means. Only 'retry' is attempted again. */
  classifyError: (error: unknown) => 'retry' | 'conflict' | 'rejected'
  onStatus: (status: SaveStatus, error?: unknown) => void
  delayMs?: number
  retryMs?: number
}

/**
 * Saves the latest content shortly after typing stops. Saves never overlap, and
 * unsaved content is kept until the server has confirmed it.
 */
export class Autosaver<T> {
  version: number
  #options: Options<T>
  #pending: { content: T } | null = null
  #running: Promise<void> | null = null
  #timer: ReturnType<typeof setTimeout> | undefined
  #halted = false

  constructor(options: Options<T>) {
    this.#options = options
    this.version = options.version
  }

  get isClean() {
    return !this.#pending && !this.#running
  }

  change(content: T) {
    this.#pending = { content }
    if (this.#halted) return
    if (!this.#running) this.#options.onStatus('unsaved')
    this.#schedule(this.#options.delayMs ?? 800)
  }

  /** Saves right away and resolves when nothing more can be saved for now. */
  flush(): Promise<void> {
    clearTimeout(this.#timer)
    if (!this.#running && this.#pending && !this.#halted) {
      this.#running = this.#run().finally(() => {
        this.#running = null
      })
    }
    return this.#running ?? Promise.resolve()
  }

  /** Continues from a version loaded from the server, dropping unsaved content. */
  reset(version: number) {
    clearTimeout(this.#timer)
    this.version = version
    this.#pending = null
    this.#halted = false
    this.#options.onStatus('saved')
  }

  #schedule(ms: number) {
    clearTimeout(this.#timer)
    this.#timer = setTimeout(() => void this.flush(), ms)
  }

  async #run() {
    while (this.#pending) {
      const attempt = this.#pending
      this.#pending = null
      this.#options.onStatus('saving')
      try {
        this.version = (await this.#options.save(attempt.content, this.version)).version
      } catch (error) {
        // Anything typed during the failed save is newer, so it wins.
        this.#pending ??= attempt
        const outcome = this.#options.classifyError(error)
        if (outcome === 'retry') {
          this.#options.onStatus('retrying', error)
          this.#schedule(this.#options.retryMs ?? 4000)
        } else {
          clearTimeout(this.#timer)
          this.#halted = true
          this.#options.onStatus(outcome, error)
        }
        return
      }
    }
    clearTimeout(this.#timer)
    this.#options.onStatus('saved')
  }
}
