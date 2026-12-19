# warden-config (vendored)

Warden's offline config checks and value edits, built as WebAssembly from the `warden-config-web` crate (Warden ADR 0041). The Configuration tab loads it lazily, so no other page pays for it.

Built from warden commit `f89d1e0` (main) with:

```sh
crates/warden-config-web/build.sh ../reeve-site/layers/dashboard/app/wasm/warden-config
```

`warden_config_web_bg.wasm` SHA-256: `a7d866f266d5bde6bd02004280b0b07aa7861cc01248fb8a72bc5dfd02529abc`. The build is reproducible with the same toolchain, so a rebuild at that commit should match.

Rebuild it whenever Warden's config checks change, and update the commit and hash above. Don't edit these files by hand.
