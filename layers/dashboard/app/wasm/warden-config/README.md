# warden-config (vendored)

Warden's offline config checks and value edits, built as WebAssembly from the `warden-config-web` crate (Warden ADR 0041). The Configuration tab loads it lazily, so no other page pays for it.

Built from warden commit `3e2735c` with:

```sh
crates/warden-config-web/build.sh ../reeve-site/layers/dashboard/app/wasm/warden-config
```

`warden_config_web_bg.wasm` SHA-256: `7150b0181ab8687eec03bc4190f055ae2a52b0fa7add1f17ade7968130ae443e`. The build is reproducible with the same toolchain, so a rebuild at that commit should match.

Rebuild it whenever Warden's config checks change, and update the commit and hash above. Don't edit these files by hand.
