import type { WatchOptions } from 'node:fs'
import type { FileChangeInfo } from 'node:fs/promises'
import { VError } from '@lvce-editor/verror'
import * as fs from 'node:fs/promises'

export type WatchEvent = Readonly<FileChangeInfo<string | Buffer>>

export const watchInternal = async (
  path: string,
  options: WatchOptions,
  callback: (event: WatchEvent) => Promise<void>,
): Promise<void> => {
  try {
    const watcher = fs.watch(path, options)
    for await (const event of watcher) {
      await callback(event)
    }
  } catch (error) {
    const message = new VError(error, 'Failed to watch')
    console.error(`[file-watcher-process] ${message}`)
  }
}
