# MOD API Reference

[日本語](../MOD_API_REFERENCE.md) | English

`window.AnimationApp` is the public API of WEBAnimationMaker.  
Inside a MOD's `main.js`, reference it as `const api = window.AnimationApp;`.

---

## registerMod(mod)

Registers the MOD with the system. Always call this at the top of `main.js`.

```js
api.registerMod({
  id: "my_mod",          // Required. Unique identifier
  name: "My MOD",        // Display name
  version: "1.0.0",
  description: "Description"
});
```

---

## registerTool(tool)

Adds a tool button to the right panel.

```js
api.registerTool({
  id: "my_tool",         // Required
  name: "My Tool",       // Shown as the button's title
  icon: "◆"             // HTML inside the button (emoji or HTML)
});
```

To check whether your tool is the active one:

```js
if (api.activeModTool?.id === "my_tool") { ... }
```

---

## registerBrush(brush)

Registers a custom brush. You control stroke rendering yourself.

```js
api.registerBrush({
  id: "my_brush",
  name: "My Brush",
  icon: "🖌",
  // Required: receives all points of the stroke on every frame and draws them
  draw(ctx, points, opts) {
    ctx.save();
    ctx.strokeStyle = opts.color || "#fff";
    ctx.lineWidth = opts.sw || 4;
    ctx.beginPath();
    points.forEach((p, i) => i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y));
    ctx.stroke();
    ctx.restore();
  },
  // Optional: returns SVG for the thumbnail in the layer panel
  toSVG(shape) { ... }
});
```

`draw(ctx, points, opts)` is called with the **full array of points** (an array of `{ x, y }`)
every time during a stroke (there are no split callbacks such as `onStart`/`onMove`/`onEnd`).
While the stroke is in progress (stroke preview), `opts` is `{ color, sw, opa, preview: true }`;
when the stroke is redrawn after being committed, the saved shape object itself is passed.

---

## registerShapeType(type, renderer)

Registers a custom shape type. `draw` is required; everything else is optional.

```js
api.registerShapeType("my_shape", {
  // Required: draw the shape with Canvas 2D
  draw(ctx, s) {
    ctx.save();
    ctx.globalAlpha = (s.opa || 100) / 100;
    ctx.strokeStyle = s.color || "#fff";
    ctx.lineWidth = s.sw || 2;
    // ... drawing code ...
    ctx.restore();
  },

  // Return the bounding box
  getBounds(s) {
    return { x: s.x, y: s.y, w: s.w, h: s.h };
  },

  // Return the center coordinates
  getCenter(s) {
    return { x: s.x + s.w / 2, y: s.y + s.h / 2 };
  },

  // Move
  move(s, dx, dy) {
    s.x += dx;
    s.y += dy;
  },

  // Resize (handle: 'se'|'sw'|'ne'|'nw'|'n'|'s'|'e'|'w')
  resize(s, handle, start, nx, ny, nw, nh) {
    s.x = nx; s.y = ny;
    s.w = Math.max(4, nw);
    s.h = Math.max(4, nh);
  },

  // For SVG export (also used for the thumbnail in the layer panel)
  toSVG(s) {
    return `<rect x="${s.x}" y="${s.y}" width="${s.w}" height="${s.h}"
              fill="none" stroke="${s.color}" stroke-width="${s.sw || 2}"/>`;
  }
});
```

> Shapes added with `registerShapeType` are rendered by `draw()` only on the Design tab's
> own canvas. The HTML export and the DOM preview on the Canvas tab do not use it, so
> by default the shape will not appear on an exported page. If you want the shape to
> look the same on the exported page, you need to express it separately as CSS/JS
> (for example with `registerActionBlock`) or edit the exported HTML afterwards.

---

## addShape(shape)

Adds a shape to the canvas. It is placed on the active layer automatically.

```js
api.addShape({
  type: "my_shape",      // A type registered with registerShapeType
  name: "My Shape",      // Display name in the layer panel
  x: 100, y: 100,
  w: 120, h: 80,
  // color / sw / opa / dash / fill / rot fall back to the editor's current settings when omitted
});
```

**Common Shape fields:**

| Field | Type | Description |
|---|---|---|
| `type` | string | Shape type |
| `name` | string | Display name in the layer panel |
| `color` | string | Color (CSS color) |
| `sw` | number | Stroke width |
| `opa` | number | Opacity (0–100) |
| `dash` | string | Dash pattern, e.g. `"5,3"` |
| `fill` | boolean | Fill |
| `rot` | number | Rotation angle (degrees) |
| `hidden` | boolean | Hide this shape individually |
| `engine` | string | `"canvas2d"` (default) or `"threejs"` |
| `layerId` | string | Layer to place it on (defaults to the active layer) |

