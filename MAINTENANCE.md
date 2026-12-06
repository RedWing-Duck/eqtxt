# EQtxt maintenance checklist

The one file to open before any release or upkeep work. If a step here and
a habit disagree, this file wins; update it in the same commit that proves
it wrong.

## Where the version numbers live

There is ONE product version (SemVer). Places it appears, and how each moves:

| Place | How it updates |
| --- | --- |
| `package.json` `"version"` | The source of truth. Bump with `npm version X.Y.Z --no-git-tag-version` (updates `package-lock.json` too). |
| `.deb` version and filename | Read from `package.json` by `scripts/package-eqtxt.mjs`. Never hardcode it there again (that drift is why v0.1.1 exists). |
| Git tag `vX.Y.Z` | Created at release time. Must point at the exact commit the assets are built from. |
| `README.md` Downloads line | Links to the latest release tag; update the tag in the link text and URL each release. |
| `docs/index.html` | The kicker version string, the "Get vX.Y.Z" button, and the release links in the hero and footer all name the current release. |
| `CHANGELOG.md` | Move the Unreleased entries into a new `## [X.Y.Z] - DATE` section; fix the compare links at the bottom. |
| Extension manifest | `versions/2-browser-extension/manifest.json` carries its OWN version (1.0.0), independent of the product version by design. The build copies it into `dist/`. Leave it alone unless the extension itself changes. |

## Release checklist

Build in a clean clone, never in a working clone with uncommitted work in
it. (The v0.1.1 release used a separate clone for exactly this reason.)

1. [ ] Bump the version (table above) and finish the CHANGELOG section.
2. [ ] Commit, tag `vX.Y.Z` at that commit, push both.
3. [ ] `npm ci`, then `npm run typecheck` and `npm test` (baseline at
       v0.1.1: 108 tests, 97 pass, 0 fail; the rest are platform skips).
4. [ ] Run every build: `build`, `build:renderer`, `build:chat`,
       `build:notepad`, `build:extension`, `build:sdk`, `test:sdk-bundle`.
5. [ ] Bundle freshness: a fresh build must leave `versions/1-renderer`,
       `versions/3-chat`, and `docs/demo` unchanged in git status. CI
       enforces this; a dirty result means rebuild and commit the outputs.
6. [ ] If the renderer changed, refresh the demo copies: `docs/demo/` in
       this repo AND the demo on the personal website repo. They drift
       silently otherwise.
7. [ ] Package the five assets (names below). Every zip carries the MIT
       LICENSE inside; the .deb carries `usr/share/doc/eqtxt/copyright`.
8. [ ] Verify the .deb before upload: `dpkg-deb -f` shows the new version.
9. [ ] Create the GitHub release with the assets and the SHA-256
       checksums in the notes. Upload from the laptop with `gh` (the API
       token route gets a 401 from the uploads host; web uploads work).
10. [ ] After upload, verify every asset digest on GitHub matches the
        notes, and re-download one copy of each to hash against them.
11. [ ] Confirm CI is green on the release commit and the Pages build
        completed; fetch the live homepage directly (a cached copy can
        show yesterday's text) and read the version strings there.

Asset names: `eqtxt-X.Y.Z-renderer.zip`, `eqtxt-X.Y.Z-extension.zip`,
`eqtxt-X.Y.Z-website.zip`, `eqtxt-X.Y.Z-windows.zip`,
`eqtxt_X.Y.Z_amd64.deb`.

## Hard rules learned the expensive way

- Never move a published tag. If shipped assets turn out to be wrong
  after a release, cut a new patch release (v0.1.0 to v0.1.1) instead of
  replacing files under the old tag.
- Never ship bundles built from a different commit than the tag. The
  v0.1.0 launch shipped stale renderer and chat bundles because source
  fixes were never rebuilt into them; the CI freshness gate exists
  because of that night.
- The Windows zip reuses `eqtxt.exe` and `WebView2Loader.dll` from the
  Windows build (recipe in `versions/4-document/README.md`). Its `ui/`
  folder comes from `build:notepad` with one rewrite in notepad.html:
  the script tag must read `<script defer src=`, not the module form.
  Compare the built JS filename against the old zip's; identical name
  means identical UI.
- The extension `dist/` folder is not tracked in git. The extension zip
  is built from the working tree, so build it in the release clone, not
  from a checkout that only pulled.
- Run a gitleaks scan over the full history before any release that
  changes the repo's visibility. Clean at v0.1.0.

## Standing upkeep

- CI (`.github/workflows/ci.yml`) runs typecheck, unit tests, all
  builds, the SDK bundle test, and the freshness gate on every push and
  pull request to main. A red run on main is release-blocking.
- The repo homepage field points at https://redwing-duck.github.io/eqtxt/
  and Pages serves from `main` `/docs`. Keep both that way.
- `.github/FUNDING.yml` (ko_fi: redwingedduck) drives the Sponsor button.
- The `feedback` label must exist or the tester feedback issue template
  points at nothing.
- Laptop build environment: node comes from nvm at `~/.config/nvm`
  (prefix shell commands with the nvm source line); `zip` is not
  installed, use Python's zipfile; only ONE Codex job at a time on the
  laptop.
