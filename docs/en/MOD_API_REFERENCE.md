# MOD API Reference

[日本語](../MOD_API_REFERENCE.md) | English

`window.AnimationApp` is the public API of Motion Loom.  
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

  // For the preview and the HTML export (the origin is the shape's center)
  toSVG(s) {
    return `<rect x="${-s.w / 2}" y="${-s.h / 2}" width="${s.w}" height="${s.h}"
              fill="none" stroke="${s.color}" stroke-width="${s.sw || 2}"/>`;
  }
});
```

> **Showing the shape in the preview and the HTML export** (both use the same HTML/CSS/JS, so they cannot drift apart).
> The first one you provide, in this order, is used. `draw` is always required and is used on the Design tab.
>
> | Item | Role |
> |---|---|
> | `toHTML(shape, info)` | Returns the shape's content as an HTML string. It fills the box (the size from `getBounds`). Use this for anything that moves |
> | `toSVG(shape, info)` | Returns an SVG fragment. **Coordinates have the shape's center as the origin** (`info.cx / cy / x / y / w / h` hold the center and the box) |
> | (neither) | What `draw()` paints is turned into an **image** and shown. The shape does not move |
> | `css(shape, selector)` | Returns CSS for this shape (`@keyframes` and so on). `selector` is `.el-<id>`. It is included in the export |
> | `mount(el, shape, info)` | Called once after the element exists (for timers and events). `el` is the shape's outer element |
>
> `info` is `{ id, cls, width, height }` (`toSVG` also gets the position). `shape` is a copy, so changing it does not change the work.
> **Only the source code of `mount` is embedded in the exported page.** Variables and functions outside the MOD, and `AnimationApp`, do not exist there, so do not use them (keep the function self-contained).
> Rotation is up to the MOD: draw `s.rot` yourself (it does not rotate automatically).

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
| `tabChange` | The tab was switched (built-in tabs included; not delivered when the same tab is reopened) | `id` (the tab opened), `previous` (the tab left) |
| `dataChange` | The contents of `api.data` changed (`set` / `setAll` / `remove` / `clear`, undo / redo) | `modId`, `key` (`null` when several keys changed at once), `source` (`set` / `setAll` / `remove` / `clear` / `undo`) |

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
- **Covered by Undo/Redo.** `set` / `setAll` / `remove` / `clear` can be undone with ⌘Z and redone, just like shape changes.
  Consecutive changes to the same key (such as dragging a slider) are merged into one step. Called inside `api.scene.transaction(fn)`, they become **a single Undo step** together with the shape changes.
  For values you do not want undone, such as a MOD's internal state, pass `{ undo: false }` as the last argument (`api.data.set(modId, key, value, { undo: false })`). A `set` that does not change the value does nothing.
  `dataChange` (`source: 'undo'`) is also delivered after an undo / redo, so update any values your MOD's UI mirrors there.
- Calling `set` marks the project as "unsaved".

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
| `group(targets, name?)` / `ungroup(targets or groupId)` / `getGroupMembers(groupId)` | Group two or more shapes (returns the `groupId`) / ungroup / list members |
| `getSelection()` / `select(targets)` | Get / change the selection |
| `moveToLayer(targets, layerId)` | Move shapes to another layer (folders are not allowed) |
| `updateLayer(layerId, patch)` | Only `name`, `color`, `visible`, `locked`, `opacity`, `blendMode`, `collapsed` can be changed |
| `moveLayer(layerId, {to, parentId})` | Order (0 = bottom) and moving in/out of folders (`parentId: null` moves it out; a layer cannot be put inside itself) |
| `transaction(fn, label?)` | Combines synchronous work into one Undo step. If `fn` throws, shapes and history are restored. If nothing changed, nothing is added to history. Promises are not awaited |

---

## blocks — Custom categories, blocks, and JS generation

`api.blocks` is the entry point for a MOD to add **its own blocks, together with their JavaScript generation**, to the Coding tab.
The existing `registerTriggerBlock` / `registerActionBlock` (combinations of existing motions) keep working as before.

```js
api.blocks.registerCategory("mymod_cat", { name: "My MOD", colour: 160 });   // Toolbox category (colour is a hue, 0–360)