---

## getSelected()

Returns the currently selected shape object, or `null` if nothing is selected.

```js
const s = api.getSelected();
if (s) console.log(s.type, s.x, s.y);
```

---

## setSelectedPatch(patch)

Updates properties of the selected shape and syncs the panels.

```js
api.setSelectedPatch({ color: "#ff0000", sw: 4 });
```

---

## redraw()

Redraws the canvas.

```js
api.redraw();
```

---

## registerTriggerBlock(type, spec) / registerActionBlock(type, spec)

Adds your own trigger and action blocks to the Coding tab (Blockly).

Added blocks piggyback on the same mechanism as the existing triggers/actions
(click, scroll, scale, move, ...), so toolbox display, CSS/JS generation, and warning
checks come along automatically. The MOD does not need to register anything extra.
In return, `trigger` / `action` must be set to **one of the existing kinds** (see the
tables below). These two functions cannot be used to add a completely new effect at the
CSS level.

```js
// Action block example: a "glitch" block built on skew
api.registerActionBlock("mod_glitch", {
  action: "skew",              // Required. One of INTERACTION_ACTION_TYPES
  category: "action",          // Optional. "action" (default) / "entrance" / "exit" / "loop"
  duration: 0.3,                // Optional. Default value of the duration field (seconds)
  parts: [{ el: "TARGET_EL" }, "applies a glitch to"],
  tooltip: "Makes the shape jitter for a moment",
  toParams: (block) => ({ dx: 20, dy: -10 })
});

// Trigger block example: double tap (reusing dblclick)
api.registerTriggerBlock("mod_when_double_tap", {
  trigger: "dblclick",         // Required. One of INTERACTION_TRIGGER_TYPES
  toggleMode: "toggle",        // Required. One of INTERACTION_TOGGLE_MODES
  parts: [{ el: "TRIGGER_EL" }, "is double-tapped"]
});
```

`type` is an identifier that must be unique within the app. To avoid collisions with other
MODs and built-in blocks, namespace it like `"mod_<your MOD's id>_..."`. If it is a
duplicate, or `trigger`/`action` is an unsupported kind, a warning is logged to the
console and registration is rejected (`false` is returned).

`parts` specifies the components laid out on the Blockly block.
You can use `{ el: "NAME" }` (shape picker), `{ num: "NAME", def, min, max, step }` (number),
`{ menu: "NAME", options }` (choice), `{ text: "NAME", def }` (text input),
and a plain string (label).

**INTERACTION_TRIGGER_TYPES**: `click` `dblclick` `hover` `press` `inview` `load`
`key` `scroll` `scrollpage` `scrollany` `timer` `scrollview` `scrollprogress`

**INTERACTION_TOGGLE_MODES**: `once` (one time only), `hold` (while pressed / while on it),
`toggle` (switch ON/OFF), `scrub` (linked to scroll position; only for `scrollview`/`scrollprogress`)

**INTERACTION_ACTION_TYPES**: `scale` `fade` `move` `slide` `rotate` `show` `hide`
`skew` `flip` `stretch` `blur` `brightness` `grayscale` `saturate` `hue` `glow`
`pulse` `spin` `float` `shake` `swing` `blink` `bounce` `path`

`toParams(block)` builds a single `{ type: action, params }`, and `toActions(block)` builds
multiple actions `[{ type, params }, ...]` (exactly one of the two is required).
Use `toActions` when you want to combine several actions into one block (for example,
scale up while fading). The built-in "show while growing" block is a working example.

---

## registerUI(ui)

Adds custom UI to any panel area.

```js
api.registerUI({
  id: "my_ui",
  position: "right",     // "top" | "right" | "bottom" | "left" | "editor-top"
  title: "My Settings",  // Optional
  html: `<button onclick="doSomething()">Run</button>`,

  // You can also manipulate the DOM directly with render / onMount
  render(wrap, api) { ... },
  onMount(wrap, api) { ... }
});
```

---

## registerFileMenuItem(item)

Adds an item to the File menu.

```js
api.registerFileMenuItem({
  id: "my_export",
  label: "Custom export",
  icon: "ti-download",   // Tabler Icons class name (optional)
  onClick(api) {
    // Export logic
  }
});
```

---

## createLayer(options)

Creates a new layer and adds it to the layer panel. The created layer becomes the active layer.

