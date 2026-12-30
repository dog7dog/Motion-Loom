# MOD Development Guide

[日本語](../MOD_DEVELOPMENT_GUIDE.md) | English

This guide explains how to build a MOD with a custom shape and tool from scratch.
No sample MOD is bundled, so use the code below as your starting point.

---

## Step 1: Create a folder

```
my_mod/
├ mod.json
└ main.js
```

In the end, you **bundle the contents of this folder into a ZIP file** to distribute and install it
(an in-app folder such as `mods/` is not used).
A MOD ID may contain only letters, digits, and underscores.

---

## Step 2: Create mod.json

```json
{
  "id": "my_mod",
  "name": "My MOD",
  "version": "1.0.0",
  "description": "My first MOD.",
  "scripts": ["main.js"],
  "styles": []
}
```

| Field | Description |
|---|---|
| `id` | Identifier unique within the system. Must match the `id` passed to `registerMod()` |
| `name` | Name shown in the MOD list |
| `version` | Semantic version |
| `description` | Description shown in the MOD list |
| `scripts` | List of JS files to load (in execution order; defaults to `main.js` if omitted) |
| `styles` | List of CSS files to load (optional) |
| `apiVersion` | Optional. The range of MOD API versions the MOD requires (e.g. `">=1.2"`) |
| `permissions` | Optional. The operations the MOD uses (e.g. `["ui", "shapes.read"]`). Undeclared operations are stopped |
| `dependencies` | Optional. The other MODs it depends on (e.g. `{ "base_mod": "^1.0" }`) |
| `isolation` | Optional. `"sandbox"` runs the MOD in a place isolated from the app (`permissions` is required) |
| `updateUrl` | Optional. Where to check for updates (https). It is queried only when the user presses "Check for updates" |

