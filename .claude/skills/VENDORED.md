# Vendored skills

These skills are copied from upstream repositories at a pinned commit, so they load in every session, including cloud sessions where plugin installs don't carry over. Don't edit them in place (the pre-edit hook blocks it). To update one, re-copy the folder from upstream at a newer commit, update the table, and say so in the PR.

Neither the Nuxt nor the Vue organisation publishes official agent skills yet (the Nuxt RFC for bundling skills in modules, nuxt/nuxt discussion 34059, closed in September 2026). These are the closest sources.

| Skill | Upstream | Commit | Licence | Notes |
| --- | --- | --- | --- | --- |
| `vue`, `nuxt`, `vitest` | https://github.com/antfu/skills | `d524ed287eef22757297827ce42e3cad88abd20c` | MIT (`.claude/licences/antfu-skills.md`) | Generated from the official `vuejs/docs`, `nuxt/nuxt` and `vitest-dev/vitest` docs by Anthony Fu (Vue and Nuxt core teams) |
| `vue-best-practices`, `vue-testing-best-practices`, `vue-debug-guides` | https://github.com/vuejs-ai/skills | `198f0cd8f7f9c0a3d9b566ccc16de6677519ee78` | MIT (`.claude/licences/vuejs-ai-skills.md`) | Community, self-described early experiment |
| `nuxt-content`, `nuxt-i18n`, `nuxt-seo` | https://github.com/onmax/nuxt-skills | `7c157c8e1d1756287914c0a8f3b2dc081d6a780a` | MIT (per its README and `plugin.json`; the repo has no licence file) | Written by onmax, a Nuxt collaborator. The `agents/` folders (OpenAI agent metadata) were left out |
| `better-accessibility`, `better-layout`, `better-writing`, `better-typography`, `better-colors`, `better-ui`, `better-motion`, `better-interface`, `interface-review`, `break`, `state-machine`, `viewport-audit` | https://github.com/jakubkrehel/skills | `db4bc36c5ad3689c880b638a9d97aefee2ce25d4` | MIT (`.claude/licences/jakubkrehel-skills.md`) | Jakub Krehel's Interfaces skills. `better-interface` and `interface-review` call the seven `better-*` skills, so they come as a set. The `agents/` folders (OpenAI agent metadata) were left out. `viewport-audit` ships two local scripts, `measure.js` and `sweep.mjs`, that drive the project's own Playwright; they fetch nothing |
| `mobile-native`, `interrupt-ui` | https://github.com/emilkowalski/skills | `8191efe18fc813cc77854c0b7dc10960d18130fa` | MIT (`.claude/licences/emilkowalski-skills.md`) | Emil Kowalski's AI for UI skills |
| `grilling`, `grill-me`, `handoff`, `writing-for-agents`, `tdd`, `codebase-design`, `diagnosing-bugs` | https://github.com/mattpocock/skills | `26fa27ad68141638ee4bc87a99b37dbca79a13da` | MIT (`.claude/licences/mattpocock-skills.md`) | Matt Pocock's general engineering skills. `grill-me` only calls `grilling`; `tdd` calls `codebase-design`. The `agents/` folders were left out. `diagnosing-bugs` ships `scripts/hitl-loop.template.sh`, a local prompt-and-read template that runs only when copied and edited |

The first three rows were copied on 12 November 2026, the last three on 11 December 2026.

## Where vendored skills disagree with ours

The vendored skills are written for any web project, and many of their examples are React and Tailwind. Where one disagrees with this repo, the repo wins: `CLAUDE.md`, `design/README.md`, `reeve-design-system` and `reeve-copy` come first. In particular:

- Colours, spacing, radii, type and motion come from the Citation tokens. Treat a value a vendored skill gives (a shadow recipe, a 0.96 press scale, a type scale) as a check on our tokens, never as a new value to add.
- Citation is dark only, so ignore light-mode and theme-switch advice, such as `mobile-native`'s two `theme-color` tags.
- Copy follows `reeve-copy` and British English. `better-writing` checks clarity and consistency, not voice.
- Install nothing a skill suggests (`agent-browser`, ffmpeg, new packages). Use the Playwright and Vitest the repo already has, and Bun for anything else.
- `viewport-audit` saves its evidence to the desktop, or to `viewport-audit/` at the repo root in a cloud session. `.gitignore` keeps that folder out of commits.
- `break` and `state-machine` build a throwaway page inside the app. Put it under `app/pages/scratch/<component>/`, which `.gitignore` keeps out of commits, and delete it when you're done, because `nuxt build` prerenders whatever is there.

## Looked at and left out

- `pbakaus/impeccable` (Apache-2.0): the skill runs a launcher that downloads a platform binary from GitHub releases, and its plugin runs that binary from hooks on every edit and stop. It also sets out to give a site a new look, which our rule "Built from the design" rules out.
- `emilkowalski/skills`: `fix-layout-shift` installs packages with npm and downloads ffmpeg; `review-animations` gives spring and easing values that contradict `better-motion`; the animation builders, `ask-sonner`, `animate-expo`, `write-swift` and `pick-ui-library` are for React, React Native or Swift, or invent motion the boards don't have.
- `jakubkrehel/skills`: `afk` and `upskill` act unattended or across past sessions, `build-design` expects Figma, and `variant` and `explain-interface` explore new designs.
- `mattpocock/skills`: nothing in it is TypeScript-specific any more apart from `migrate-to-shoehorn` (adds a dependency for test casts) and `setup-ts-deep-modules` (in progress, adds dependency-cruiser). The issue-tracker skills (`to-spec`, `to-tickets`, `triage`, `wayfinder`) need a one-off setup this repo doesn't use, and `code-review` and `pr` overlap our reviewer subagents and PR conventions.

Our own skills, edited freely: `reeve-design-system`, `reeve-copy`, `page-from-board`.
