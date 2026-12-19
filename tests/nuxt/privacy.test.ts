import { describe, expect, it } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import PrivacyPage from '~/pages/privacy.vue'

describe('privacy page rights', () => {
  it('sends members to their staff while no privacy contact is set', async () => {
    const page = await mountSuspended(PrivacyPage)
    const rights = page.get('#rights')
    expect(rights.text()).toContain('Ask your community\'s staff first: they can reach us.')
    expect(rights.findAll('a').map(a => a.attributes('href'))).not.toContain(expect.stringMatching(/^mailto:/))
  })

  it('gives members a way to write to Reeve once the privacy contact is set', async () => {
    const { reeve } = useAppConfig()
    const before = reeve.privacy.contact
    reeve.privacy.contact = 'privacy@reeve.invalid'
    try {
      const page = await mountSuspended(PrivacyPage)
      const link = page.get('#rights a[href="mailto:privacy@reeve.invalid"]')
      expect(link.text()).toBe('privacy@reeve.invalid')
      expect(page.get('#rights').text()).toContain('we pass your request to your community and help them answer it')
    }
    finally {
      reeve.privacy.contact = before
    }
  })
})