// Action block (statement)
api.blocks.register("mod_mymod_log", {
  kind: "action", category: "mymod_cat",
  parts: ["log", { text: "MSG", def: "hi" }, { checkbox: "LOUD", def: true }, "loudly"],
  runtime: "function myLog(m, loud) { console.log(loud ? String(m).toUpperCase() : m); }",
  code: c => `myLog(${c.json(c.field("MSG"))}, ${c.checked("LOUD")});`
});
// Value block (number, string, boolean) and condition block (a value block whose output is Boolean)
api.blocks.register("mod_mymod_double", { kind: "value", category: "mymod_cat", output: "Number",
  parts: ["double", { value: "V", check: "Number" }], code: c => `${c.value("V", 0)} * 2` });
api.blocks.register("mod_mymod_big", { kind: "condition", category: "mymod_cat",
  parts: [{ value: "V", check: "Number" }, "is greater than 10"], code: c => `${c.value("V", 0)} > 10` });
// Event block (hat block; listed in the Triggers category)
api.blocks.register("mod_mymod_when", { kind: "event", parts: ["when the app is ready"],
  wrap: c => `(async function () {\n${c.body}})();` });
```

| spec field | Description |
|---|---|
| `kind` | `action` (statement) / `value` / `condition` (boolean) / `event` (hat) |
| `parts` | The block's appearance. Strings, `{ text }`, `{ num }`, `{ menu }`, `{ el }` (shape picker), plus `{ value: "name", check }` (a socket for a value), `{ statement: "name" }` (a slot that holds statements), and `{ checkbox: "name", def }` |
| `category` | An id registered with `registerCategory`. If omitted, the block goes under "MOD: <MOD name>". `event` blocks always go under "Triggers" |
| `output` | The type of a `value` block: `"Number"` / `"String"` / `"Boolean"` or `null` (anything). Custom type names (e.g. `"mod_a:Vector"`) are also allowed |
| `code(c)` | Returns a JS string. For `action` it is a statement; for `value`/`condition` it is an expression (`await` is not available) |
| `wrap(c)` | For `event`. Wraps `c.body` (the JS of the blocks attached below) and returns code that waits for the event |
| `runtime` | Helper functions etc. used by the generated code. Bundled only into works that use that MOD's blocks |
| `colour` / `tooltip` | Hue / tooltip |

The `c` passed to `code` / `wrap`: `c.field(name)` / `c.number(name)` / `c.checked(name)` / `c.value(name, default)` / `c.statements(name)` /
`c.selector(shapeFieldName)` (the CSS selector of that shape) / `c.json(value)` / `c.block`.

**Guarantees**
- **Blocks also work in exported HTML.** The export does not include the app's `AnimationApp`, so generated code cannot rely on it. Pass any functions you need as a string in `runtime`.
- Generated code is **syntax-checked** before export. If it is broken, only that block is stopped (an expression falls back to its default) and a warning appears in the Coding tab. The same applies if `code()` throws.
- The body of an action block is wrapped in `try/catch`, so if it fails at run time, other blocks keep running (the error goes to the console).
- **Blocks are not discarded when the project is opened where the MOD is not installed.** They are kept with a "MOD not installed" marker, their contents survive re-saving, and they are restored when you install the MOD again (a warning is also shown).
- A MOD block that is not connected to any event does not run.

**Cooperation between MODs**: If you use the **same type name** for a value block's `output` and a socket's `check`, blocks from different MODs can be connected (different types will not connect).
`api.blocks.list({ modId, kind, category })` / `get(type)` / `listCategories()` / `onRegister(fn)` let you inspect other MODs' blocks and wait for their registration.
Give `type` a name that is unique (`mod_<MOD name>_…` is recommended). If it collides with an existing block or another MOD's block, it is not registered.

---

**Loop runaway guard**: If the JS produced by a block's `code` / `wrap` / `runtime` contains `while (…)` or `for (a; b; c)`, the app automatically inserts a watchdog (`__modLp`) into the loop condition
(this applies to both the preview and the exported HTML). If the same loop, which contains no `await`, keeps running for **3 seconds or more**, it throws an exception and stops (a loop that contains `await` is recounted each time it yields, so it is not stopped).
`for…of` / `for…in`, recursion, `forEach`, and `setInterval` are not covered. If the code cannot be parsed, the original code is used without protection and a warning is written to the log.

## MOD permissions, namespaces, error isolation, logs, and dependencies

> **Important caveat**: A MOD is JavaScript that the user installs, and in the browser it runs with the same privileges as the app itself. The "permissions" here are
> a mechanism that stops calls at the MOD API entry point. Their purpose is to make a MOD **declare what it intends to do, show that to the user before installation, and stop it when it
> accidentally or unexpectedly performs an operation it did not declare**. **It is not a secure isolation (sandbox) for confining malicious code**
> (it cannot stop a MOD from touching `window` or `document` directly). Install only MODs you trust.

You can write the following fields in `mod.json` (all optional; existing MODs that omit them keep working as before).

```json
{
  "id": "my_mod", "name": "My MOD", "version": "1.2.0",
  "apiVersion": ">=1.2",
  "permissions": ["ui", "shapes.read", "blocks", "data"],
  "dependencies": { "base_mod": "^1.0" }
}
```

| Field | Description |
|---|---|
| `apiVersion` | The range of MOD API versions required (`api.apiVersion`, currently `1.5.0`). A MOD that does not satisfy it cannot be installed, and at startup it is stopped with a reason. Ranges can be `*`, `1.2`, `^1.0`, `~1.2`, `>=1.0 <2`, etc. |
| `permissions` | A declaration of the operations the MOD uses. **Only for MODs that write it**, operations that are not declared are stopped (`ModPermissionError`) and id namespaces are also checked. MODs that omit it keep full access as before (no checks) |
| `isolation` | Write `"sandbox"` to run the MOD in a place isolated from the app (`permissions` is required; `network` cannot be used). See "Sandbox MODs" |
| `updateUrl` | Where to check for updates (https). It is queried only when the user presses "Check for updates" in the MOD list. See "Distribution" |
| `dependencies` | The ids and version ranges of the MODs it depends on (`{ "base_mod": "^1.0" }` or `["base_mod"]`). A MOD whose dependency is missing or does not match cannot be installed, and at startup dependencies are run first. When you uninstall a MOD that others depend on, the dependent MODs are listed |

**Permissions**

| Permission | Operations it allows |
|---|---|
| `ui` | `registerUI` / `registerFileMenuItem` / `registerTool` / `registerBrush` / `getUIArea` / `dialog.*` |
| `shapes.read` | `getSelected` / `getLayers` / `getObjectsBy*` / `isLayer*` / `getSceneSnapshot` / `scene.find・get・getSelection・getGroupMembers` |
| `shapes.write` | `addShape` / `addObject` / `updateObject` / `removeObject` / `setSelectedPatch` / `createLayer` / `registerShapeType` / `registerThreeRenderer` / the mutating `scene` methods |
| `blocks` | `registerTriggerBlock` / `registerActionBlock` / `blocks.*` |
| `physics` | `physics.*` |
| `data` | `data.*` (the MOD's own data) |
| `data.others` | Read and write other MODs' data |
| `events` | `on` / `off` / `once` / `physics.on` |
| `network` | `libraries.load` / `declare` / `get` |
| `tabs` | `tabs.register` / `unregister` / `open` (`tabs.getActive` / `list` need no permission; `tabs.onChange` needs `events`) |

`registerMod` / `toast` / `setStatus` / `redraw` / `getBounds` / `getCenter` / `getAsset` / `log` / `getModInfo` / `settings.*` can be used without any permission.

**Namespaces** (only for MODs that write `permissions`): The ids passed to `registerTool` / `registerBrush` / `registerUI` / `registerFileMenuItem` / `registerShapeType` / `registerTriggerBlock` / `registerActionBlock` /
`blocks.register` / `blocks.registerCategory` must start with the MOD name (`my_mod_xxx` or `mod_my_mod_xxx`; `.` `:` `-` separators are also accepted). Otherwise `ModNamespaceError` is thrown.
`data` calls that target a MOD name other than your own are stopped (unless you have `data.others`).

**Error isolation and shutdown** (applies to all ZIP MODs): If a callback a MOD passed in (tools, brushes, shape rendering, UI, a block's `code`, handlers for `api.on` / `physics.on`, or a `data` migration) throws,
it does not spread to the app and is recorded in that MOD's log. **If this happens 5 times within 10 seconds, the MOD is stopped** (its subscriptions are removed and its callbacks no longer run).
A failing `async` callback (a rejected Promise) is counted the same way. A single call that takes **longer than 250 ms** is also counted as an error, because long calls freeze the screen.
The MOD list shows "Stopped due to errors" with the reason, and reloading brings it back.

**Logs**: `api.log.info / warn / error / debug(...)` is kept in that MOD's own log (the most recent 200 entries) and also printed to the console.
You can view and copy it with the "Log" button in the MOD list. You can also read it with `api.getModLogs(modId)` / `api.getModInfo(modId)` (permissions, stopped state, error count).

**The MOD's own handle**: Only **while your `main.js` is running**, `window.AnimationApp` is a handle dedicated to that MOD (it adds `api.modId` and `api.log`).
Keep it at the top of `main.js` with `const api = window.AnimationApp;` The name **`AnimationApp` itself** inside your code is also fixed to that MOD's handle, so even if you write `AnimationApp.xxx` after a `setTimeout` or an `await`, permissions, logging and error isolation still apply (`const AnimationApp = window.AnimationApp;` also works). However, if you explicitly read `window.AnimationApp` after `main.js` has finished, you get the real object, which bypasses the handle.

**Protecting the window** (only for MODs that declare `permissions`):
- The app's API cannot be overwritten (`AnimationApp.registerUI = ...`, `delete AnimationApp.toast`, `physics.xxx = ...`, and so on; `ModPermissionError`). Assigning a new name goes into a per-MOD store and does not affect other MODs or the app. Legacy MODs without `permissions` can still overwrite as before, but a warning is logged.
- A MOD that has `shapes.read` but not `shapes.write` receives **copies** of what `getSelected` / `getLayers` / `getObjectsBy*` / `getSceneSnapshot` / `scene.find・get・…` return, and of the contents of events delivered through `api.on` (changing them does not reach the real data). Declare `shapes.write` to get the real references.

**Other limits** (apply to all MODs): `api.log` accepts up to 100 entries per second (the rest are omitted, and that is recorded in the log). At install time, the `id` in mod.json may contain only ASCII letters, digits, `_`, `-` and `.` (start with a letter or digit, up to 64 characters); the ZIP may be up to 30 MB, 500 files and 80 MB unpacked; paths containing `..` are not imported.


---

## settings — MOD settings

If you declare the setting items of a MOD, a **"Settings" button appears in the MOD list** and the items can be edited in the app's own design. Values are stored per MOD in the user's browser (localStorage) and are **not put into the project file** (for per-project data, use `api.data`). No permission is required.

```js
const api = window.AnimationApp;
api.registerMod({ id: 'my_mod' });
api.settings.declare({ title: 'My MOD', fields: [
  { key: 'speed', type: 'number', label: 'Speed', default: 5, min: 1, max: 10, step: 1 },
  { key: 'on',    type: 'boolean', label: 'Enabled', default: true },
  { key: 'mode',  type: 'select', label: 'Mode', options: [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }] }
] });
api.settings.onChange(e => api.log.info(e.key, '→', e.value));   // change notification
const speed = api.settings.get('speed');
```

| Field option | Meaning |
|---|---|
| `type` | `boolean` / `number` / `range` (slider) / `string` / `select` (needs `options`) / `color` (`#rrggbb`). If omitted, it is chosen from the type of `default` |
| `label`, `description` | The name and the supporting text shown on screen |
| `default` | The default value (if omitted, the default for the type: false / min or 0 / the first option / `#ffffff` / empty string) |
| `min`, `max`, `step` | Range and step for `number` and `range`. Out-of-range values are **clamped** |
| `maxLength` | Maximum length of a `string` (default 1000) |

