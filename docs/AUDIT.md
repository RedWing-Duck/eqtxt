# Development audit

- Initial shell did not expose node/npm. Located the existing nvm Node 24.22.2 and used its bin directory without global changes.
- Initial npm install failed EROFS on the global npm cache. Retried using project-local `.npm-cache`.
- Default peer resolution fetched unrelated optional test packages; cancelled that install and used `--legacy-peer-deps` and bounded fetch retries with IPv4 preference. No application peer dependency was intentionally used.
- Build/test attempts before dependency installation completed reported missing tsc/tsx. These are setup failures, not passing checks; final checks are recorded in PHASE_0_REPORT.md.
- Production build first failed TS2882 on the CSS side-effect import; added Vite client declarations. Build then passed.
- Initial Playwright launch failed before loading the app (`chrome_crashpad_handler: --database is required`); supplied writable project-local XDG config/cache directories.
- Computer-use input calls were rejected by the never-approval policy. Read-only Firefox screenshot confirmed the initial application layout; shell launch and project-local Playwright provide the safe verification path.
- Browser tests initially used ambiguous status selectors (MathLive also has live status regions); scoped application feedback to its p[role=status].
- A Vite reload during source editing disturbed one run; repeated on unchanged files.
- MathLive focus hands off to its keyboard sink on an animation frame. Waiting for actual focused state fixed input timing; real keyboard events then edited the stored expression.
- Replaced the transferred fraction by typing 3/4. MathLive returns `\frac34` after this real edit, so the strict expectation was corrected to the observed supported serialization. Original Chat A source remained `\frac{1}{2}`.
- Widened math runs after screenshot review showed long corpus equations were clipped in narrow desktop fields.
- Added a raw read-only source field so source is available without JSON string escaping, alongside metadata.
- A temporary execution-session Vite server ended with SIGTERM during a run. Restarted in a named XFCE terminal through the existing terminal service; final HTTP check returns 200.
- Final unit suite: 6 passed, 0 failed. Final browser suite: 2 passed, 0 failed. Production build passed with a MathLive bundle-size advisory.
