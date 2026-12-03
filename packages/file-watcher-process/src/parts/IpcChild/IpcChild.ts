import type { Rpc } from '@lvce-editor/rpc'
import * as IpcChildModule from '../IpcChildModule/IpcChildModule.ts'

export const listen = async ({
  method,
  ...params
}: {
  readonly method: number
  readonly [key: string]: unknown
}): Promise<Rpc> => {
  const create = IpcChildModule.getModule(method) as (options: Readonly<Record<string, unknown>>) => Promise<Rpc>
  return await create(params)
}
