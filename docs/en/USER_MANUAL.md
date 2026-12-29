# User Manual

[日本語](../USER_MANUAL.md) | English

## 1. Screen layout
Tabs at the top: **Design (デザイン)** (layout and editing) / **Coding (コーディング)** (blocks) / **Text Editor (テキストエディタ)** (edit JS directly) / **Canvas (キャンバス)** (live DOM preview). The ❓ button at the top right opens the tutorial, samples, shortcuts, version info, and the AI-code pause option. When the window is narrow, some buttons collapse into the "⋯" menu at the right edge.

Hover over a button (or focus it with Tab) to see its name and shortcut (⌘ on Mac, Ctrl on Windows).

## 2. Design
Shapes (rectangle, circle, triangle, polygon, line), text, images, and pen / brush / eraser. Drag to move, resize, and rotate; multi-select, group, and use layers (show/hide, lock, folders). The canvas size can be set when creating a new project, or changed with the numeric fields below the canvas, and can be undone. Dragging the bottom edge of the canvas makes a taller (vertically scrolling) page.

## 3. Coding (adding motion)
Blocks work as "trigger (when) → action (what to do)". Triggers include click, hover, enters the screen, page opens, scroll-linked, every N seconds, key input, and more. Actions include scale, move, rotate, opacity, tint, glow, flip, appear/exit, and continuous motions. Branches, loops, variables, wait, and scroll-move are also available. If the same kind of motion is set for the same shape in two places, a warning appears (only the later one takes effect).

### 3.5 Physics, materials, and destruction
- Select a shape and open "Material & Physics (素材と物理演算)" to set its material (16 types), physical properties, and destruction properties. If several shapes are selected, only the items you touched are applied to all of them.
- Moving, breaking, and roping things together is done from these Coding-tab categories: "Physics (物理演算)", "Physics Events (物理イベント)", "Material (マテリアル)", "Destruction & Durability (破壊・耐久力)", "Rope & Spring (ロープ・バネ)", and "Physics Info (物理情報)".
- "Set movement of X to … (〇の動き方を〜にする)" can restrict an object to: left/right only, up/down only, no rotation, or spin in place only.
- The "Input (入力)" blocks (mouse is pressed, key is pressed, pointer is over X, X is touching Y, mouse coordinates) can be placed in an "if (もし)" block to branch on user input.
- The "N rules (◯件のルール)" counter on the Coding tab is the number of trigger (hat) blocks (physics-only projects are counted too).
- Physics cannot be rewound. Moving the preview seek bar pauses physics; use "Restart (最初から)" to rebuild the simulation.
- For details, see the [Physics Guide](PHYSICS_GUIDE.md), [Material Guide](MATERIAL_GUIDE.md), and [Destruction & Durability Guide](DESTRUCTION_GUIDE.md).

## 4. Export and saving
| Action | Description |
|---|---|
| Save / Open | `.mlc` files. Older-format files can also be opened. If a file is corrupted, an error is shown and your current project is kept. |
| Export HTML | A single HTML file with CSS/JS included. Works without a server. |
| Check in a new tab | Opens the same HTML as the export, right away. |
| Export PNG | Renders the canvas as an image. |
| Autosave and recovery | Only when there are changes, a backup is kept in the browser (localStorage), and restoring it is offered on next launch. |
| Unsaved-changes protection | Asks for confirmation on New, Open, opening a sample, and closing the tab. |

### What the exported HTML contains
- The program for the motion (the converted blocks plus small helper functions such as `mlcSet` / `mlcReset` / `mlcWait` / `wamGet`) is **entirely embedded in the HTML.** No separate files are needed.
- Only projects that use physics also embed the physics engine (Matter.js, with its MIT license notice) and the physics runtime (`wamPhysics`). Projects without physics do not include them.
- Material textures are embedded once, as an image.
- Projects that use no blocks do not include the helper functions either.

## 5. Shortcut list
(On macOS, use ⌘ instead of Ctrl.)

