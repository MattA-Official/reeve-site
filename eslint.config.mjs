// @ts-check
import withNuxt from './.nuxt/eslint.config.mjs'

export default withNuxt(
  {
    // Vendored skills are upstream files; see .claude/skills/VENDORED.md.
    // The config checker is wasm-bindgen output, built from Warden (its README says how).
    ignores: ['.claude/skills/**', 'layers/dashboard/app/wasm/**'],
  },
)