The file may be named either `mod.json` or `manifest.json`.
For `apiVersion`, `permissions`, and `dependencies`, see [MOD permissions, namespaces, error isolation, logs, and dependencies](./MOD_API_REFERENCE.md#mod-permissions-namespaces-error-isolation-logs-and-dependencies) in MOD_API_REFERENCE.md. Note that permissions are not a sandbox.

The following are also available (see the matching sections of [MOD_API_REFERENCE.md](./MOD_API_REFERENCE.md) for details):

- **Sandbox MODs** (`isolation: "sandbox"`): run isolated from the screen, storage, and networking. See "Sandbox MODs (isolation)".
- **Signing and checksums**: you can sign a ZIP with `tools/mod-sign.mjs`. See "Distribution: checksums, signatures, and updates".
- **Revoking permissions**: users can later turn off permissions from the "Permissions" button in the MOD list. See "Revoking permissions later".
- **Update checks** (`updateUrl`): see "Distribution: checksums, signatures, and updates".
The `level` / `enabled` fields are accepted but currently not read
(see [MOD_SDK.md](./MOD_SDK.md) for details).

---

## Step 3: Create main.js

```js
(function () {
  const api = window.AnimationApp;
  if (!api) return;          // Guard for environments other than WEBAnimationMaker

  // ── Registration ────────────────────────────────────────
  api.registerMod({
    id: "my_mod",
    name: "My MOD",
    version: "1.0.0",
    description: "My first MOD."
  });

  // ── Define the shape type ───────────────────────────────
  api.registerShapeType("my_shape", {
    draw(ctx, s) {
      ctx.save();
      ctx.globalAlpha = (s.opa || 100) / 100;
      ctx.strokeStyle = s.color || "#fff";
      ctx.lineWidth = s.sw || 2;
      ctx.beginPath();
      ctx.rect(s.x, s.y, s.w, s.h);
      if (s.fill) { ctx.fillStyle = s.color; ctx.fill(); }
      ctx.stroke();
      ctx.restore();
    },
    getBounds(s) { return { x: s.x, y: s.y, w: s.w, h: s.h }; },
    getCenter(s) { return { x: s.x + s.w / 2, y: s.y + s.h / 2 }; },
    move(s, dx, dy) { s.x += dx; s.y += dy; },
    resize(s, handle, start, nx, ny, nw, nh) {
      s.x = nx; s.y = ny;
      s.w = Math.max(4, nw);
      s.h = Math.max(4, nh);
    },
    toSVG(s) {
      return `<rect x="${s.x}" y="${s.y}" width="${s.w}" height="${s.h}"
        fill="${s.fill ? s.color : 'none'}" stroke="${s.color}" stroke-width="${s.sw || 2}"/>`;
    }
  });

  // ── Tool button ─────────────────────────────────────────
  api.registerTool({
    id: "my_tool",
    name: "My Shape",
    icon: "⬜"
  });

  // ── Place on the canvas with the mouse ──────────────────
  const cv = document.getElementById("cv");
  let drawing = false, startX = 0, startY = 0;

  function canvasPos(e) {
    const r = cv.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  cv.addEventListener("mousedown", function (e) {
    if (api.activeModTool?.id !== "my_tool") return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const p = canvasPos(e);
    startX = p.x; startY = p.y;
    drawing = true;
  }, true);

  cv.addEventListener("mouseup", function (e) {
    if (!drawing || api.activeModTool?.id !== "my_tool") return;
    e.preventDefault();
    e.stopImmediatePropagation();
    drawing = false;

    const p = canvasPos(e);
    const x = Math.min(startX, p.x);
    const y = Math.min(startY, p.y);
    const w = Math.max(10, Math.abs(p.x - startX));
    const h = Math.max(10, Math.abs(p.y - startY));

    api.addShape({ type: "my_shape", name: "My Shape", x, y, w, h });

    // Deactivate the tool and return to the select tool
    api.activeModTool = null;
    document.querySelectorAll(".rp-btn[data-mod-tool]")
            .forEach(b => b.classList.remove("active"));
    if (window.setTool) window.setTool("select");
  }, true);

})();
```

---

## Step 4: Call registerMod()

Always call it at the top of `main.js`. If you do not call it, the system will not recognize the MOD.

---

## Step 5: Register tools and shapes

It is safest to register in the order `registerShapeType` → `registerTool`.
Call both after `api.registerMod()`.

You can also register multiple shape types and multiple tools.

---

## Step 6: Bundle into a ZIP and install

```bash
cd my_mod
zip -X -r ../my_mod.zip mod.json main.js
```

1. Launch WEBAnimationMaker.
2. From "MOD" (puzzle icon) in the toolbar → "Install MOD (MODをインストール)",
   choose the ZIP you created.
3. Click "Install (インストール)" in the security confirmation dialog.
4. If the name appears in the MOD list and the button has been added to the right panel,
   the MOD has been recognized.

If it does not load properly, check whether a `[MOD loaded]` log appears in the browser
developer tools console. If the JSON in `mod.json` is broken, or `id`/`scripts` is missing,
an error message is shown at install time.

---

## Common patterns

### Link with the property panel

When you want to change properties of the selected shape:

```js
document.getElementById("my-slider").addEventListener("input", function () {
  api.setSelectedPatch({ myProp: Number(this.value) });
});
```

### Add custom UI to the right panel

```js
api.registerUI({
  id: "my_ui",
  position: "right",
  title: "Options",
  html: `<label>Size <input id="my-size" type="range" min="10" max="200" value="60"></label>`,
  onMount(wrap, api) {
    wrap.querySelector("#my-size").addEventListener("input", function () {
      const s = api.getSelected();
      if (s && s.type === "my_shape") api.setSelectedPatch({ r: Number(this.value) });
    });
  }
});
```

### Add an export item to the File menu

```js
api.registerFileMenuItem({
  id: "my_export",
  label: "Export as JSON",
  icon: "ti-file-export",
  onClick(api) {
    const scene = api.getSceneSnapshot();
    const blob = new Blob([JSON.stringify(scene, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = "scene.json"; a.click();
    URL.revokeObjectURL(url);
    api.toast("ti-check", "Export complete");
  }
});
```

### Add your own blocks to the Coding tab

You can add new blocks that combine the existing triggers/actions
(click, scroll, scale, move, ...). Toolbox display, CSS/JS generation, and warning checks
come along automatically, so all you need to write is the block's appearance and how it
combines.

```js
api.registerActionBlock("mod_glitch", {
  action: "skew",                                  // One of the existing action kinds
  parts: [{ el: "TARGET_EL" }, "applies a glitch to"],
  toParams: (block) => ({ dx: 20, dy: -10 })
});

api.registerTriggerBlock("mod_when_double_tap", {
  trigger: "dblclick",                             // One of the existing trigger kinds
  toggleMode: "toggle",
  parts: [{ el: "TRIGGER_EL" }, "is double-tapped"]
});
```

For the detailed specification and the list of supported kinds, see
[MOD_API_REFERENCE.md](./MOD_API_REFERENCE.md#registertriggerblocktype-spec--registeractionblocktype-spec).

### Animate added shapes in the Coding tab

Shapes added with `addShape()` appear in the Coding tab's shape picker just like
regular shapes. No special handling is needed to give them motion.

---

## Checklist

- [ ] The `id` in `mod.json` matches the `id` passed to `registerMod()`
- [ ] `main.js` is wrapped in an immediately invoked function `(function(){ ... })()`
- [ ] There is an existence check for `api` (`if (!api) return`)
- [ ] `registerMod()` is called first
- [ ] `draw()` calls `ctx.save()` / `ctx.restore()`
- [ ] `getBounds()` returns a correct bounding box
- [ ] Mouse events call `e.preventDefault()` + `e.stopImmediatePropagation()`
- [ ] The `trigger` / `action` of custom blocks is one of the existing supported kinds


---

## Notes (1.0.0-rc.2)

- You can enable/disable MODs from the MOD list (`wamDisabledMods` in `localStorage`; takes effect on reload). Disabled MODs are not executed.
- In safe mode (`index.html?nomods=1`), MODs are not executed and remain in the list as "stopped" (they can be deleted).
- Existing MOD API methods are unchanged (compatibility tests: `tests/run.mjs`).