| Method | Meaning |
|---|---|
| `declare(schema, {title})` | Declares the setting items (an array, or `{ title, fields }`). An invalid declaration throws `TypeError` |
| `get(key)` / `getAll()` | The current value (the saved value, or the default if none) |
| `set(key, value)` | Changes a value. Returns the value adjusted to the type and range, and calls `onChange` if it changed |
| `reset(key?)` | Returns to the default (all keys if `key` is omitted) |
| `onChange(fn)` | `fn({ key, value, oldValue, modId })`. Returns a function that unsubscribes. An exception is counted as a MOD error |
| `open()` | Opens the settings dialog. On OK it saves the changes and returns `{key: value}`; on cancel it returns `null` |
| `has()` / `getSchema()` | Whether it has been declared / a copy of the declaration |

Through the MOD's own handle (`api`), `modId` is filled in automatically. The real object that does not go through the handle (`AnimationApp.settings`) takes **`modId` as the first argument**, as in `get(modId, key)`.
Settings are kept when a MOD is uninstalled (they are available again if you reinstall it).

---

## dialog — dialogs and forms

Shows dialogs in the app's design instead of `window.alert` / `confirm` / `prompt`. All of them return a Promise, and Esc or a click on the background counts as cancel. **The `ui` permission is required.** Text is **not interpreted as HTML**.

