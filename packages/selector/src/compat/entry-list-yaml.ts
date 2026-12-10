/**
 * Include entry-list YAML codec — the ONE seam where this package touches the
 * host's preset dialect.
 *
 * `@deepseek-ai/cordis-plugin-include` swapped its YAML implementation on the
 * 1.2.0 line (dsh >= 0.2.3-alpha.1): the 1.0/1.1 lines exported the configured
 * `js-yaml` schema (`entryListSchema`, "*Exported so config tooling parses and
 * prints exactly the dialect this include mounts*"), while 1.2.0 exports two
 * functions over the `yaml` package instead (`parseEntryYaml` /
 * `stringifyEntryYaml`) and no longer exports `entryListSchema` at all.
 *
 * A named import of the missing member is an ESM link-time failure — the whole
 * module dies with "does not provide an export named 'entryListSchema'" before
 * a single row is composed (issue #14). Hence:
 *
 *  - the caller imports the package as a NAMESPACE and hands it here, so a
 *    missing member degrades to a runtime fact this module can classify;
 *  - both arms call the host's own dialect rather than re-implementing one
 *    (the whole point of `entryListSchema` being exported in the first place);
 *  - parse and render are selected ONCE, from one namespace, so `!!js`
 *    expression nodes never cross arms (`{ __jsExpr }` means the same thing to
 *    both arms' resolver, but only a matched pair round-trips).
 */
import { dump, load } from 'js-yaml'
import type { Schema } from 'js-yaml'
import type { EntryOptions } from '@deepseek-ai/cordis-plugin-loader'

/** The 1.2.0 line: two functions over the host's `yaml` dependency. */
interface IncludeModernFace {
  parseEntryYaml(content: string): unknown
  stringifyEntryYaml(value: unknown, options?: { lineWidth?: number }): string
}

/** The 1.0/1.1 lines: the configured js-yaml schema, used with js-yaml itself. */
interface IncludeLegacyFace {
  entryListSchema: Schema
}

/** One matched parse/render pair over a single dialect. */
export interface EntryListCodec {
  /** Parse a preset into entry rows; a non-array document throws `TypeError`. */
  parse(source: string, path: string): EntryOptions[]
  /** Render entry rows back into the host's preset dialect. */
  render(rows: EntryOptions[]): string
}

/**
 * Pick the codec arm from the include package namespace.
 *
 * Capability probe, never a version read: the 1.2.0 line is still on its
 * `-alpha` tags, where a version comparison is the least reliable signal this
 * package could use (the sibling `compat/host-generation.ts` probe makes the
 * same choice for the same reason).
 */
export function selectEntryListCodec(namespace: unknown): EntryListCodec {
  const modern = namespace as Partial<IncludeModernFace> | null | undefined
  if (typeof modern?.parseEntryYaml === 'function' && typeof modern.stringifyEntryYaml === 'function') {
    const parse = modern.parseEntryYaml
    const stringify = modern.stringifyEntryYaml
    return {
      parse: (source, path) => {
        const parsed = parse(source)
        if (!Array.isArray(parsed)) throw notAnEntryList(path)
        return parsed as EntryOptions[]
      },
      // lineWidth 0 (not -1): the `yaml` package spells "never fold" as 0,
      // while js-yaml spells it as -1. Handing -1 to `yaml` folds nothing but
      // is not its documented off switch; 0 is.
      render: rows => stringify(rows, { lineWidth: 0 }),
    }
  }
  const legacy = namespace as Partial<IncludeLegacyFace> | null | undefined
  const schema = legacy?.entryListSchema
  if (schema !== undefined && schema !== null) {
    return {
      parse: (source, path) => {
        const parsed = load(source, { schema })
        if (!Array.isArray(parsed)) throw notAnEntryList(path)
        return parsed as EntryOptions[]
      },
      // Byte-for-byte the pre-adapter call: js-yaml spells "never fold" as -1.
      render: rows => dump(rows, { schema, noRefs: true, lineWidth: -1, sortKeys: false }),
    }
  }
  throw new Error(
    'context-compression selector: unsupported @deepseek-ai/cordis-plugin-include — '
    + 'neither parseEntryYaml/stringifyEntryYaml (1.2.0+) nor entryListSchema (<=1.1.0) is exported',
  )
}

function notAnEntryList(path: string): TypeError {
  return new TypeError(`context-compression selector: preset ${path} is not a top-level entry list`)
}
