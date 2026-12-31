# Changelog

[日本語](../../CHANGELOG.md) | English

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). The product version is managed in `AppCore/core/version.js` (it is separate from the `.mlc` file format version, `schemaVersion`, the MOD API version, and external library versions).

## [1.0.0-rc.4] - 2026-12-30
Release candidate extending the MOD API to 1.5.0 (sandboxed MODs, signing, revocable permissions, custom tabs, and more).
Product version set to 1.0.0-rc.4. The `.mlc` format version is unchanged.

### Changed
- The license is now the Motion Loom Source-Available License 1.0 (MLSAL-1.0) (`LICENSE`). Works and exported files belong to their creators. Offering the software as a commercial SaaS is prohibited without prior permission. Clause 4 now states that MODs and frameworks using unofficial APIs, runtime hooks, function extensions or compatibility patches are allowed as long as they do not forge signatures, bypass the sandbox or circumvent permissions.
- Custom shapes registered with `registerShapeType` now appear in the Canvas tab preview and in the HTML export (MOD API 1.5.0). Provide `toHTML` / `toSVG` / `css` / `mount` and the same HTML, CSS and JS run in both the preview and the export. If you provide none of them, what `draw()` paints is shown as an image (it does not move). `toSVG` has the shape's center as its origin (unchanged; the earlier note saying it was for the layer thumbnail was wrong and is fixed). Only the source of `mount` is embedded in the exported page. Sample: `mod-samples/custom_badge`.
- Renamed the product from "WEBAnimationMaker" to "Motion Loom" (page title, welcome screen, the AI system prompt, the default export title, and the docs). The internal `wam` prefix, localStorage keys, the `.mlc` identifier and the GitHub repository name are unchanged (saved works and settings keep working).

### Fixed
- **Loop stopping, cleanup and warnings (in response to a bug report).**
  - The preview's `window` replacement did not pass the run-generation number through, so **old loops kept running after leaving the tab** (a miss in the previous fix). The replacements are now Proxies that forward everything they do not replace (`document.readyState`, `requestAnimationFrame`, `__mlcRunGen`, …) to the real objects.
  - Listeners added with `capture: true` (key input, etc.) were never removed when the preview was rebuilt and piled up. The `capture` value is now remembered and used when removing.
  - "Repeat while/until" now runs **one iteration per frame**. Before, it only yielded every 12 ms, so while a key was held, explosion or velocity commands could run thousands to millions of times per frame. Counted loops (repeat N, for, for each) still finish instantly. A work that used a conditional loop for an instant calculation now takes one frame (about 1/60 s) per iteration.
  - Errors inside `async` code (rejected promises) now show in the status line and the console, and the "when the page is shown" run has the same cleanup.
  - When physics is not running or the target is not found, a warning (console, plus the status line in the preview) is shown once instead of silently doing nothing.
  - **Physics values that point at a group (e.g. "current X position") always returned 0**; fixed (a miss when group support was added).
  - Generated code can now read real `document` properties such as `document.readyState`.
- **Clarified the explosion block**: the object used as the center does not move itself (to push an object, explode around a different one). Stated in the block's tooltip and the physics block reference.
- **The page froze when a standard loop block such as "repeat until" never reached its condition.** The loop ran without ever yielding to the browser. Each iteration now calls a guard that yields to the next frame after 12 ms of continuous running (counted loops still finish instantly). Key input and physics keep working inside the loop; closing or rebuilding the preview stops a loop that is still running, and the exported HTML contains the same guard. `tests/loop-freeze.mjs`.

