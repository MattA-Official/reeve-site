// The Configuration tab's working copy (Warden ADR 0041): the files as loaded, the edited files, Warden's
// own offline check run on every edit, and the server's channels and roles for the pickers. The page
// creates it and its sections inject it, so the form and the TOML view always show the same text.
import type { ComputedRef, InjectionKey, Ref } from 'vue'
import type { ConfigIssue } from './useConfigChecker'
import { changes, readToml, type Change, type Table } from '../utils/config-form'
import { idNote, idsInRaw } from '../utils/config-share'

export const CONFIG_FILES = ['warden.toml', 'automod.toml', 'rules/public.toml', 'rules/internal.toml', 'rules/ethics.md'] as const
export type ConfigFileName = typeof CONFIG_FILES[number]

export interface DirectoryChannel { id: string, name: string, kind: string, parent: string | null, position: number }
export interface DirectoryRole { id: string, name: string, position: number, managed: boolean }

export interface ConfigDraft {
  // As loaded or last saved, and as edited. Both hold every file of the bundle, warden.local.toml too.
  live: Ref<Record<string, string>>
  files: Record<ConfigFileName, string>
  // The main file read as a table, or null while it doesn't parse.
  main: ComputedRef<Table | null>
  // Any TOML file of the bundle read as a table, or null while it doesn't parse.
  table: (name: ConfigFileName) => Table | null
  // Warden's offline check of the edited files; empty when they pass.
  issues: Ref<ConfigIssue[]>
  checkerReady: Ref<boolean>
  checkerFailed: Ref<boolean>
  directory: Ref<{ channels: DirectoryChannel[], roles: DirectoryRole[] } | null>
  directoryFailed: Ref<boolean>
  pending: ComputedRef<Change[]>
  // warden.toml as the bot last passed it, on Check or Save, for the Channels section's "Checked". Null
  // until a check passes here.
  checked: Ref<Table | null>
  // Writes one setting of warden.toml, or of the file named (TOML text, or null to remove it). Answers why
  // not, or null.
  setValue: (path: string[], raw: string | null | (() => string | null), file?: ConfigFileName) => Promise<string | null>
  // Adds one inline table as a new [[…]] entry in a file (a new automod rule). Answers its number, or why not.
  appendTable: (path: string[], raw: string, file: ConfigFileName) => Promise<{ index: number } | { error: string }>
  issuesFor: (key: string) => ConfigIssue[]
  channelName: (id: string | null) => string | null
  roleName: (id: string) => string | null
  loadDirectory: (guild: string) => Promise<void>
}

export const CONFIG_DRAFT: InjectionKey<ConfigDraft> = Symbol('config-draft')

export function createConfigDraft(): ConfigDraft {
  const live = ref<Record<string, string>>({})
  const files = reactive(Object.fromEntries(CONFIG_FILES.map(name => [name, '']))) as Record<ConfigFileName, string>
  const issues = ref<ConfigIssue[]>([])
  const checkerReady = ref(false)
  const checkerFailed = ref(false)
  const directory = ref<ConfigDraft['directory']['value']>(null)
  const directoryFailed = ref(false)
  const checked = ref<Table | null>(null)

  const main = computed(() => readToml(files['warden.toml']))
  const others = {
    'automod.toml': computed(() => readToml(files['automod.toml'])),
    'rules/public.toml': computed(() => readToml(files['rules/public.toml'])),
    'rules/internal.toml': computed(() => readToml(files['rules/internal.toml'])),
  }
  const table = (name: ConfigFileName) => name === 'warden.toml' ? main.value : name === 'rules/ethics.md' ? null : others[name].value
  const pending = computed(() => CONFIG_FILES.flatMap(name => changes(name, live.value[name] ?? '', files[name])))

  // Warden's check, a moment after typing stops. The bundle is what Save would send.
  let timer: ReturnType<typeof setTimeout> | undefined
  watch(files, () => {
    clearTimeout(timer)
    timer = setTimeout(runCheck, 250)
  }, { deep: true })

  async function runCheck() {
    try {
      const checker = await useConfigChecker()
      const forms = CONFIG_FILES as readonly string[]
      const bundle: Record<string, string> = Object.fromEntries(Object.entries(live.value).filter(([name]) => !forms.includes(name)))
      for (const name of CONFIG_FILES) {
        if (files[name].trim() !== '' || name === 'warden.toml') bundle[name] = files[name]
      }
      issues.value = checker.check(bundle)
      checkerReady.value = true
      checkerFailed.value = false
    }
    catch {
      checkerFailed.value = true
    }
  }

  // Edits run one after another: each reads the text the last one wrote, so two quick edits (a radio,
  // then a number) can't both start from the same text and lose one. A value worked out from the file
  // (such as a rule's list of actions with one changed) is passed as a function, so it is worked out
  // when its turn comes, from what the edits before it wrote.
  let queue: Promise<unknown> = Promise.resolve()
  function setValue(path: string[], raw: string | null | (() => string | null), file: ConfigFileName = 'warden.toml'): Promise<string | null> {
    const next = queue.then(() => writeValue(path, typeof raw === 'function' ? raw() : raw, file))
    queue = next.catch(() => null)
    return next
  }

  function appendTable(path: string[], raw: string, file: ConfigFileName): Promise<{ index: number } | { error: string }> {
    const next = queue.then(async () => {
      try {
        const checker = await useConfigChecker()
        const added = checker.append(files[file], path, raw)
        if ('error' in added) return { error: added.error }
        files[file] = added.text
        return { index: added.index }
      }
      catch {
        checkerFailed.value = true
        return { error: 'checker' }
      }
    })
    queue = next.catch(() => null)
    return next
  }

  async function writeValue(path: string[], raw: string | null, file: ConfigFileName): Promise<string | null> {
    try {
      const checker = await useConfigChecker()
      const edited = checker.set(files[file], path, raw)
      if ('error' in edited) return edited.error
      let text = edited.text
      // A channel or role ID gets its name beside it (`# #tickets`), so copied files say what it was. A
      // name the old value had is taken away when the new one's isn't known. Inside an inline table TOML
      // allows no comment, and the note is refused: the value stands without one.
      if (raw !== null && idsInRaw(raw)) {
        const noted = checker.note(text, path, idNote(raw, directory.value))
        if (!('error' in noted)) text = noted.text
      }
      files[file] = text
      return null
    }
    catch {
      checkerFailed.value = true
      return 'checker'
    }
  }

  const issuesFor = (key: string) => issues.value.filter(issue => issue.key === key || issue.key.startsWith(`${key}.`))

  const channelName = (id: string | null) => (id ? directory.value?.channels.find(c => c.id === id)?.name ?? null : null)
  const roleName = (id: string) => directory.value?.roles.find(r => r.id === id)?.name ?? null

  async function loadDirectory(guild: string) {
    directoryFailed.value = false
    try {
      // A plain string keeps Nitro's route typing out of it, which is too deep to check here.
      const url: string = `/api/servers/${guild}/config/directory`
      directory.value = await $fetch<{ channels: DirectoryChannel[], roles: DirectoryRole[] }>(url)
    }
    catch {
      directory.value = null
      directoryFailed.value = true
    }
  }

  return { live, files, main, table, issues, checkerReady, checkerFailed, directory, directoryFailed, pending, checked, setValue, appendTable, issuesFor, channelName, roleName, loadDirectory }
}

export function useConfigDraft(): ConfigDraft {
  const draft = inject(CONFIG_DRAFT)
  if (!draft) throw new Error('useConfigDraft needs the Configuration page')
  return draft
}