| Method | Returns |
|---|---|
| `dialog.alert(message \| { title, message })` | `void` (when closed) |
| `dialog.confirm({ title, message, okLabel, cancelLabel, danger })` | `true` / `false` |
| `dialog.prompt({ title, message, value, placeholder, okLabel })` | The entered text; `null` on cancel |
| `dialog.form({ title, message, fields, values, okLabel })` | `{ key: value }`; `null` on cancel |

`fields` is written the same way as for `settings.declare`, and `values` gives the initial values.

```js
const r = await api.dialog.form({ title: 'Make stars', fields: [
  { key: 'n', type: 'number', label: 'Count', default: 5, min: 1, max: 50 },
  { key: 'col', type: 'color', label: 'Color', default: '#ffcc00' }
] });
if (r) makeStars(r.n, r.col);
```

## Revoking permissions later

From the "Permissions" button in the MOD list, the **user can later** turn off permissions a MOD may use (for a MOD that declares them, from within the declared permissions; for a legacy MOD without `permissions`, from the full set).

- An operation that needs a revoked permission is stopped with `ModPermissionError` when used (the log records "the user has not allowed the permission").
- Revoking `events` / `physics` **immediately unsubscribes** that MOD's subscriptions. Buttons and the like it added to the screen disappear on reload.
- A legacy MOD is treated as "permissions are checked" from the moment a permission is revoked, and shape reads become copies (when `shapes.write` is revoked). Namespace checks apply only to MODs that declare permissions.
- The setting is stored in the user's browser, per MOD. "Reset to defaults" or allowing everything restores it.
- In `api.getModInfo(modId)`, `permissions` is the set of permissions currently usable (revoked ones excluded), and `declaredPermissions` is the set the MOD declared.

