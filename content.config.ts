import { defineCollection, defineContentConfig, z } from '@nuxt/content'
import { includeLegalDrafts } from './legal-drafts'

// One collection per locale. Add a locale by copying the en-GB entries.
export default defineContentConfig({
  collections: {
    docs_en_gb: defineCollection({
      type: 'page',
      source: {
        include: 'en-GB/docs/**',
        prefix: '/docs',
      },
    }),
    // Legal documents (Site-Citation-Legal boards). Each has a plain-words summary for the
    // "[in short]" box, the date it was last changed, and its place in the document list.
    // They are drafts: a build without them reads none (legal-drafts.ts).
    legal_en_gb: defineCollection({
      type: 'page',
      source: {
        include: includeLegalDrafts() ? 'en-GB/legal/**' : 'en-GB/legal/drafts-left-out/**',
        prefix: '/legal',
      },
      schema: z.object({
        summary: z.string(),
        updated: z.string(),
        order: z.number(),
      }),
    }),
  },
})
