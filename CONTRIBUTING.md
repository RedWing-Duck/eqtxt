# Contributing to EQtxt

EQtxt is a one-person project in its first tester release, and useful
reports and patches are welcome. This guide covers the working basics.

## Reporting a problem

Use the GitHub issue templates: one for bug reports, one for tester
feedback. Say which of the four versions you were using (renderer,
browser extension, website harness, document editor), what you did, what
you expected, and what happened instead. For the document editor, the
smallest file that still shows the problem is the most helpful thing you
can attach.

## Running the project

You need Node.js 24 and npm.

```sh
npm ci
npm run dev -- --port 5173
```

The dev server serves the whole tree. The root page is the Dev Bench,
the two-chat lab where the structured clipboard format was worked out.
The other products open at their own paths on the same server:
`versions/1-renderer/example.html` for the renderer,
`versions/3-chat/` for the chat harness, and `notepad.html` for the
document editor.

## Checks

Before sending a change, run what CI runs:

```sh
npm run typecheck
npm test
npm run build
npm run build:renderer
npm run build:chat
npm run build:notepad
npm run build:extension
npm run build:sdk
npm run test:sdk-bundle
```

GitHub Actions runs the same list on every push and pull request.

## The bundle rule

The shipped bundles are committed to this repository on purpose, so a
release never depends on someone remembering to build. If your change
touches source that feeds a bundle, rebuild and commit the output in the
same change:

- Renderer changes: `npm run build:renderer`, and commit
  `versions/1-renderer/eqtxt-renderer.iife.js` and
  `versions/1-renderer/eqtxt-renderer.css`.
- Chat changes: `npm run build:chat`, and commit the matching files under
  `versions/3-chat/`.
- The homepage demo under `docs/demo/` carries copies of the renderer
  bundle and fonts; refresh them from `versions/1-renderer/` when the
  renderer changes.

CI fails the run when a committed bundle differs from a fresh build, so
a stale bundle cannot slip through quietly.

## Pull requests

Send pull requests against `main`, one focused change per request, with
the checks above passing. Describe what the change does and how you
verified it.

## License

EQtxt is dual-licensed: AGPLv3 for open use, with a commercial license available from the author (see LICENSING.md). Contributions are accepted under the AGPLv3, and by contributing you agree that your contribution may also be offered under the project's commercial license.
