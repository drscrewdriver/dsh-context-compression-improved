/**
 * Regression: `/ctx-compact` and `/ctx-digest` must mount even when the
 * `CommandDefinitionId` brand package cannot be imported.
 *
 * The desktop profile resolves `@deepseek-ai/dsh-commands` to an empty
 * placeholder directory — the host ships the real module inside its own bundle
 * — so `import('@deepseek-ai/dsh-commands')` rejects at runtime. The old code
 * put that import inside the same `try` as `commands.register()`, so the
 * rejection unmounted the command silently and `/ctx-compact status` did not
 * exist in a real install. The brand is a runtime no-op, so the fallback must
 * forward the raw identity string and register anyway.
 *
 * `vi.mock` with a throwing factory reproduces the profile's resolution failure
 * without touching the filesystem.
 */
import { describe, expect, it, vi } from 'vitest'

vi.mock('@deepseek-ai/dsh-commands', () => {
  throw new Error("Cannot find package '@deepseek-ai/dsh-commands'")
})

const { registerCompactCommand, COMPACT_COMMAND_NAME } = await import('../../src/runtime/compact-command.ts')

describe('commands mount without the brand package', () => {
  it('registers the command and forwards the raw definition id', async () => {
    const registered: Array<{ name: string, definitionId?: unknown }> = []
    const ctx = {
      inject: (_deps: readonly string[], run: (scope: unknown) => void) => {
        run({
          commands: {
            register: (definition: { name: string, definitionId?: unknown }) => {
              registered.push(definition)
              return () => {}
            },
          },
        })
      },
    }

    registerCompactCommand(ctx as never)
    await new Promise(resolve => setTimeout(resolve, 0))

    expect(registered).toHaveLength(1)
    expect(registered[0]?.name).toBe(COMPACT_COMMAND_NAME)
    expect(registered[0]?.definitionId).toBe('dsh-context-compression-improved/ctx-compact')
  })
})
