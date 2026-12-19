export default defineAppConfig({
  reeve: {
    // Soon (before launch) or Live (after). Switches the header action, the badge and the footer links.
    launched: false,
    // Pages that exist. The header and footer link only to these, so the prerender never meets a missing
    // page. Add a page's path here in the PR that builds it.
    builtPages: ['/how-it-works', '/ai-moderation', '/status', '/pricing', '/privacy', '/docs', '/about'] as string[],
    // The beta sign-up form. Off until the sign-up API, its notice at the point of collection and the
    // privacy page exist; until then the beta card says why places are limited and shows no fields.
    betaSignup: false,
    // Who is responsible for sign-up data, and where to write to see or delete it. Both are named in the
    // notice beside the form; tests/unit/site-settings.test.ts refuses betaSignup without them and the
    // privacy page.
    privacy: { controller: '', contact: '' },
    // The Discord install link for Add to Discord on the launched site. Empty until the bot is public.
    discordInstallUrl: '',
    // The prices and allowances the pricing page shows. Drafts until launch (warden hosted-plan.md, "The allowance
    // model"); while `launched` is off the page shows "Planned" instead of a price. tests/unit/pricing.test.ts
    // keeps the plans in step with DRAFT_PLANS in server/utils/plans.ts, which the dashboard sells.
    pricing: {
      plans: [
        { key: 'small', memberLimit: 5_000, monthlyMessages: 250_000, monthlyPricePence: 1_100 },
        { key: 'medium', memberLimit: 25_000, monthlyMessages: 1_000_000, monthlyPricePence: 2_900 },
        { key: 'large', memberLimit: null, monthlyMessages: 2_000_000, monthlyPricePence: 5_900 },
      ] as { key: 'small' | 'medium' | 'large', memberLimit: number | null, monthlyMessages: number, monthlyPricePence: number }[],
      packs: [
        { key: 'small', messages: 100_000, pricePence: 300 },
        { key: 'medium', messages: 500_000, pricePence: 1_300 },
        { key: 'large', messages: 2_000_000, pricePence: 4_800 },
      ] as { key: 'small' | 'medium' | 'large', messages: number, pricePence: number }[],
    },
    // Where owners get help (Site-Citation-Support boards). The support page needs at least the server or the
    // email: without either it says so and is kept out of search, and tests/unit/site-settings.test.ts refuses
    // /support in builtPages.
    // Privacy and data requests go to privacy.contact. Response times stay off the page until they are decided.
    support: { serverUrl: '', email: '', securityContact: '' },
    // The About page's "Who runs Reeve" section shows once the company is registered (company, below). The
    // founder card needs both a name and a short bio; until then it is left out.
    about: { founderName: '', founderBio: '' },
    // The footer's company line. Left empty until the company is registered; the line is hidden until then.
    // `name` is without "Ltd", which the line adds.
    company: { name: '', number: '' },
  },
})
