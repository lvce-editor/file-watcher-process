export const handleUncaughtExceptionMonitor = (error: unknown): void => {
  console.error(`[file-watcher-process] Uncaught Exception: ${error}`)
}