---

## Distribution: checksums, signatures, and updates

**Confirmation at install time**: When you install a MOD that matches any of the following, its contents are shown for confirmation.

- It declares permissions (`permissions`), it has a signature, it has `isolation: "sandbox"`, or a MOD with the same id is already installed (an update).

The confirmation shows the MOD's name and version, its permissions, **what the update does** (`ver 1.0.0 → ver 1.1.0 (newer version)` / same version / reverting to an older version), the signature status, and the ZIP's **SHA-256**.
You can compare the SHA-256 with the value the distributor publishes. A MOD that is installed for the first time with neither a signature nor a permission declaration is installed without confirmation, as before.

**Signature (optional)**: ECDSA (P-256 / secp256r1) + SHA-256. Put `signature.json` at the root of the ZIP (next to `mod.json`).

```json
{ "format": 1, "alg": "ECDSA-P256-SHA256", "publisher": "Publisher name",
  "publicKey": "Public key (base64 of SPKI DER)", "signature": "Signature (base64 of the 64-byte r‖s)" }
```

What is signed is the following string (UTF-8). It lets you confirm that all the MOD's files, its id, and its publisher belong to the key's owner. Changing even one character makes it invalid.

```
WAM-MOD-SIGNATURE-1
id: <id in mod.json>
publisher: <publisher name>
<SHA-256 of each file (hex)>  <relative path inside the ZIP>      <- in ascending path order; excluding signature.json, __MACOSX, and files starting with "."
```