```js
const layer = api.createLayer({
  name: "WebGL Effects",    // "New Layer" if omitted
  type: "normal",           // "normal" (default) or "folder"
  parentId: null,           // To put it inside a folder, the parent folder's id
  color: "#8b5cf6",         // Color dot in the layer panel (none if omitted)
  visible: true,            // true if omitted
  locked: false,            // false if omitted
  opacity: 1,               // 0.0–1.0 (1 if omitted)
  blendMode: "source-over"  // CSS globalCompositeOperation ("source-over" if omitted)
});
// → returns the created layer object
```

**Typical usage (combined with addObject):**

```js
const layer = api.createLayer({ name: "Particle Layer", color: "#ff9900" });

api.addObject({
  engine: "threejs",
  type: "particle",
  name: "Particles",
  layerId: layer.id       // Place it on the layer you just created
});
```

**Creating a folder and putting layers in it:**

```js
const folder = api.createLayer({ name: "WebGL Group", type: "folder" });
const child  = api.createLayer({ name: "Effects",     parentId: folder.id });
```

> Layers with `type: "folder"` are not valid targets for `addShape` / `addObject`.
> `getDrawableActiveLayerId()` automatically routes new shapes to a child layer.

---

## getLayers / isLayerVisible / isLayerLocked

```js
// Get all layers
const layers = api.getLayers();
// e.g. [ { id, name, type, visible, locked, opacity, ... }, ... ]

// Check layer state (folder inheritance is taken into account)
api.isLayerVisible("layer-1");  // → boolean
api.isLayerLocked("layer-1");   // → boolean
```

---

## addObject(obj) / removeObject(id) / updateObject(id, patch)

Registers objects of non-Canvas2D engines, such as Three.js, in shapes[].

```js
const obj = api.addObject({
  type: "my_3d_object",
  engine: "threejs",          // "threejs" if omitted
  name: "3D Object",
  color: "#3B8AE6",
  sw: 1, opa: 100, dash: "0", fill: false
});

api.updateObject(obj.id, { name: "Renamed" });
api.removeObject(obj.id);
```

---

## registerThreeRenderer(callbacks)

Registers callbacks through which a Three.js renderer receives layer state changes.

```js
api.registerThreeRenderer({
  onLayerVisibility(layerId, visible) { ... },
  onLayerLock(layerId, locked)        { ... },
  onObjectHidden(objectId, hidden, shape) { ... }
});
```

---

## physics — Controlling, reading, and subscribing to physics events

`api.physics` (= `window.AnimationApp.physics`) works **only while physics is running in the Canvas tab (preview)**.
When it is not running, it returns `false` / `null` / `[]` and does not throw. Check with `isRunning()` first.
`target` can be a shape object, a shape id, or `"el-<id>"`. Existing APIs are unchanged (additions only).

```js
if (api.physics.isRunning()) {
  api.physics.setVelocity(shape, 600, -300);   // px/sec (has no effect on fixed shapes)
  const b = api.physics.getBody(shape);        // { id, cls, x, y, angle, vx, vy, spin, mass, fixed, sleeping, broken, health, maxHealth, … }
}

const off = api.physics.on('broken', e => api.toast('ti-bolt', e.id + ' broke'));
// Call off() to unsubscribe. The subscription survives reopening the Canvas tab.
api.physics.on('collision', e => console.log(e.id, e.detail.speed), { target: shape });
```

| Category | Methods |
|---|---|
| State | `isRunning()` / `getInfo()` → `{simTime, simSteps, debris, links, awake, bodyCount}` / `events` (list of event names) |
| Reading | `getBody(target)` / `getBodies()` |
| Moving | `setVelocity(t,vx,vy)` / `addVelocity(t,vx,vy)` / `applyForce(t,fx,fy)` / `applyTorque(t,n)` / `setAngularVelocity(t,deg/sec)` / `setLock(t,'free'｜'norot'｜'h'｜'v'｜'pin')` / `setGravity(x,y)` / `pause()` / `resume()` |
| Fixing / resetting | `fix(t)` / `release(t)` / `reset(t)` / `makeDraggable(t)` |
| Material / properties | `setMaterial(t,kind)` / `setMass(t,m)` / `setDurability(t,v)` |
| Breaking / durability | `damage(t,n)` / `heal(t,n)` / `repair(t)` / `crack(t)` / `shatter(t)` / `explode(t,radius,power)` |
| Ropes / springs | `connectSpring(a,b,stiffness,length)` / `connectRope(a,b,length,slack)` / `unlink(t)` / `cutRope(a,b,position%)` |
| General | `command(action, target, x, y, other)` (same command names as the blocks; use this for anything not covered by the methods above) |
| Events | `on(type, handler, {target})` → unsubscribe function |

