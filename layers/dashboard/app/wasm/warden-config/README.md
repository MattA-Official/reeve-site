# warden-config (vendored)

Warden's offline config checks and value edits, built as WebAssembly from the `warden-config-web` crate (Warden ADR 0041). The Configuration tab loads it lazily, so no other page pays for it.

Built from warden commit `d6d16a5` (warden PR 327) with:

```sh
crates/warden-config-web/build.sh ../reeve-site/layers/dashboard/app/wasm/warden-config
```

`warden_config_web_bg.wasm` SHA-256: `ffd78793d1cba66d51e321997298f9c3f3f2a5a043bb55419e60150a101e042d`. The build is reproducible with the same toolchain, so a rebuild at that commit should match.

Rebuild it whenever Warden's config checks change, and update the commit and hash above. Don't edit these files by hand.
