import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Autosaver, type SaveStatus } from '../client/src/autosaver.ts'

type Save = (content: string, baseVersion: number) => Promise<{ version: number }>

function setup(save: Save) {
  const statuses: SaveStatus[] = []
  const saver = new Autosaver<string>({
    version: 1,
    save,
    classifyError: (error) => (error as Error).message as 'retry' | 'conflict' | 'rejected',
    onStatus: (status) => statuses.push(status),
    delayMs: 100,
    retryMs: 1000,
  })
  return { saver, statuses }
}

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

describe('Autosaver', () => {
  it('sends one save after typing stops', async () => {
    const save = vi.fn<Save>(async (_content, version) => ({ version: version + 1 }))
    const { saver, statuses } = setup(save)
    saver.change('a')
    await vi.advanceTimersByTimeAsync(60)
    saver.change('ab')
    await vi.advanceTimersByTimeAsync(100)
    expect(save.mock.calls).toEqual([['ab', 1]])
    expect(statuses.at(-1)).toBe('saved')
    expect(saver.isClean).toBe(true)
  })

  it('never overlaps saves, and follows up with text typed during one', async () => {
    const finish: Array<() => void> = []
    const save = vi.fn<Save>(
      (_content, version) =>
        new Promise((resolve) => finish.push(() => resolve({ version: version + 1 }))),
    )
    const { saver } = setup(save)
    saver.change('a')
    void saver.flush()
    saver.change('ab')
    await vi.advanceTimersByTimeAsync(500)
    expect(save).toHaveBeenCalledTimes(1)
    finish[0]?.()
    await vi.advanceTimersByTimeAsync(0)
    expect(save.mock.calls).toEqual([['a', 1], ['ab', 2]])
    expect(saver.isClean).toBe(false)
    finish[1]?.()
    await vi.advanceTimersByTimeAsync(0)
    expect(saver.isClean).toBe(true)
  })

  it('retries after a connection failure without losing text', async () => {
    const save = vi
      .fn<Save>()
      .mockRejectedValueOnce(new Error('retry'))
      .mockResolvedValue({ version: 2 })
    const { saver, statuses } = setup(save)
    saver.change('a')
    await saver.flush()
    expect(statuses.at(-1)).toBe('retrying')
    expect(saver.isClean).toBe(false)
    await vi.advanceTimersByTimeAsync(1000)
    expect(save).toHaveBeenLastCalledWith('a', 1)
    expect(statuses.at(-1)).toBe('saved')
  })

  it('stops on a conflict until it is reset', async () => {
    const save = vi
      .fn<Save>()
      .mockRejectedValueOnce(new Error('conflict'))
      .mockResolvedValue({ version: 8 })
    const { saver, statuses } = setup(save)
    saver.change('a')
    await saver.flush()
    saver.change('ab')
    await vi.advanceTimersByTimeAsync(5000)
    expect(save).toHaveBeenCalledTimes(1)
    expect(statuses.at(-1)).toBe('conflict')

    saver.reset(7)
    saver.change('abc')
    await saver.flush()
    expect(save).toHaveBeenLastCalledWith('abc', 7)
  })
})