Event `type`: `collision` (detail: other, speed, energy) / `cracked` / `chipped` / `broken` / `health` (detail: health, percent) / `repaired` / `cut` / `grab` / `release`.
`handler` receives `{ type, id, cls, detail }`.

Note: physics cannot be rewound. Operations made from rules or MODs return to the initial state when you reopen the preview.

---

## on / off / once — Lifecycle events

MODs can subscribe to events from the app itself. With no subscribers, the app does no extra work. If a handler throws,
other handlers and the app are unaffected (the error is logged to the console).

```js
const off = api.on("shapeAdd", e => console.log("added", e.id, e.shape));
off();                                  // unsubscribe (api.off("shapeAdd", fn) also works)
api.once("projectLoad", e => { /* fires once */ });
api.eventTypes;                         // list of available event names
```

| Event | Fired when | Payload (in addition to `e.type`) |
|---|---|---|
| `projectNew` | A new project was created | `width`, `height` |
| `projectLoad` | A project (.mlc or sample) was loaded | `name` |
| `projectSave` | A .mlc file was saved | `name` |
| `shapeAdd` | A shape was added | `id`, `shape` |
| `shapeChange` | The contents of a shape changed | `id`, `shape`, `changed` (array of changed property names) |
| `shapeRemove` | A shape was removed | `id`, `shape` (the object just before removal) |
| `selectionChange` | The selection changed | `selected` (id of the primary selection), `ids` |
| `previewStart` / `previewStop` | Entered / left the Canvas tab (preview) | — |
| `exportStart` / `exportEnd` | HTML export started / finished | `format`; `exportEnd` also has `ok` (`name` on success, `error` on failure) |
| `modEnable` / `modDisable` | A MOD was enabled, disabled, or uninstalled | `id`, `reason` (`toggle` / `uninstall`) |

- Shape and selection events are detected by diffing against the previous state after each redraw (checked once per frame).
  Changes from Undo/Redo and from other MODs are reported too. **While subscribed, projects with a very large number of shapes become slightly slower.**
- Right after a project is loaded or created, existing shapes are not reported as a flood of "added" events (only `projectLoad` / `projectNew` are delivered).
- When `modEnable` / `modDisable` arrives, the MOD has not stopped yet. The actual switch takes effect on the next load.
  You can do cleanup and saving here.

---

## data — MOD-specific data

Saves and restores per-MOD settings and data inside the `.mlc` file (`modData`).

```js
api.data.set("my_mod", "settings", { grid: 20, theme: "dark" });
api.data.get("my_mod", "settings");            // → { grid: 20, theme: "dark" }
api.data.get("my_mod", "nothing", 5);          // → 5 (default when missing)
api.data.get("my_mod");                         // → all data for that MOD

// When you change the data format: register the current format version and a function that upgrades old data
api.data.registerMigration("my_mod", {
  version: 2,
  migrate(data, fromVersion) { return { ...data, grid: data.gridSize ?? 20 }; }
});
```

| Method | Description |
|---|---|
| `set(modId, key, value)` / `setAll(modId, obj)` | Save. Values must be JSON-serializable (functions throw `TypeError`). Limit of 1 MB per MOD (exceeding it throws `RangeError`; nothing changes on failure) |
| `get(modId, key?, fallback?)` | Read. A copy is returned, so modifying it does not change the saved data |
| `remove(modId, key)` / `clear(modId)` / `has(modId, key?)` / `list()` | Delete / check / list the MODs that have data |
| `registerMigration(modId, {version, migrate})` | The current data-format version (integer >= 1) and a migration function. If saved data is older, `migrate(data, fromVersion)` is called immediately. On failure the original data is kept |
| `getVersion(modId)` / `status(modId)` | `status` is `ok` / `needsMigration` / `newer` (a newer format than this MOD supports) / `missingMod` (the MOD is not installed) / `none` |
| `getMissingMods()` | IDs of MODs this project needs but that are not currently installed |

- If the project is opened where the MOD is not installed, the data is kept rather than discarded and survives re-saving.
  A MOD that stored data is treated as a "required MOD", and opening the project without it shows a warning.
- Older files without `modData` open as before. Corrupted entries are ignored. Creating a new project clears the data.
- **Not covered by Undo/Redo** (it is stored separately from shapes). Calling `set` marks the project as "unsaved".

---

## scene — Bulk operations on shapes and layers

