# rhwp engine changes

The bundled document engine is based on [rhwp](https://github.com/edwardkim/rhwp) 0.9.0, MIT licensed; see `public/rhwp/LICENSE`. The source archive was `rhwp-source-0.9.0-amo.zip` (SHA-256 `cb210f0ad6f54fe579cade87fa99fae87c85577dc87c8558e49cf1aa23236eea`). Builds use Rust 1.93.1, wasm-pack 0.15.0, wasm-bindgen 0.2.127 and wasm-opt 117.

Apply these patches at the source root in order:

1. `rhwp-0.9.0-shade-none.patch`
2. `rhwp-0.9.0-note-json.patch`
3. `rhwp-0.9.0-nested-structure.patch`
4. `rhwp-0.9.0-split-zone.patch`
5. `rhwp-0.9.0-note-char-format.patch`
6. `rhwp-0.9.0-transpose.patch`
7. `rhwp-0.9.0-white-view.patch`

Then run `sh scripts/wasm-pack-locked.sh --target web --release --out-dir /absolute/path/to/new-output`. The bundled WASM is split between `public/rhwp/assets/rhwp_bg-CIK5ISoF.part1` and `.part2`. Toolchain and environment differences can alter hashes; re-run the document round-trip and editor tests before replacing it.

The colour sentinel patch distinguishes no shading in saved HWP. Explicit white shading has an experimental, per-document, opt-in view for body text, tables, headers and footers. It defaults off because some older documents encode default white ambiguously; some footnote and text-box text is not supported. Explicit black shading is not resolved. The note patches preserve JSON escaping and add conservative selection formatting for footnotes and endnotes; unsupported complex contents are rejected.

Nested row and column edits reject complex ancestors and targets before mutation. Cell splitting preserves zone coordinates and layer order while returning the result mapping for cursor preservation. The transpose patch preserves copied cell styles, zone layers and dimensions and rejects unsupported or conflicting selections before mutation. Continue testing complex files and actual browser interaction before expanding these policies.

The concatenated bundled WASM SHA-256 is `8cd93ee620858a6070bb1e0ae754e4173e3bb7f9db7bf1d39f9fecdff5649ba6`. The release build includes wasm-opt 117.
