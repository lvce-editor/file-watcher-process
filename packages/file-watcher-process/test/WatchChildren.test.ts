import { afterEach, beforeEach, expect, jest, test } from '@jest/globals'

const files = new Set<string>()
const stats: string[] = []
type WatchCallback = (event: string, fileName: string | null) => void
type ErrorCallback = (error: Error) => void

const state: { callback: WatchCallback; error: ErrorCallback } = {
  callback() {
    throw new Error('Expected the watcher to register a callback')
  },
  error() {
    throw new Error('Expected the watcher to register an error listener')
  },
}
const close = jest.fn()
jest.unstable_mockModule('node:fs', () => ({
  watch: (_root: string, _options: unknown, callback: WatchCallback): unknown => {
    state.callback = callback
    return {
      close,
      on: (_name: string, listener: ErrorCallback): void => {
        state.error = listener
      },
    }
  },
}))
jest.unstable_mockModule('node:fs/promises', () => ({
  stat: async (path: string): Promise<unknown> => {
    stats.push(path)
    if (path.endsWith('DumpStack.log.tmp')) throw Object.assign(new Error('system file'), { code: 'EINVAL' })
    if (!files.has(path)) throw Object.assign(new Error('missing'), { code: 'ENOENT' })
    return {}
  },
}))
const { join } = await import('node:path')
const { watchChildren } = await import('../src/parts/WatchChildren/WatchChildren.ts')

beforeEach(() => {
  jest.useFakeTimers()
})

afterEach(() => {
  jest.useRealTimers()
})

test('targeted watches never stat unrelated system files and retain create/change/delete delivery', async () => {
  const changes: unknown[] = []
  const errors: unknown[] = []
  const controller = new AbortController()
  const watcher = watchChildren(
    '/root',
    ['tsconfig.json'],
    () => false,
    controller.signal,
    (event, path) => {
      changes.push([event, path])
    },
    (error) => {
      errors.push(error)
    },
  )
  await watcher.readyPromise
  state.callback('rename', 'DumpStack.log.tmp')
  await jest.advanceTimersByTimeAsync(0)
  expect(stats).toStrictEqual([join('/root', 'tsconfig.json')])
  const config = join('/root', 'tsconfig.json')
  files.add(config)
  state.callback('rename', 'tsconfig.json')
  await jest.advanceTimersByTimeAsync(0)
  state.callback('change', 'tsconfig.json')
  await jest.advanceTimersByTimeAsync(0)
  files.delete(config)
  state.callback('rename', 'tsconfig.json')
  await jest.advanceTimersByTimeAsync(0)
  expect(changes).toStrictEqual([
    ['add', config],
    ['change', config],
    ['unlink', config],
  ])
  expect(errors).toStrictEqual([])
  await watcher.close()
  state.callback('change', 'tsconfig.json')
  await jest.advanceTimersByTimeAsync(0)
  expect(changes).toHaveLength(3)
})

test('ambiguous events and backend errors revoke watch trust', async () => {
  const error = jest.fn()
  const watcher = watchChildren('/root', [], () => false, new AbortController().signal, jest.fn(), error)
  await watcher.readyPromise
  state.callback('rename', null)
  await jest.advanceTimersByTimeAsync(0)
  expect(error).toHaveBeenCalledWith(expect.objectContaining({ message: 'Targeted watcher did not supply a child name' }))
  state.error(new Error('backend failed'))
  expect(error).toHaveBeenLastCalledWith(new Error('backend failed'))
  await watcher.close()
})

test('ignored targets and aborted sessions perform no target reads', async () => {
  const start = stats.length
  const controller = new AbortController()
  controller.abort()
  const onChange = jest.fn()
  const watcher = watchChildren('/root', ['private'], () => true, controller.signal, onChange, jest.fn())
  await watcher.readyPromise
  state.callback('change', 'private')
  await jest.advanceTimersByTimeAsync(0)
  expect(stats).toHaveLength(start)
  expect(onChange).not.toHaveBeenCalled()
  await watcher.close()
})

test('required child stat failures reject readiness and disposal still closes the watcher', async () => {
  const watcher = watchChildren('/root', ['DumpStack.log.tmp'], () => false, new AbortController().signal, jest.fn(), jest.fn())
  await expect(watcher.readyPromise).rejects.toThrow('system file')
  await watcher.close()
  expect(close).toHaveBeenCalled()
})
