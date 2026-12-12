// The bot's config bundle as the site stores it (hosted build plan C4): a map of file name to text. The
// names are the ones the bot accepts (warden-bin's hosted.rs, CONFIG_FILES); warden.toml is required.

import { sha256Hex } from './internal-link'

export const CONFIG_FILES = [
  'warden.toml',
  'warden.local.toml',
  'automod.toml',
  'rules/public.toml',
  'rules/internal.toml',
  'rules/ethics.md',
] as const

// A whole bundle is a few kilobytes; this keeps one well inside a D1 row and a Worker request.
export const MAX_BUNDLE_BYTES = 256 * 1024

export type ConfigFiles = Record<string, string>

export type BundleProblem = 'not_object' | 'missing_main' | 'unknown_file' | 'not_text' | 'too_large'

// Returns the files, or what is wrong with them. Never trusts the shape of what was sent.
export function parseBundle(value: unknown): { files: ConfigFiles } | { problem: BundleProblem } {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { problem: 'not_object' }
  const files: ConfigFiles = {}
  let size = 0
  for (const [name, text] of Object.entries(value)) {
    if (!(CONFIG_FILES as readonly string[]).includes(name)) return { problem: 'unknown_file' }
    if (typeof text !== 'string') return { problem: 'not_text' }
    size += new TextEncoder().encode(text).length
    files[name] = text
  }
  if (typeof files['warden.toml'] !== 'string') return { problem: 'missing_main' }
  if (size > MAX_BUNDLE_BYTES) return { problem: 'too_large' }
  return { files }
}

// The same bundle always gives the same text, whatever order its files came in.
export function canonicalJson(files: ConfigFiles): string {
  return JSON.stringify(Object.fromEntries(Object.keys(files).sort().map(name => [name, files[name]])))
}

export async function bundleHash(files: ConfigFiles): Promise<string> {
  return sha256Hex(canonicalJson(files))
}
