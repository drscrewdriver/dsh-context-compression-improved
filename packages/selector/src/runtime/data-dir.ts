/**
 * Single source of truth for plugin-owned storage paths.
 *
 * Earlier builds wrote under the reserved `$DSH_HOME/storages/dsh-context-compression`
 * tree; current builds use `$DSH_HOME/dsh-context-compression`. On first access an
 * existing legacy tree is moved atomically into the new root (rename; EXDEV copies
 * through a staging directory, then drops the legacy tree) and a marker file
 * `.migrated-from-storages` is written. When the move cannot complete, read helpers
 * still consult the legacy root so nothing becomes invisible.
 */
import { cpSync, existsSync, mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'

export const DATA_DIR_NAME = 'dsh-context-compression'

/** Resolve DSH home: a non-empty trimmed DSH_HOME wins, otherwise ~/.dsh. */
export function resolveCompressionDshHome(env: NodeJS.ProcessEnv = process.env): string {
  const fromEnv = env.DSH_HOME
  if (typeof fromEnv === 'string' && fromEnv.trim() !== '') return fromEnv
  return join(homedir(), '.dsh')
}

/** The plugin's own data directory: `<dshHome>/dsh-context-compression`. */
export function resolveCompressionDataDir(env: NodeJS.ProcessEnv = process.env): string {
  return join(resolveCompressionDshHome(env), DATA_DIR_NAME)
}

/** Legacy reserved-tree data directory (read-only fallback after migration). */
export function legacyCompressionDataDir(env: NodeJS.ProcessEnv = process.env): string {
  return join(resolveCompressionDshHome(env), 'storages', DATA_DIR_NAME)
}

function migrateLegacyDataDir(next: string, legacy: string): void {
  if (existsSync(next) || !existsSync(legacy)) return
  try {
    mkdirSync(dirname(next), { recursive: true })
    try {
      renameSync(legacy, next)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EXDEV') throw error
      const staging = `${next}.migrating-${process.pid}`
      rmSync(staging, { recursive: true, force: true })
      cpSync(legacy, staging, { recursive: true })
      renameSync(staging, next)
      rmSync(legacy, { recursive: true, force: true })
    }
    writeFileSync(join(next, '.migrated-from-storages'), `${legacy}\n`, 'utf8')
  } catch (error) {
    console.warn(
      '[cci-data-dir] legacy storages migration failed; keeping the legacy tree readable:',
      error instanceof Error ? error.message : String(error),
    )
  }
}

/**
 * Ensure and return the plugin data directory. On first access an existing
 * legacy `storages/dsh-context-compression` tree is moved into the new root.
 */
export function ensureCompressionDataDirFor(dshHome: string): string {
  const next = join(dshHome, DATA_DIR_NAME)
  migrateLegacyDataDir(next, join(dshHome, 'storages', DATA_DIR_NAME))
  return next
}

/** Ensure the plugin data directory for the process DSH home / DSH_HOME. */
export function ensureCompressionDataDir(): string {
  return ensureCompressionDataDirFor(resolveCompressionDshHome())
}

/** Read a file from the new root, falling back to the legacy tree while migration is pending. */
export function compressionReader(fileName: string): string {
  const next = join(ensureCompressionDataDir(), fileName)
  if (existsSync(next)) return next
  const legacy = join(legacyCompressionDataDir(), fileName)
  return existsSync(legacy) ? legacy : next
}