- **If the signature is invalid** (contents tampered with, public key swapped, corrupted signature), installation is stopped. A MOD without a signature can still be installed, as before.
- **Who owns the key** cannot be told from the signature alone. Compare the "key fingerprint" in the confirmation dialog with the value the distributor publishes. For a publisher you see for the first time, ticking the checkbox remembers it as a **trusted publisher**.
- **Update protection**: If the previous version had a signature but this one does not, or the key differs from the previous version, a warning is shown and you are asked to confirm (against impersonation and takeover). A warning is also shown when reverting to an older version.
- "Info" in the MOD list shows the checksum, signature, fingerprint, and install date and time (you can also remove trust in a publisher there).
- Signing and verification use the browser's `crypto.subtle`. In environments where it is unavailable (for example, when the page is opened over http), checksums and signatures cannot be checked.

**Signing tool** (`tools/mod-sign.mjs`; requires Node.js 18 or later and `npm i jszip`):

```
node tools/mod-sign.mjs keygen mykey                                  # mykey.private.pem (private key; never hand it out) and mykey.public.json (safe to publish)
node tools/mod-sign.mjs sign my_mod/ --key mykey.private.pem --publisher "Your name"   # signs a folder or .zip and creates my_mod.zip
node tools/mod-sign.mjs verify my_mod.zip                             # verifies the signature and the key fingerprint
node tools/mod-sign.mjs hash my_mod.zip                               # SHA-256 of the ZIP (to put on the distribution page)
```

**Checking for updates**: If you write `"updateUrl": "https://…/latest.json"` in `mod.json`, a "Check for updates" button appears in the MOD list. Only when the user presses it and confirms the URL it will query,
the app reads `{ "version": "1.2.0", "url": "https://…/my_mod.zip", "notes": "What changed", "sha256": "…" }` (https only, no cookies or Referer sent, aborted after 8 seconds).
**It never checks automatically.** If a newer version exists, the download location and SHA-256 are shown; download the ZIP yourself and install it again (the confirmation at install time lets you compare the checksum). The server must allow CORS.

---

## Sandbox MODs (isolation)

A MOD whose `mod.json` has `"isolation": "sandbox"` and `"permissions": [...]` runs in a **separate place** from the app's page.
A normal MOD runs with the same privileges as the app, so permission checks only take effect at the "MOD API entry point" (it can touch `window` and `document` directly). A sandbox MOD is isolated by browser mechanisms.

```
App page ──(postMessage)── isolated iframe (sandbox="allow-scripts", CSP that forbids networking)
                             └─ Worker … the MOD's code runs here
```

| | Sandbox MOD |
|---|---|
| The screen (`window` / `document`), `localStorage`, the app's variables | **Cannot be touched** (they do not exist inside a Worker; the iframe's origin is `null`) |
| Networking (`fetch` / XHR / WebSocket / `importScripts`) | **Blocked by the browser** (CSP `default-src 'none'`). The `network` permission cannot be used |
| `eval` / `new Function` | Not available |
| Infinite loops | Only the Worker freezes. If it does not respond for **5 seconds**, the app stops the whole Worker (the MOD list shows "Stopped" with the reason) |
| MOD API calls | Only those that pass the allowlist and permission checks. **Every return value is a Promise** and a copy is returned (you cannot hold the real object) |
| Messages per second | Up to 3000 (stopped if exceeded) |

**Available API**: `on` / `once` (the return value is a function that unsubscribes), `toast` / `setStatus` / `redraw`, reading and writing shapes and layers (`getSelected` `getLayers` `getObjectsBy*` `getSceneSnapshot` `addShape` `addObject` `updateObject` `removeObject` `setSelectedPatch` `createLayer`, and others),
`scene.*` / `physics.*` / `data.*` / `settings.*` / `dialog.*`, `registerFileMenuItem` (only the text of `{ id, label, icon, onClick }`; the id must start with the MOD name), `log.*`, and `modId` / `apiVersion` / `eventTypes`.
**Unavailable API**: anything that draws on the screen or passes DOM (`registerUI` `registerTool` `registerBrush` `registerShapeType` `registerThreeRenderer` `getUIArea` `getAsset`), `blocks.*` and `registerTriggerBlock` / `registerActionBlock`, and `libraries.*`. Calling them is rejected with `ModSandboxUnsupported`.
`style` and `assets` cannot be bundled (they are not loaded).

