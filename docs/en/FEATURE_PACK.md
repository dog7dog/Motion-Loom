# WEBAnimationMaker Feature Pack

[日本語](../FEATURE_PACK.md) | English

In addition to the core drawing, saving, and interaction features, features that lift the whole authoring experience
are collected in `AppCore/features/`. They leave the existing core untouched and work by wrapping
`redraw()` / `canvasCoords()` and similar functions.

---

## Added files

```text
AppCore/features/
├ edit_tools.js       ... Duplicate / flip / z-order / align & distribute / eyedropper / palette management
├ viewport.js         ... Grid / snap / zoom & pan
├ command_palette.js  ... Command palette (⌘K) / shortcut list (?)
├ autosave.js         ... Autosave & crash recovery
├ feature_toolbar.js  ... UI that integrates the above into the top bar / menus
├ toolbar_overflow.js ... Collapses buttons that do not fit in the toolbar into "⋯"
├ image_import.js     ... Insert images (file / drag & drop / clipboard) and copy
├ page_resize.js      ... Change page height by dragging the canvas bottom edge / page break lines
└ preview_player.js   ... Playback bar for the Canvas tab (play / pause / seek)
```

---

## Feature list

### 🧰 Edit tools (edit_tools.js)
- **Duplicate** (⌘D) — duplicates the selected shapes offset by 16px. Supports multiple selection
- **Flip** — flips horizontally / vertically around the center of the selection
- **Z-order** — bring to front / send to back (supports multiple selection)
- **Align** — left / right / top / bottom / horizontal center / vertical center (a single shape aligns to the canvas, multiple shapes to the selection bounds)
- **Distribute** — evenly space 3 or more shapes horizontally / vertically
- **Eyedropper** (I) — prefers the native EyeDropper API; otherwise picks a color by clicking the canvas
- **Custom palette** — save the current color to the palette (right-click to delete, persisted in `localStorage`)

### 🔭 Viewport (viewport.js)
- **Grid** — shows a grid and center lines in the background. Toggle with ⌘B or from the command palette (⌘K)
- **Snap** — snaps shape drawing to the grid
- **Zoom** (⌘+ / ⌘- / ⌘0, Ctrl+wheel) — 25% to 400%, with a zoom badge at the bottom right
- **Pan** (Space key + drag) — scrolls the canvas

### ⌘ Command palette (command_palette.js)
- **⌘K** — search and run any command (↑↓ to move, Enter to run)
- **?** — shows the keyboard shortcut list

### 💾 Autosave & recovery (autosave.js)
- Snapshots to `localStorage` every 20 seconds and before leaving the page
- On the next launch, if previous work is detected, it offers "Restore?"
- Toggle ON/OFF from the File menu (default ON)
- On save, an "Autosave" badge flashes briefly in the status bar

### 🖼 Images (image_import.js)
- Insert images by file selection / drag & drop / pasting from the clipboard (⌘V)
- Also supports images dragged from the browser and pasted image URLs
- Copy the selected image to the clipboard (⌘⇧C). It can be pasted straight into other apps
- Images are embedded in the project as dataURLs, so you do not need to carry
  external files around after exporting HTML

### 📏 Page height (page_resize.js)
- Drag the bar at the bottom of the canvas downward to make the page taller
  (10px steps, Shift for 1px steps, double-click to fit to the bottommost shape)
- Shows break lines for "when scrolling every N pages" (set the screen height in the
  control panel at the bottom left, which has a button to match the preview window size)
- Toggle scroll snapping that stops exactly one screen at a time
- Centers the canvas horizontally

### ▶️ Preview playback bar (preview_player.js)
- Adds play / pause, play from start, and a seek bar to the Canvas tab
- It operates the browser's `Animation` objects (`getAnimations()`) directly, so it has no
  playback logic of its own, and you can advance partway and check the same motion as the exported page
- Scroll-linked animations (`scrollview` / `scrollprogress`) are excluded, because the scroll position
  determines their progress

### 🧵 Toolbar collapse (toolbar_overflow.js)
- Automatically moves buttons that do not fit in `#topbar` / `#editor-topbar` (including those added by MODs)
  into the "⋯" menu

---

## Keyboard shortcuts (additions)

| Key | Action |
|---|---|
| ⌘K | Command palette |
| ? | Shortcut list |
| ⌘D | Duplicate |
| ⌘B | Toggle grid display |
| I | Eyedropper |
| ⌘ + / ⌘ - / ⌘ 0 | Zoom in / out / reset |
| Ctrl + wheel | Zoom |
| Space + drag | Pan |

For existing shortcuts (⌘Z/⌘C/⌘V/⌘⇧C/⌘S/⌘P/⌘]/⌘[, tool keys V R C T P L E, etc.),
see [README.md](../../README.md).

---

## Design principles

- **Core untouched** — everything stays within `AppCore/features/`. `redraw()` and `canvasCoords()` are
  wrapped while keeping the original functions (so other modules calling them directly do not break)
- **Dependency existence checks** — every feature checks that the target function exists before calling it,
  so a missing module does not cause a fatal error
- **Persistence via localStorage only** — no extra server needed. Grid settings, custom palette,
  page height, and the autosave ON/OFF setting are saved in the browser
- **Load order** — everything loads after `app.js`, so initialization happens with the core globals already in place

---

## Requirements

- The native eyedropper requires a browser that supports the `EyeDropper API` (Chrome/Edge, etc.).
  Where unsupported, it automatically falls back to clicking the canvas
- The preview playback bar requires a browser that supports `Element.getAnimations()`
- No server-side additions are needed (the former Flask AI backend has been removed, and no server is required)
