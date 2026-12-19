// Releases for the changelog page, kept in content/en-GB/changelog/releases.json.
export const CHANGE_KINDS = ['new', 'improved', 'fixed'] as const
export type ChangeKind = typeof CHANGE_KINDS[number]

export interface Change { kind: ChangeKind, text: string }
export interface Release { version: string, date: string, changes: Change[] }

// The kinds that appear in any release, in their fixed order. The filter offers only these.
export function kindsIn(releases: Release[]): ChangeKind[] {
  return CHANGE_KINDS.filter(kind => releases.some(release => release.changes.some(change => change.kind === kind)))
}

// Releases with only the changes of one kind, leaving out releases with none. null keeps everything.
export function filterReleases(releases: Release[], kind: ChangeKind | null): Release[] {
  if (!kind) return releases
  return releases
    .map(release => ({ ...release, changes: release.changes.filter(change => change.kind === kind) }))
    .filter(release => release.changes.length > 0)
}
