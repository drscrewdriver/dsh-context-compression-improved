import { describe, expect, it } from 'vitest'
import { redactSecrets } from '../../../src/runtime/turn-tail/redact.ts'

describe('redactSecrets', () => {
  it('covers the four families', () => {
    expect(redactSecrets('key sk-abcdefghijklmnop0123')).toBe('key [redacted:sk]')
    expect(redactSecrets('token ghp_abcdefghijklmnopqrst0123')).toBe('token [redacted:ghp]')
    expect(redactSecrets('-----BEGIN RSA PRIVATE KEY-----')).toBe('[redacted:private-key]')
    expect(redactSecrets('Authorization: Bearer abcdefghijklmnopqrstuvwx')).toBe('Authorization: [redacted:bearer]')
  })

  it('does not touch plain prose or short tokens', () => {
    expect(redactSecrets('Bearer of bad news')).toBe('Bearer of bad news')
    expect(redactSecrets('sk-short ghp_short')).toBe('sk-short ghp_short')
  })
})
