// The docs' sections and pages (Bento-Citation-DocsHome and -DocsPage boards). Section titles and descriptions
// are i18n keys (docs.sections); the pages come from the docs collection, ordered by section, then by `order`.
// The list is read with useAsyncData so the prerendered payload is used on every docs page: a client-side
// Nuxt Content query would download the content database and keep it in localStorage, and the privacy page
// says the site keeps nothing but scroll positions.
export type DocsSectionKey = 'start' | 'reports' | 'tickets' | 'cases' | 'appeals' | 'ai' | 'automod' | 'rules' | 'privacy' | 'reference'
export type DocsTone = 'accent' | 'card' | 'special' | 'tint' | 'ink'

export interface DocsSection {
  key: DocsSectionKey
  tone: DocsTone
  // Columns the tile spans in the four-column grid (two on a phone).
  span: 1 | 2
}

export interface DocsPageLink {
  path: string
  title: string
  description: string
  section: DocsSectionKey
}

// In the order the board numbers them.
export const docsSections: DocsSection[] = [
  { key: 'start', tone: 'accent', span: 2 },
  { key: 'reports', tone: 'card', span: 1 },
  { key: 'tickets', tone: 'card', span: 1 },
  { key: 'cases', tone: 'special', span: 1 },
  { key: 'appeals', tone: 'tint', span: 1 },
  { key: 'ai', tone: 'ink', span: 2 },
  { key: 'automod', tone: 'card', span: 1 },
  { key: 'rules', tone: 'tint', span: 1 },
  { key: 'privacy', tone: 'card', span: 1 },
  { key: 'reference', tone: 'card', span: 1 },
]

// The home page's tile rows, and the sidebar's groups.
export const docsRows: DocsSectionKey[][] = [
  ['start', 'reports', 'tickets'],
  ['cases', 'appeals', 'ai'],
  ['automod', 'rules', 'privacy', 'reference'],
]

export const docsGroups: { key: 'start' | 'moderating' | 'settingUp' | 'lookUp', sections: DocsSectionKey[] }[] = [
  { key: 'start', sections: ['start'] },
  { key: 'moderating', sections: ['cases', 'reports', 'tickets', 'appeals', 'ai', 'automod'] },
  { key: 'settingUp', sections: ['rules', 'privacy'] },
  { key: 'lookUp', sections: ['reference'] },
]

const sectionOrder = new Map(docsSections.map((section, index) => [section.key, index]))

export async function useDocsPages() {
  const { data } = await useAsyncData('docs-pages', () =>
    queryCollection('docs_en_gb').select('path', 'title', 'description', 'section', 'order').all())

  const pages = computed<DocsPageLink[]>(() => [...(data.value ?? [])]
    .sort((a, b) => ((sectionOrder.get(a.section) ?? 0) - (sectionOrder.get(b.section) ?? 0)) || a.order - b.order)
    .map(({ path, title, description, section }) => ({ path, title, description, section })))

  const bySection = computed(() => {
    const map = new Map<DocsSectionKey, DocsPageLink[]>()
    for (const page of pages.value) map.set(page.section, [...(map.get(page.section) ?? []), page])
    return map
  })

  return { pages, bySection }
}
