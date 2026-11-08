# Phase 3.5 — Mathematical context-menu refinement

**Final verdict: VERIFIED on Firefox ESR/X11, with the documented touch and Chromium limitations below.**

Demo: **http://127.0.0.1:5173/chat**. Original development laboratory and Format Lab remain at **http://127.0.0.1:5173/**. This refinement stops at Phase 3.5; no Phase 4 work was added.

## Scope and baseline

Started from approved commit `8792d7b`; created `checkpoint-phase3-5-before-context-menu` and branch `phase3-5-context-menu`. Inspected installed MathLive **0.111.4**, its public declarations, implementation behavior and current official documentation. Before changes, **50 unit tests** and the existing Firefox genuine OS clipboard scenario passed; the before screenshots and logs are retained in `docs/evidence/phase3-5-context-menu/`.

The canonical model, SDK, adapters, clipboard serialization/validation, shared MathLive editor factory, sent renderer, message storage and original lab implementation are unchanged. Chat layout and Send behavior are unchanged. Only chat-specific field configuration/styles, an outer-toolbar touch fallback, selected-equation keyboard-copy routing, tests and documentation were refined. No dependency was added or library source modified.

## Public MathLive APIs and supported hooks

- `.composer math-field::part(virtual-keyboard-toggle)` and `::part(menu-toggle)` use `display: none`. These supported shadow parts hide both controls without disabling editing, the menu, or the virtual keyboard. [Customization](https://mathlive.io/mathfield/guides/customizing/#mathfield-parts), [virtual-keyboard visibility](https://mathlive.io/mathlive/guides/virtual-keyboard/).
- `mf.menuItems` configures **MathLive's own menu** after the public `mount` event. Version 0.111.4 throws if this property is accessed before mounting. Existing default declarations are reused rather than mutated. The built-in matrix chooser remains intact; remaining default actions live under More mathematical tools. [Menu API](https://mathlive.io/mathfield/guides/menu/).
- `mf.executeCommand(['insert', template, {selectionMode: 'placeholder'}])` performs fraction/root insertion. `#0` uses the actual mathematical selection and `#?` supplies MathLive placeholders. Native `moveToSuperscript` / `moveToSubscript` commands handle scripts at the current mathematical position. No custom mathematical editing engine is introduced. [Editing commands](https://mathlive.io/mathfield/guides/commands/).
- `mf.showMenu({location, modifiers})` opens the same native menu for keyboard/touch fallback, anchored to the field bounds. This avoids depending on caret geometry that may still be awaiting paint immediately after editing. Native right-click remains MathLive's implementation. [Public API reference](https://mathlive.io/mathfield/api/).
- `mf.executeCommand('toggleVirtualKeyboard')` and `window.mathVirtualKeyboard.visible` provide dynamic Show/Hide math keyboard behavior. The existing manual keyboard policy remains enabled.
- Existing supported `getValue()`, `selection`, `selectionIsCollapsed`, `lastOffset`, focus and native insertion commands are retained. No removed expression API, MathJSON shortcut or Compute Engine dependency was introduced.

Implementation: `src/single-chat/math-tools.ts`, small chat composer/toolbar integration and scoped CSS. Public menu item types are inferred from `MathfieldElement['menuItems']`; installed declarations do not export a top-level MenuItem type. Production code does not query private shadow DOM or modify node_modules.

## Interaction and accessibility

Both persistent buttons are absent inside editable equations. Unfocused fields have transparent backgrounds/borders; focused fields retain a subtle border and a visible keyboard-focus outline. Left-click editing, mathematical caret navigation and the existing Insert Equation control remain available.

The native context menu offers fraction, square root, exponent, subscript, native matrix insertion, virtual keyboard show/hide, structured Copy equation and the remaining MathLive tools. Caret/selection remains owned by MathLive. Tested insertion wraps the selected numerator, and a separate keyboard case inserts a root between `a` and `+b` without changing the surrounding content.

In this installed build, the documented keyboard/long-press routes were not consistently wired or reliable in tests. A **field-scoped** key listener bridges Shift+F10 and the Context Menu key to the public native menu API; it skips IME composition. Existing Alt+Space behavior is retained. No application-wide contextmenu suppression was added. Ordinary prose right-click is uncanceled and opens no mathematical menu.

Native long-press remains available but was unsuccessful in Chromium touch emulation. For touch/hybrid devices advertising a coarse pointer, the existing outer composer toolbar now exposes a **Math tools** fallback. Select an equation, then tap it to open the same menu. It is disabled when no equations exist and does not add persistent buttons inside formulas. Emulated touch verified menu access, virtual-keyboard opening and 390px layout without horizontal overflow. **No physical Android/iOS test is claimed.**

Copy equation uses the existing structured clipboard writer. An explicit selected-equation Ctrl+C/Command+C also routes through that writer because MathLive can otherwise bypass DOM copy events with its own plain-format export. Native prose copy remains untouched. More mathematical tools retains MathLive's explicitly named format exports; those are not mislabeled as native MathBridge transfer. Clipboard security/user-gesture constraints remain in force.

## Actual Firefox interaction and genuine clipboard evidence

**Firefox ESR 140.15.0**, headed under X11. This was automated interaction with the actual webpage using trusted BiDi pointer/keyboard actions, not a human manual session or a synthetic contextmenu event.

The new `tests/firefox-context-menu.mjs` scenario:

1. Inserted a visual fraction and verified both shadow parts computed to `display: none`.
2. Left-clicked the rendered numerator, used Backspace and typed 3, obtaining `\frac32` while denominator 2 remained intact.
3. Selected that numerator and right-clicked it. Confirmed the native menu and exact unchanged MathLive selection, then chose Insert square root. Canonical source became `\frac{\sqrt3}{2}`.
4. Left-clicked inside the inserted root and changed 3 to 5, producing `\frac{\sqrt5}{2}`.
5. Opened the menu through Shift+F10, showed the real virtual keyboard, reopened the menu and hid it.
6. Chose Copy equation and independently checked **xclip text/html** for the validated native carrier and **text/plain** for the exact delimited mathematical source.
7. Returned to prose and right-clicked it. Asserted defaultPrevented=false and no mathematical menu.
8. Sent the mixed message, verified zero editable math-fields in history, clicked message Copy and independently inspected the OS clipboard.
9. Used trusted Ctrl+V in the composer. Verified visual editable mathematics, correct prose/math ordering, exact source/metadata, new identifiers, and native recovery from text/html.
10. Left-clicked the recovered numerator and changed it again. Canonical source changed while the sent message snapshot remained exactly unchanged.

Evidence: `firefox-context-menu.json`, `firefox-context-menu-run.txt` and fresh screenshots in `docs/evidence/phase3-5-context-menu/`. JSON includes original/restored canonical messages, later edited source, MIME recovery/fidelity report and xclip text. HTML + plain text were used; optional custom MIME is not required in Firefox. No application memory channel, storage, message-ID lookup or mocked clipboard transported the message.

The **original Phase 3.5 Firefox scenario also passed**, including the two-equation/four-run message, actual OS Copy/Ctrl+V, selected-equation Ctrl+C, independent resend, native prose selection and whole rendered-equation selection. Its exact xclip/source assertions are retained. Test changes only await clipboard success feedback and actual composer readiness instead of an intermittently aborted navigation-complete acknowledgment.

## Actual checks

| Command/check | Result |
|---|---|
| `npm run typecheck` | Passed |
| `npm test` | **50 passed, 0 failed** |
| `npm run test:conformance` | **10 passed**, included in the 50 |
| `npm run build` | Passed; existing optional large-chunk warning remains |
| `npm run build:sdk` | Passed; independent SDK graph guard retained |
| `npm run test:sdk-bundle`, `npm run example:sdk` | Executed successfully |
| Playwright core lab + Format Lab + single chat + context-menu specs | **15 passed**: 2 core, 3 Format Lab, 5 chat, 5 context-menu scenarios |
| `npm run test:firefox-context-menu` | **VERIFIED actual headed interaction and X11 clipboard** |
| `npm run test:firefox-chat` | **VERIFIED original genuine clipboard regression** |

Browser commands used project-local Chromium **153.0.8010.12 headless**, existing Playwright 1.64.1 and one worker:

```
MATHBRIDGE_CHROMIUM=$PWD/.browsers/chromium-1243/chrome-linux64/chrome \
MATHBRIDGE_EVIDENCE_DIR=docs/evidence/phase3-5-context-menu PLAYWRIGHT_BROWSERS_PATH=.browsers \
npm run smoke -- tests/browser.spec.ts tests/format-lab.spec.ts tests/single-chat.spec.ts tests/context-menu.spec.ts

MATHBRIDGE_EVIDENCE_DIR=docs/evidence/phase3-5-context-menu npm run test:firefox-context-menu
MATHBRIDGE_EVIDENCE_DIR=docs/evidence/phase3-5-context-menu npm run test:firefox-chat
```

The Firefox commands launch an isolated project-local profile using `scripts/test-firefox-chat.sh`, require the running Vite server/DISPLAY/Firefox/xclip, overwrite the real clipboard, and clean up their own browser/profile. The runner accepts a test entry while retaining the original default. Browser headless clipboard checks, synthetic negative/IME events and the existing mocked denied-write test are **not** counted as OS transport proof.

New targeted browser cases verify hidden parts, right-click availability, selection preservation, insertion at the intended caret, Shift+F10/Context Menu access, keyboard toggle, uncanceled prose contextmenu, touch fallback, fraction/script insertion and the native 2×2 matrix chooser with four editable placeholders.

## Before/after visual evidence

- [Before: approved composer with both controls](docs/evidence/phase3-5-context-menu/before/firefox-chat-composed.png)
- [After: same two-expression composition, controls hidden](docs/evidence/phase3-5-context-menu/firefox-chat-composed.png)
- [Native right-click menu](docs/evidence/phase3-5-context-menu/native-context-menu.png)
- [Virtual keyboard opened through the menu](docs/evidence/phase3-5-context-menu/virtual-keyboard-from-menu.png)
- [Recovered visual editable math and immutable sent content](docs/evidence/phase3-5-context-menu/recovered-editable-math.png)
- [Emulated-touch native-menu fallback](docs/evidence/phase3-5-context-menu/context-menu-emulated-touch.png)

Fresh screenshots and canonical data were inspected. They show the mathematical fraction/root, native menu and clean inline presentation; appearance is not treated as a proof of mathematical equivalence.

## Failures, repairs and limits

- Inspection/tests exposed missing/reliably unavailable native keyboard and long-press routes despite general documentation. Added a small scoped public-API keyboard bridge and touch-only fallback, preserving the native menu engine and all insertion commands.
- The full regression exposed selected Ctrl+C returning MathLive's `$$ ... $$` export after the persistent controls were hidden. Fixed the integration by reusing the existing rich writer for explicit math selections; the original independent xclip assertion now passes. Serialization and import priority were not altered.
- Native menu actions run after a short built-in selection animation. Tests now await the actual document/menu state. Firefox menu queries traverse open shadow roots; matrix tests use its accessible dimension labels. Subscript source correctly serializes as `x_{i}`. These are test/serialization observations, not semantic-equivalence claims.
- Firefox occasionally aborted navigation-complete acknowledgment during fresh-tab startup. The harness now requests navigation and waits for the actual composer; all UI, source, metadata and OS clipboard assertions remain mandatory.
- Early failure logs are retained, including initial keyboard/touch test results and the selected-copy regression. Final logs and JSON verdicts supersede those attempts; no contradictory OS assertion was ignored.

Headed Chromium remains the previously documented workstation startup limitation. Its clipboard test definitions were preserved; this refinement does not claim their OS transport was rerun successfully. Firefox supplies the functioning required route. Physical touch devices and external-application editability are untested. Native long-press reliability is not claimed; use the touch fallback. Existing per-tab persistence, bounded undo and partial-selection limits remain as documented for Phase 3.5.

The application remains local, the approved lab and single-chat experience are preserved, and no additional conversion formats or Phase 4 work were introduced.

Handoff server: the **MathBridge development server** XFCE terminal, bound only to 127.0.0.1:5173. Stop with Ctrl+C there and restart with `./scripts/dev.sh`. Both lab and chat endpoints returned HTTP 200 at handoff.
