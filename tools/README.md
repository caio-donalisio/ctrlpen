# tools/ — dev-time asset generators

Scripts that produce committed assets: the app name, the example page and the Hershey font data. **End users never run these** — the committed artifacts are all the
app needs.

## App name (`src/ui/wordmark.ts`)

`node tools/gen_wordmark.mjs` draws the name with the app's own script font. Run it after
`npm run build:wasm`.

## Example page (`public/example.kgz`)

`tools/gen_example.py` draws the page that `?example` opens (`src/store/example.ts`), in a running copy of the app.
The commands are at the top of the script.

## Hershey fonts (`crate/fonts/hershey.json`)

`gen_hershey.py` regenerates the single-stroke font data from the public-domain Hershey JHF
sources, with each glyph's **true horizontal advance** (JHF right − left) as `a`:

```sh
git clone --depth 1 https://github.com/kamalmostafa/hershey-fonts /tmp/hershey-fonts
python3 tools/gen_hershey.py /tmp/hershey-fonts/hershey-fonts
```

Stdlib-only. The script self-checks against the existing json (stroke `d`-strings must match
exactly) so a JHF parsing bug can't silently reshape the glyphs.

## Releases (`release/`)

`node tools/package.mjs` builds the ZIP after `npm run build`. `tools/setup.iss` wraps it into the setup file with
Inno Setup, on Windows, and `tools/test-setup.ps1` tries that file: run it only on a clean machine. `tools/test-linux.sh` does the same for the
Linux download. CI does all of it. To publish one, set the version
in `package.json`, commit, and push the tag `v<version>`: `.github/workflows/release.yml` does the rest. A
version with a dash, such as `0.2.0-beta.1`, becomes a pre-release.
