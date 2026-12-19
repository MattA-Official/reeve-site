// Warden's own config checks and value edits, run in the browser (Warden ADR 0041, vendored in
// app/wasm/warden-config). Loaded on first use, so only the Configuration tab fetches it. Discord checks
// (channels exist, who can see them, the bot's permissions) still come from the bot on Check and Save.

export interface ConfigIssue {
  // The file the problem is in, such as `warden.toml`.
  file: string
  // The setting it is about (`channels.tickets`), or '' when it isn't tied to one.
  key: string
  message: string
}

export type Edited = { text: string, before: string | null } | { error: string }
export type Appended = { text: string, index: number } | { error: string }

interface Checker {
  check(files: Record<string, string>): ConfigIssue[]
  set(text: string, path: string[], raw: string | null): Edited
  get(text: string, path: string[]): string | null
  // Adds one inline table as a new [[…]] entry at the end of the list at the path (a new automod rule).
  append(text: string, path: string[], raw: string): Appended
  // Writes the comment after the value at the path (a channel or role name beside its ID), or takes it away.
  note(text: string, path: string[], note: string | null): Edited
}

let loading: Promise<Checker> | undefined

async function load(): Promise<Checker> {
  const [module, { default: wasmUrl }] = await Promise.all([
    import('../wasm/warden-config/warden_config_web.js'),
    import('../wasm/warden-config/warden_config_web_bg.wasm?url'),
  ])
  await module.default({ module_or_path: wasmUrl })
  return {
    check: files => JSON.parse(module.check(JSON.stringify(files))) as ConfigIssue[],
    set: (text, path, raw) => JSON.parse(module.set(text, JSON.stringify(path), raw ?? undefined)) as Edited,
    get: (text, path) => JSON.parse(module.get(text, JSON.stringify(path))) as string | null,
    append: (text, path, raw) => JSON.parse(module.append(text, JSON.stringify(path), raw)) as Appended,
    note: (text, path, note) => JSON.parse(module.note(text, JSON.stringify(path), note ?? undefined)) as Edited,
  }
}

export function useConfigChecker(): Promise<Checker> {
  loading ??= load().catch((error) => {
    // Let a later call try again, as after a dropped connection.
    loading = undefined
    throw error
  })
  return loading
}
