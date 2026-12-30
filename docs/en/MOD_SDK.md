# WEBAnimationMaker MOD SDK

[日本語](../MOD_SDK.md) | English

WEBAnimationMaker lets external MODs extend the canvas, layers, and the Coding tab
through `window.AnimationApp`.

---

## What MODs can do

| Category | What you can do |
|---|---|
| **Custom shapes** | Add shape types with your own drawing logic |
| **Custom tools** | Add a tool button to the right panel and take over mouse events |
| **Custom brushes** | Add brushes that fully control stroke rendering |
| **Coding blocks** | Add your own trigger and action blocks to the Coding tab (Blockly) |
| **Custom UI** | Add HTML panels to the top / right / bottom / left / editor-top areas |
| **File menu** | Add your own export / import items to the "File" menu |
| **Three.js integration** | Put a WebGL renderer under the same management as 2D layers (the renderer itself is provided by the MOD) |
| **Scene reading** | Get shapes / layers / interaction information to integrate with external tools |
| **External libraries** | Load CDN-hosted libraries via a `mod.json` declaration or `api.libraries` |

---

## MOD structure

A MOD is distributed and installed as **a single ZIP file**. The ZIP contains the following.

```
my_mod.zip
├ mod.json    ← Required. Metadata and the list of files to load (manifest.json also works)
├ main.js     ← Entry point
└ style.css   ← Optional
```

### Minimal mod.json

```json
{
  "id": "my_mod",
  "name": "My MOD",
  "version": "1.0.0",
  "description": "Description",
  "scripts": ["main.js"],
  "styles": []
}
```

If `scripts` is omitted, `main.js` is loaded. The `level` field is only a decoration
shown in the MOD list and is not used for permission control.
The `enabled` field is a leftover from the days of server-based distribution and is
currently not read (installed MODs are always enabled; to disable one, uninstall it).

You can also write the optional fields `apiVersion` (required MOD API version range), `permissions` (declared operations), and `dependencies` (other MODs it depends on).
Permissions are not a sandbox; see [MOD permissions, namespaces, error isolation, logs, and dependencies](./MOD_API_REFERENCE.md#mod-permissions-namespaces-error-isolation-logs-and-dependencies).

You can also declare external libraries in the optional `libraries` field.

```json
{
  "libraries": [
    { "id": "three", "name": "Three.js", "type": "script",
      "url": "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.min.js",
      "globalName": "THREE" }
  ]
}
```

A declaration alone does not load the library immediately. It is loaded for the first time
when `main.js` calls `api.libraries.get("three")` (or `api.libraries.load(...)`).
See [MOD_API_REFERENCE.md](./MOD_API_REFERENCE.md#libraries--loading-external-libraries) for details.

### Minimal main.js

```js
(function () {
  const api = window.AnimationApp;
  if (!api) return;

  api.registerMod({
    id: "my_mod",
    name: "My MOD",
    version: "1.0.0",
    description: "Description"
  });

  // Add features from here
})();
```

Wrapping the code in an immediately invoked function `(function(){ ... })()` prevents global pollution.

---

## How loading works

1. Bundle `mod.json` (or `manifest.json`), `main.js`, and any other files into a ZIP
2. From "MOD" in the toolbar → "Install MOD (MODをインストール)", choose the ZIP
3. Click "Install (インストール)" in the security confirmation dialog
4. The ZIP contents are saved in the browser's IndexedDB and `main.js` is executed
5. On subsequent launches, MODs saved in IndexedDB are loaded automatically

Installed MODs can be uninstalled from the "MOD list".
Because there is no mechanism to individually undo the blocks, shapes, UI, and so on that
a MOD added, the page is automatically reloaded after confirmation when you uninstall.

---

## Effect on saved data

Shapes added with `addShape()` are saved in the `.mlc` project file.
If the MOD is not installed when the project is reloaded, the shapes load with
their shape type unregistered (no data is lost).

Because the MOD's identifier is recorded in the saved data, a warning is shown
if a required MOD is missing.

---

## Type definitions (editor completion)

Put [mod-api.d.ts](../mod-api.d.ts) in your MOD's folder to get `AnimationApp.` completion and type checking in editors such as VS Code (even in plain JavaScript, by writing `// @ts-check` and `/// <reference path="mod-api.d.ts" />` at the top of the file).

## Safety and distribution features

- **Sandbox MODs** (`"isolation": "sandbox"` in `mod.json`): run isolated from the screen, storage, and networking.
- **Signing** (`tools/mod-sign.mjs`), checksums, and update checks (`updateUrl`).
- **Revoking permissions**: users can later turn off permissions from the MOD list.

See "Revoking permissions later", "Distribution: checksums, signatures, and updates", and "Sandbox MODs (isolation)" in [MOD_API_REFERENCE.md](./MOD_API_REFERENCE.md) for details.

## Detailed reference

- [MOD_API_REFERENCE.md](./MOD_API_REFERENCE.md) — Specification of every API
- [MOD_DEVELOPMENT_GUIDE.md](./MOD_DEVELOPMENT_GUIDE.md) — Implementation steps
- [api.html](../api.html) (Japanese) — The same content as a documentation site you can read in the browser

No sample MOD is bundled. The reference and development guide above
include implementation example code.


---

## Notes (1.0.0-rc.2)

- You can enable/disable MODs from the MOD list (`wamDisabledMods` in `localStorage`; takes effect on reload). Disabled MODs are not executed.
- In safe mode (`index.html?nomods=1`), MODs are not executed and remain in the list as "stopped" (they can be deleted).
- Existing MOD API methods are unchanged (compatibility tests: `tests/run.mjs`).