```js
// main.js (runs inside the Worker; writing window.AnimationApp refers to the same thing)
const id = AnimationApp.modId;
AnimationApp.on('shapeAdd', async e => {
  const n = ((await AnimationApp.data.get(id, 'count')) || 0) + 1;
  await AnimationApp.data.set(id, 'count', n);
  AnimationApp.toast('ti-plus', 'Shape number ' + n);
});
AnimationApp.registerFileMenuItem({ id: id + '_reset', label: 'Reset count', icon: 'ti-refresh', onClick: () => AnimationApp.data.set(id, 'count', 0) });
```

> **How safe is it**: It is isolated from the screen, storage, networking, and the app's variables, but this is a protection built on browser mechanisms, not "absolutely safe".
> For example, browsers have communication channels that a CSP cannot block, such as WebRTC. The basic rule is not to install MODs you do not trust.
> Only a "sandbox MOD" is isolated; a legacy MOD without `isolation` runs in the same place as the app, as before.

---

## tabs — Custom tabs

A MOD can add its own tabs to the tabs at the top of the screen (Design / Coding / Text Editor / Canvas). When the tab is opened, a full-screen dedicated area (a container) appears, and you can build any screen you like in it.
The permission is `tabs` (`getActive` / `list` need none; `onChange` needs `events`). A MOD that declares permissions must start the tab `id` with the MOD name (such as `my_mod_notes`).

```js
const api = window.AnimationApp;
api.tabs.register({
  id: 'my_mod_notes', title: 'Notes', icon: 'ti-notebook', tooltip: 'Notes for this project',
  render(container) { container.innerHTML = '<textarea id="t"></textarea>'; },        // once, the first time it is opened
  onShow(container, info) { /* every time it is opened. info = { id, previous } */ },
  onHide(container) { /* every time you move to another tab */ }
});
api.tabs.open('my_mod_notes');
api.tabs.onChange(e => console.log(e.previous, '→', e.id));
```

| Method | Description |
|---|---|
| `register(spec)` | Adds a tab. Returns `true` if added, `false` if the same `id` already exists. Throws `TypeError` if the `id` is invalid (starts with a letter; ASCII letters, digits, `_`, `-`; up to 64 characters; the built-in `design` `coding` `editor` `canvas` are not allowed) |
| `unregister(id)` | Removes **a tab you added**. If it is open, returns to Design. Returns `true` if removed |
| `open(id)` | Opens a tab (built-in tabs too). Returns `false` for a nonexistent `id` |
| `getActive()` | The `id` of the tab currently open (built-in ones are `design` / `coding` / `editor` / `canvas`) |
| `list()` | A list of built-in and custom tabs `[{ id, title, icon, builtin, owner, active }]` |
| `onChange(fn)` | When the tab is switched, `fn({ id, previous })`. Returns a function that unsubscribes (same as `api.on('tabChange', fn)`) |
| `getContainer(id)` | The screen (DOM) of **a tab you added**. `null` for other MODs' tabs |

Fields of `register`: `id` (required), `title` (up to 30 characters; defaults to `id`), `icon` (a Tabler Icons name such as `ti-star`; defaults to `ti-puzzle`), `tooltip`, `after` (place it after this tab; the `id` of a built-in or custom tab; defaults to the very end), `render` / `onShow` / `onHide`.

- While a custom tab is open, the Design screen's shortcuts (delete, switching tools, etc.) do not work (same as Coding and Canvas).
- Exceptions in `render` / `onShow` / `onHide` do not spread to the app and are counted as MOD errors.
- When the MOD stops, or the `tabs` permission is revoked, that MOD's tabs disappear.
- Not available to sandbox MODs.
- Sample: `mod-samples/tab_notes` (a notes tab. It saves to `api.data` and follows Undo / Redo too).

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