Search, bulk update, duplicate, group, and layer moves, plus `transaction()`, which combines several operations into **a single Undo step**.
`targets` can be a shape object, a shape id, an array of those, or a predicate `(shape) => boolean`.
Each operation is a single Undo step on its own (when called inside a `transaction`, they merge into the one outer step).

```js
const s = api.scene;
s.transaction(() => {                           // one Undo step; if an exception is thrown, everything is rolled back
  const boxes = s.find({ type: "rect", nameIncludes: "box" });
  s.update(boxes, shape => ({ color: "#ff0000" }));
  const copies = s.duplicate(boxes, { dx: 100, dy: 0 });
  s.group(copies);
}, "Duplicate boxes");
```

| Method | Description |
|---|---|
| `find(query)` / `get(idOrShape)` | `query`: `type`, `types[]`, `name` (string/RegExp), `nameIncludes`, `layerId`, `groupId`, `modId`, `engine`, `hidden`, `selected`, `where(fn)` |
| `add(shape or array)` | Adds shapes and returns them as an array (same defaults as `addShape`) |
| `update(targets, patch or (shape)=>patch)` | Bulk update |
| `remove(targets)` / `move(targets, dx, dy)` | Delete (returns the count) / move (the app handles per-shape-type coordinates) |
| `duplicate(targets, {dx, dy, layerId})` | Duplicate (offset 16px right and down by default). Shapes that shared a group become one new group |
| `group(targets)` / `ungroup(targets or groupId)` / `getGroupMembers(groupId)` | Group two or more shapes (returns the `groupId`) / ungroup / list members |
| `getSelection()` / `select(targets)` | Get / change the selection |
| `moveToLayer(targets, layerId)` | Move shapes to another layer (folders are not allowed) |
| `updateLayer(layerId, patch)` | Only `name`, `color`, `visible`, `locked`, `opacity`, `blendMode`, `collapsed` can be changed |
| `moveLayer(layerId, {to, parentId})` | Order (0 = bottom) and moving in/out of folders (`parentId: null` moves it out; a layer cannot be put inside itself) |
| `transaction(fn, label?)` | Combines synchronous work into one Undo step. If `fn` throws, shapes and history are restored. If nothing changed, nothing is added to history. Promises are not awaited |

---

## Utilities

```js
api.toast("ti-check", "Done");          // Toast notification
api.setStatus("Processing...");          // Status bar

const bounds = api.getBounds(shape);    // → { x, y, w, h }
const center = api.getCenter(shape);    // → { x, y }

const snapshot = api.getSceneSnapshot();
// → { width, height, bg, fps, shapes[] }
```

---

## getObjectsByLayer(layerId) / getObjectsByEngine(engine)

```js
// All objects on a given layer (any engine)
api.getObjectsByLayer("layer-1");

// All objects of a given engine
api.getObjectsByEngine("threejs");
```

---

## getAsset(modId, path)

Gets the Blob URL of an asset (such as an image) bundled in a MOD installed from a ZIP.

```js
const url = api.getAsset("my_mod", "assets/icon.png");
img.src = url;
```

Inside the MOD's own code (`main.js`), it is simpler to reference `__assets["assets/icon.png"]` directly.
Use `getAsset` when you want to reference another MOD's assets or handle `modId` dynamically.

---

## libraries — Loading external libraries

This is the only entry point through which a MOD can load external libraries such as Three.js
or a physics engine from a CDN and the like. By design, text editors and AI-generated code
cannot insert a `<script>` pointing to an external URL directly, so loading always goes through
`api.libraries`.

```js
// Declare + load immediately (returns the library itself via a Promise)
const THREE = await api.libraries.load({
  id: "three",              // Uses name if omitted
  name: "Three.js",
  type: "script",           // "script" (default, UMD global) | "module" (ES Module)
  url: "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.min.js",
  globalName: "THREE"       // For type: "script", the variable name to pull from window after loading
});

// Declare only, to make it "available" (not loaded immediately)
api.libraries.declare("cannon", {
  name: "Cannon-es",
  type: "module",
  url: "https://cdn.jsdelivr.net/npm/cannon-es@0.20.0/dist/cannon-es.js"
});

// Check that it is registered, then get it (loaded on first use only, cached afterwards)
if (api.libraries.has("cannon")) {
  const CANNON = await api.libraries.get("cannon");
}

// List of registered libraries
api.libraries.list();
// → [{ id, name, description, source, globalName }, ...]
```

By specifying a custom function in `opts.load` passed to `load`, you can also handle special
loading procedures other than UMD (for example, when the global variable name is determined
dynamically). Libraries declared in the `libraries` field of `mod.json` are handled internally
in the same way as this `declare()`.
