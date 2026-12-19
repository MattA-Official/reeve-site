# warden-config (vendored)

Warden's offline config checks and value edits, built as WebAssembly from the `warden-config-web` crate (Warden ADR 0041). The Configuration tab loads it lazily, so no other page pays for it.

Built from warden commit `7617b5e` (main) with:

```sh
crates/warden-config-web/build.sh ../reeve-site/layers/dashboard/app/wasm/warden-config
```

`warden_config_web_bg.wasm` SHA-256: `1a904dbae6e54023340b8cd0265fdecc6c5b1ad88af1a6a87cb1bfc4b37a9cfa`. The build is reproducible with the same toolchain, so a rebuild at that commit should match.

Rebuild it whenever Warden's config checks change, and update the commit and hash above. Don't edit these files by hand.