| Key | Function |
|---|---|
| V / R / C / T / P / L / E | Select / Rectangle / Circle / Triangle / Polygon / Line / Eraser |
| Ctrl+Z / Ctrl+Shift+Z | Undo / Redo |
| Ctrl+C / Ctrl+V / Ctrl+D | Copy / Paste / Duplicate |
| Ctrl+Shift+C | Copy the selected image to the clipboard |
| Ctrl+G / Ctrl+U | Group / Ungroup |
| Ctrl+] / Ctrl+[ | Bring forward / Send backward |
| Ctrl+S | Save (from any screen) |
| Ctrl+P | Preview in a new tab |
| Ctrl+K | Command palette |
| Ctrl+B / Ctrl+I | Grid / Eyedropper |
| Delete / Backspace | Delete the selected shapes (Design screen only) |
| Esc | Deselect / close dialog (shapes are not deleted) |
| ? | Show the shortcut list |

## 6. Using the AI feature, and cautions
1. In the toolbar, open "AI" > the gear icon and register a provider (OpenAI / Gemini / Claude / Grok) and an API key.
2. Describe the motion you want in Japanese (Ctrl+Enter). Check the generated code in **Preview**, then **Apply** it.
3. Caution: API keys are stored in plain text in the browser (localStorage). Do not use this on a shared computer, and delete the key when you are done. Generated code may contain mistakes. Code containing words that suggest external communication or data storage triggers a confirmation before it runs.
4. Safety measures: before applying, the code is trial-run in a separate thread, and code with infinite loops or excessive load is not run. An autosave is also made just before applying. A shape whose code keeps being heavy or erroring at runtime is stopped automatically, and this is recorded in the file. After an abnormal termination, the next launch starts in "AI code stopped mode" (cleared with "Resume AI code (AIコードを再開)" in the banner). You can also launch stopped with `?noai=1`, or pause from the ❓ menu.
5. Limitation: infinite loops that the trial run cannot detect (for example, loops that only start with runtime values) cannot be prevented ([Known Issues](KNOWN_ISSUES.md)).

## 7. Installing and managing MODs
In the toolbar, choose "MOD" > "Install MOD (MODをインストール)", select a ZIP, review the warnings, and install. From the MOD list you can **Disable / Enable** (reloads the page) and **Uninstall**. A MOD that fails is automatically rolled back, and the app keeps running. If you open a project that needs a MOD without that MOD installed, the project loads but a warning is shown. For developers: [MOD_DEVELOPMENT_GUIDE](MOD_DEVELOPMENT_GUIDE.md) / [MOD_API_REFERENCE](MOD_API_REFERENCE.md) / [MOD_SDK](MOD_SDK.md).

## 8. Safe mode
| URL | Effect |
|---|---|
| `index.html?nomods=1` | Does not run MODs. The MOD list shows "Stopped in safe mode (セーフモードで停止中)", and MODs can be deleted. |
| `index.html?noai=1` | Does not run AI code. |

Automatic: the launch after an abnormal termination during AI code execution starts in AI code stopped mode.

## 9. Supported browsers and environment
- The latest versions of Chrome / Edge / Firefox / Safari, with JavaScript, localStorage, and IndexedDB enabled.
- Automated tests: Chromium, WebKit, and Firefox (Playwright). Real-device checks: Google Chrome and Firefox (startup screen only). **Edge is untested.** Real Safari was checked visually by the user (no detailed record; see [RELEASE_READINESS](../RELEASE_READINESS.md) (Japanese)).
- **Things that need an internet connection**: loading Blockly, GSAP, Monaco, JSZip, icons, and web fonts (CDN); the AI feature; and Three.js/Cannon-based MODs. Without a connection, the Coding screen shows a notice instead. Design, saving, and already-exported HTML (except for loading GSAP) work offline.

## 10. FAQ
**Q. Delete does not remove a shape.** Check that a shape is selected on the Design screen. On the Coding and Canvas screens it is disabled to prevent accidents.

**Q. Did Esc delete something?** Esc only deselects. Use Delete to remove shapes.

**Q. The ● stays after saving.** Making changes after saving shows it again. Press ⌘S.

**Q. A block value changes from 1.25 to 1.3.** Blockly's input field uses 0.1 steps.

**Q. I cannot nest a group inside a group.** This is not supported at present.

**Q. How do I publish an exported HTML file?** It is a single HTML file, so just place it on a server (GSAP is loaded from a CDN).

## 11. Troubleshooting
| Symptom | Fix |
|---|---|
| Does not start / cannot operate | Open with `?nomods=1` and `?noai=1`. Delete the offending MOD from the MOD list. |
| Project broken / lost | Restore it from the "Restore?" prompt at startup. If a file is corrupted, an error is shown and your current project is kept. |
| Coding tab does not open | Check your internet connection (Blockly is loaded online). |
| AI does not work | Check the key and model name. If using `file://`, serve through a local server (`python3 -m http.server`). |
| Page froze (AI code) | Reload. The next launch automatically starts in stopped mode. |
| Motion differs after export | Use "Check in a new tab" to confirm it is the same. Resolve the warnings (at the bottom of the Coding screen). |
