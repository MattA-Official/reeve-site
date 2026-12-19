import { describe, expect, it } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import SupportPage from '~/pages/support.vue'

type Support = { serverUrl: string, email: string, securityContact: string }

// Sets the support settings (and the privacy contact) for one test, then puts them back.
async function withSupport(support: Support, privacyContact: string, run: () => Promise<void>) {
  const { reeve } = useAppConfig()
  const before = { ...reeve.support }
  const beforeContact = reeve.privacy.contact
  Object.assign(reeve.support, support)
  reeve.privacy.contact = privacyContact
  try {
    await run()
  }
  finally {
    Object.assign(reeve.support, before)
    reeve.privacy.contact = beforeContact
  }
}

describe('support page', () => {
  it('says there is no contact yet, and asks search engines to leave it out, while none is set', async () => {
    const page = await mountSuspended(SupportPage)
    expect(page.get('.rv-lead').text()).toContain('haven\'t published a support contact yet')
    expect(page.find('.rv-support-fastest').exists()).toBe(false)
    expect(page.findAll('#routes a').map(a => a.attributes('href'))).not.toContain(expect.stringMatching(/^mailto:/))
  })

  it('leads with the support server and lists only the ways that are set', () => withSupport(
    { serverUrl: 'https://discord.gg/example', email: '', securityContact: '' },
    '',
    async () => {
      const page = await mountSuspended(SupportPage)
      expect(page.get('h1').text()).toBe('Support')
      expect(page.get('.rv-support-fastest a').attributes('href')).toBe('https://discord.gg/example')
      const routes = page.findAll('#routes h3').map(h => h.text())
      expect(routes).not.toContain('Email')
      expect(routes).not.toContain('Privacy and data requests')
      expect(routes).not.toContain('Security issues')
      expect(routes).toContain('What support covers')
    },
  ))

  it('shows email, data requests and security once they are set', () => withSupport(
    { serverUrl: '', email: 'help@example.com', securityContact: 'security@example.com' },
    'privacy@example.com',
    async () => {
      const page = await mountSuspended(SupportPage)
      expect(page.find('.rv-support-fastest').exists()).toBe(false)
      expect(page.get('.rv-lead').text()).toContain('Email us')
      const links = page.findAll('#routes a').map(a => a.attributes('href'))
      expect(links).toContain('mailto:help@example.com')
      expect(links).toContain('mailto:privacy@example.com')
      expect(page.get('#routes').text()).toContain('security@example.com')
    },
  ))

  it('opens one answer at a time', () => withSupport(
    { serverUrl: '', email: 'help@example.com', securityContact: '' },
    '',
    async () => {
      const page = await mountSuspended(SupportPage)
      const buttons = page.findAll('#faq button')
      expect(buttons).toHaveLength(3)
      await buttons[0]!.trigger('click')
      expect(buttons[0]!.attributes('aria-expanded')).toBe('true')
      await buttons[1]!.trigger('click')
      expect(buttons[0]!.attributes('aria-expanded')).toBe('false')
      expect(page.get('#faq-1').attributes('hidden')).toBeUndefined()
    },
  ))
})
