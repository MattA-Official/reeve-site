import { describe, expect, it } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import AboutPage from '~/pages/about.vue'

// Sets the company and founder for one test, then puts them back.
async function withPeople(company: { name: string, number: string }, about: { founderName: string, founderBio: string }, run: () => Promise<void>) {
  const { reeve } = useAppConfig()
  const before = { company: { ...reeve.company }, about: { ...reeve.about } }
  Object.assign(reeve.company, company)
  Object.assign(reeve.about, about)
  try {
    await run()
  }
  finally {
    Object.assign(reeve.company, before.company)
    Object.assign(reeve.about, before.about)
  }
}

describe('about page', () => {
  it('leaves out who runs Reeve, and numbers the rest in order, until the company is registered', async () => {
    const page = await mountSuspended(AboutPage)
    expect(page.find('#who').exists()).toBe(false)
    expect(page.findAll('h2').map(h => h.text())).toEqual(['[1]Why Reeve exists', '[2]What we hold ourselves to', '[3]The name', 'The private beta'])
    expect(page.findAll('.rv-contents a').map(a => a.text())).toEqual(['Why Reeve exists', 'What we hold ourselves to', 'The name'])
  })

  it('shows the company, and the founder only with a name and a bio', () => withPeople(
    { name: 'Example', number: '12345678' },
    { founderName: 'Sam Example', founderBio: '' },
    async () => {
      const page = await mountSuspended(AboutPage)
      const who = page.get('#who')
      expect(who.text()).toContain('Example Ltd')
      expect(who.text()).toContain('company number 12345678')
      expect(who.text()).not.toContain('Sam Example')
      expect(page.findAll('.rv-contents a').map(a => a.text())).toContain('Who runs Reeve')
    },
  ))

  it('never shows a design placeholder', async () => {
    const page = await mountSuspended(AboutPage)
    expect(page.text()).not.toMatch(/\[(FOUNDER|COMPANY|NUMBER|ADDRESS|support email|privacy email|contact email)/i)
  })
})