### Added
- Two new blocks: "wait until the next frame" (Time) and "key ◯ was just pressed" (Input; true once at the moment of the press, not while held — "key is pressed" still means held).
- **Groups can now be named.** You enter a name when grouping (default "グループ 1"; cancelling does not group). Rename it from the right-click menu ("Rename group") or by clicking the heading of the properties panel; the name appears in the shape pickers of blocks and physics. Unnamed groups keep the old "グループ N個 (xxxx)" label. Also supported by the MOD API `scene.group(targets, name?)` and by `groups[].name` in the AI scene spec. `tests/group-name.mjs`.
- **The AI can now build the work itself.** From a "scene spec" (JSON) returned by the AI, shapes, groups, physics, materials and blocks are added to the work together. A "Add to work" button appears on the reply; it asks for confirmation, adds everything in one step, and "Undo" removes the shapes and the blocks together. No code is executed — only data is accepted — and unknown blocks, shapes, materials and out-of-range values are rejected before anything is applied (the errors can be sent back to the AI to fix). The list of usable blocks is generated from the block definitions, so new blocks need no prompt edits. `tests/ai-scene.mjs` (12 checks).
- Reworked the AI system prompt: it no longer describes a "2D/3D animation tool" but the current product (shapes, physics, materials, blocks, export), MOD API 1.5, the permission names and a summary of the current work. The maximum output rose from 4096 to 8192 tokens, and the Claude model list gained the Claude 5 family (default claude-sonnet-5-6; any model name can still be typed in the settings).
- **The AI can now be asked to fix errors in its own answers automatically.** Right after a reply arrives, the app checks (locally, without running anything) the scene spec for errors such as nonexistent blocks, and JavaScript for syntax errors; if there are any, it sends them back to the AI for a fix (up to 2 times). It can be turned off under AI settings ("Fix errors in answers automatically"), because each retry uses API credits. Errors after applying, the pre-apply check, or installing as a MOD get a one-click "Ask the AI to fix" button in the chat.
- **MODs written by the AI are now installed isolated (sandboxed) with the minimum permissions.** On "Make MOD", the code is analysed; if it touches no screen, network or `ctx` and uses only sandbox-supported APIs, it is installed as a sandboxed MOD that declares only the permissions it needs (e.g. `shapes.write` alone for adding shapes). The permission list is shown before installing and can be reduced later in the MOD list. Code that cannot be isolated (adding UI, blocks, etc.) shows why, and lets you ask the AI to rewrite it in isolatable form or install it the legacy way with full access. Because API results are Promises in a sandboxed MOD, likely missing `await`s are flagged beforehand, and errors right after install can be sent to the AI. The system prompt now explains how to write sandboxed MODs. MOD API changes are additive (`mlcModGuard.permsForPath`, `mlcModSandbox.supports`). `tests/ai-fix-mod.mjs` (18 tests, 3 engines).
- Physics now works on triangles, polygons, lines, text and groups. Bodies use the real shape (a line is a thin rectangle with its stroke width; a group is the convex hull of all its members), so they fall, stack and break. Setting physics on one member of a group applies it to the whole group, and groups appear as targets of the physics blocks. Material textures are still shown only on rectangles and circles. The save format is unchanged.
- Added custom tabs `api.tabs` to the MOD API (`register` / `unregister` / `open` / `getActive` / `list` / `onChange` / `getContainer`), the `tabChange` event and the `tabs` permission. Sample: `mod-samples/tab_notes`.
- MOD API hardening and additions:
  - **Sandbox MODs** (`"isolation": "sandbox"` in `mod.json`): run isolated from the app's screen, storage and network (a Worker inside an iframe). Network access is blocked by CSP and an endless loop is stopped after 5 seconds. API calls go through an allow-list and the permission check.
  - **Permissions can be revoked later**: switch permissions off one by one from "Permissions" in the MOD list (legacy MODs without declared permissions can be restricted too).
  - **Undo/Redo for MOD data**: changes to `api.data` can be undone (grouped with shape changes by `scene.transaction`; opt out with `{ undo: false }`). Added the `dataChange` event.
  - **Checksum, signatures and updates**: at install time the ZIP's SHA-256, the signature (ECDSA P-256 + SHA-256) and what the update means (newer version, downgrade, changed key) are shown. `updateUrl` in `mod.json` and "Check for updates". Signing tool `tools/mod-sign.mjs`.
  - **Loop protection for MOD blocks**: a watchdog is inserted into `while` / `for` in the code blocks generate, and stops loops that keep running for 3 seconds or more (in preview and in exported HTML).
