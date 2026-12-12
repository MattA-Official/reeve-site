import { describe, expect, it } from 'vitest'
import { bundleHash, canonicalJson, MAX_BUNDLE_BYTES, parseBundle } from '../../server/utils/config-bundle'

describe('a config bundle', () => {
  it('takes the bot\'s files, warden.toml required', () => {
    expect(parseBundle({ 'warden.toml': 'a', 'rules/public.toml': 'b' })).toEqual({ files: { 'warden.toml': 'a', 'rules/public.toml': 'b' } })
    expect(parseBundle({ 'automod.toml': 'a' })).toEqual({ problem: 'missing_main' })
  })

  it('refuses anything else', () => {
    expect(parseBundle(null)).toEqual({ problem: 'not_object' })
    expect(parseBundle(['warden.toml'])).toEqual({ problem: 'not_object' })
    expect(parseBundle({ 'warden.toml': 'a', '../secrets': 'b' })).toEqual({ problem: 'unknown_file' })
    expect(parseBundle({ 'warden.toml': 1 })).toEqual({ problem: 'not_text' })
    expect(parseBundle({ 'warden.toml': 'x'.repeat(MAX_BUNDLE_BYTES + 1) })).toEqual({ problem: 'too_large' })
  })

  it('hashes the same files the same way in any order', async () => {
    const a = { 'warden.toml': 'a', 'automod.toml': 'b' }
    const b = { 'automod.toml': 'b', 'warden.toml': 'a' }
    expect(canonicalJson(a)).toBe(canonicalJson(b))
    expect(await bundleHash(a)).toBe(await bundleHash(b))
    expect(await bundleHash(a)).not.toBe(await bundleHash({ ...a, 'warden.toml': 'c' }))
  })
})