- Added `api.settings` (declare a MOD's setting items and edit them from the "Settings" button in the MOD list; saved in the browser) and `api.dialog` (`alert` / `confirm` / `prompt` / `form`; permission `ui`) to the MOD API (MOD API 1.3.0).
- The name `AnimationApp` inside a MOD's code is now fixed to that MOD's gateway, so permissions, logging and error isolation also apply after a `setTimeout` or an `await`.
- Added the MOD API type definitions `docs/mod-api.d.ts` (completion and type checking in the editor).
- MOD API hardening: a MOD that declares permissions cannot overwrite the app's API; a read-only MOD (`shapes.read` only) receives copies of results and events; failing `async` callbacks and calls slower than 250 ms are counted as errors and stop the MOD if they continue; `api.log` is limited to 100 entries per second; at install time the MOD `id` (letters, digits and `_-.`, up to 64 characters), ZIP size (30 MB), file count (500) and unpacked size (80 MB) are checked.
- Added `api.blocks` to the MOD API, an extension of the coding blocks (custom categories; action / value / condition / event blocks and custom JS generation. Works in exported HTML too. Includes syntax checking, error isolation, and keeping blocks even when the MOD is not installed).
- Added optional `apiVersion` / `permissions` / `dependencies` to a MOD's `mod.json`. This brings permission confirmation and runtime restrictions, id namespaces, per-MOD error isolation and automatic stopping, a MOD-specific log (`api.log`, "Log" in the MOD list), load order of dependent MODs, and a warning on uninstall. Existing MODs that do not declare `permissions` keep working as before. These are restrictions at the entrance of the MOD API, not safe isolation (a sandbox).
- Added to the MOD API: lifecycle events `api.on / off / once` (project new / save / load, shape add / change / delete, selection, preview, export, MOD enable / disable), MOD-specific data `api.data` (stored in the `.mlc` `modData`; supports migration and preservation when the MOD is not installed), and `api.scene.transaction` for bulk shape / layer operations grouped into a single Undo. Existing APIs and existing .mlc files are unchanged.
- Added `api.physics` to the MOD API (physics control, reading, and event subscription). Existing APIs are unchanged. See docs/MOD_API_REFERENCE.md for details.
- Added the triggers "When the mouse pointer touches ○" and "When ○ touches △" (the motion runs once at the moment the pointer or shape touches; it runs once more if they separate and touch again).

- Physics block "Set how ○ moves to ..." (free / no rotation / horizontal only / vertical only / spin in place only). "Reset to initial state" returns it to free.
- Input blocks (new category "Input"): mouse button is pressed / ○ key is pressed / pointer is over ○ / ○ is touching △ (all yes/no), mouse X coordinate and Y coordinate (numbers). They can be combined with "if", "and/or", and "compare".

### Fixed
- Click hit-testing on the Design screen used "bounding rectangle + 6px" for all shapes, so circles and triangles could be selected outside their corners, and rotated shapes outside their outline. It now matches the actual shape (ellipse for circles, rotated rectangles, triangles and polygons, distance from the line for lines), and the margin is 4px.

## [1.0.0-rc.3] - 2026-12-28
A release candidate that adopts the physics, material, and destruction systems as official features.

### Added
- Rebuilt the **Materials and Physics dialog** (three sections: material, physical properties, destruction properties; thumbnails, preview, slider + numeric input, multiple selection, reset to defaults).
- **16 materials + original fill** (added concrete, brick, plastic, ceramic, paper, carbon, marble, gold, copper, and styrofoam). Patterns are generated automatically and always reproduce the same result from material + seed.
- **Destruction and durability**: durability stages 100→80→60→40→20→0% (cracks → chips → full break), per-material crack shapes and fragments, repair, on/off for cracks, chips, and automatic destruction, and fragment amount, lifetime, and strength.
- **Ropes and springs**: rope thickness and color, spring stiffness and damping, cutting at a specified position, reconnecting, automatic detachment when the other end breaks, and a count limit (24).
- **25 new physics blocks**: 9 events (broke, chipped, cracked, repaired, durability at or below ~%, rope cut, collided with a specific target, grabbed, released), 15 actions (change material / mass / density / friction / bounce, durability, heal, partial break, force, torque, angular velocity, pause / resume, rope / spring adjustment), and 15 values (durability, mass, speed, angle, etc.). The toolbox is organized into 6 categories. Existing block IDs are unchanged.
- **Samples grew from 25 to 42 works** (three categories: physics, materials, destruction effects).
- Documentation: PHYSICS_GUIDE / MATERIAL_GUIDE / DESTRUCTION_GUIDE / PHYSICS_BLOCKLY_REFERENCE / PHYSICS_PERFORMANCE.
- Tests: rc3-blocks (11), rc3-rope (7), rc3-save (5), rc3-samples (10), phys-lab (23), phys-perf.

### Fixed
- Fast bodies tunneling through thin walls and floors (steps are now subdivided automatically).
- The hit area of rounded rectangles ignored the rounded corners (corner radii of 8px or more are now reflected as chamfers).
- Sleeping dominoes and similar objects were not woken by slowly leaning bodies and stopped partway.
- The physics world was rebuilt several times right after opening the preview.
- The `rope-fracture` test failed intermittently on WebKit/Firefox (a measurement-side problem: it measured using the bounding box of a rotated box. The strictness of the check was not changed).
- In exported HTML, the image of the same material was duplicated once per shape (about 1MB→about 0.2MB at 100 bodies).
- "Durability at or below ~%" did not fire again after repair.

### Changed
- Product version set to 1.0.0-rc.3. The `.mlc` format version is unchanged (older works open as-is).
- Preview seek bar: physics cannot be rewound, so moving the bar pauses physics (noted in the thumb's description).

## [1.0.0-rc.2] - 2026-12-22
The final release candidate before the official release (1.0.0).

### Added
- Sample works grew from 10 to **25** (UI parts, websites, animation effects, scrolling). The list gained search, difficulty/category filters, and a "Recommended" tag for beginners. Work contents and thumbnails are lazy-loaded (startup script 274KB→15KB).
- **AI code safety mechanisms**: Worker trial runs on apply, preview, and load (infinite loops are force-terminated), monitoring during execution with automatic stopping of only the problem shapes (recorded in the `.mlc`), "AI code stop mode" after abnormal termination, `?noai=1`, a pause from the ❓ menu, and automatic backup before applying.
- **Shared tooltips** (name + the shortcut that actually exists; Mac/Windows notation switches automatically, and tooltips do not overflow the screen).
- Close button, Enter-to-confirm, and `mlcPrompt` in the shared dialogs. All browser-standard dialogs in MOD management, security warnings, and AI / file / layer operations were moved to the shared design.
- MOD enable/disable toggle. In safe mode (`?nomods=1`), MODs remain in the list as "Stopped" and can be deleted.
- About screen, centralized product version management (`core/version.js`), and `CHANGELOG.md`.
- Documentation: Quick Start, User Manual, Known Issues, and Compatibility & Performance reports. 8 screenshots in the README.
- Tests: added compatibility (`compat.mjs`), real-browser Chrome check (`real-browser.mjs`), performance (`perf.mjs`), and regression tests for real MODs, AI freeze protection, tooltips, etc. (37 items in total × 3 engines).

### Fixed
- Opening a legacy-format work (motion only, no Blockly) made the motion disappear.
- A work was treated as "unsaved" right after loading or creating it.
- In WebKit, Backspace outside an input field acted as "Back" and closed the page being worked on.
- When the window was narrow, Help, the unsaved indicator, and the work name got hidden in the toolbar's "⋯" and became unusable.
- The outer frame of the MOD list kept the old style and doubled up with the shared dialog.

### Changed
- Unified the product name to "WEBAnimationMaker" (page title, the AI system prompt, and the default export title). The `.mlc` field `app: 'Magic Paint'` is an internal identifier for legacy file compatibility and is unchanged.
- Unified on the shared dialogs, no longer using the browser-standard `confirm/alert/prompt`.

## [1.0.0-rc.1] - 2026-12-21
- Bug fixes (previous work remaining on new, handling of corrupted files, motion missing in exports, shapes disappearing with keyboard operations, and more), protection of unsaved data, a welcome screen, a tutorial, 10 samples, UI unification, MOD failure rollback and safe mode, and 33 regression test items. See `docs/RELEASE_READINESS.md` for details.
