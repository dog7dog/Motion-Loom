# 🎬 Motion Loom

[日本語](README.md) | English

**Motion Loom** is a browser-based tool for building web pages with motion.

Place shapes and text on the canvas, then assemble blocks to set up interactions such as
**"on click" / "when scrolled into view" → "scale up" / "fade"**. The result can be exported as working **HTML + CSS + JavaScript**.

The preview runs the same code that gets exported,
so you never hit "it worked in the tool but not after I copied it."

No server is required. Just open `index.html`.

> Note: the app UI is Japanese-only. UI labels are shown as `English description (日本語ラベル)` the first time they appear.

---

# 📸 Screenshots

|Screen|Description|
|----|----|
|![App overview](docs/images/01-app-overview.jpg)|**App overview** — Selecting a shape shows its properties on the right and layers on the left. Shown with the sample "Cosmetics brand intro page" open.|
|![Design screen](docs/images/02-design.jpg)|**Design** — Layer rectangles, circles, text, and more to make illustrations or pages (sample: "Cafe website").|
|![Blockly coding](docs/images/03-blockly-coding.jpg)|**Coding** — Assemble blocks such as "when clicked → scale up"; the generated code appears on the right.|
|![Monaco editor](docs/images/04-text-editor.jpg)|**Text editor** — View the generated code or write JavaScript directly.|
|![Animation preview](docs/images/05-animation-preview.jpg)|**Canvas (preview)** — The same CSS/JS you export runs live (sample: "App promotion page").|
|![Sample gallery](docs/images/06-sample-gallery.jpg)|**Sample gallery** — 42 works (including physics, materials, and destruction). Filter by keyword, difficulty, and category; beginner-friendly ones are marked "Recommended".|
|![AI assistant](docs/images/07-ai-assistant.jpg)|**AI** — Give instructions in Japanese to generate Canvas code. It is safety-checked in a separate thread before running (shown with no API key registered).|
|![MOD manager](docs/images/08-mod-manager.jpg)|**MOD manager** — Install from ZIP, enable/disable, and delete (sample MOD "Neon MOD").|

---

# 🧭 The 4 Tabs

Switch where you work with the tabs at the top of the screen.

|Tab|Role|
|----|----|
|🎨 **Design (デザイン)**|Place and edit elements|
|🧩 **Coding (コーディング)**|Build motion with blocks (Blockly)|
|📝 **Text Editor (テキストエディタ)**|View generated code or write JS directly (Monaco)|
|🖥 **Canvas (キャンバス)**|A preview where the generated CSS/JS runs on the real DOM (the playback bar lets you advance partway)|

The basic flow is Design → Coding → check on Canvas → Export.

---

# ✨ Main Features

## 🖌 Design

Shapes

- Rectangle (rounded corners supported)
- Circle
- Triangle
- Polygon (adjustable number of sides)
- Line (dashed style supported)
- Text (font and size; double-click to edit in place)

Drawing

- Pen
- Brush
- Eraser

Editing

- Select, move, resize, rotate
- Separate fill and stroke colors (rectangle, circle, triangle, polygon)
- Opacity
- Group / ungroup
- Bring to front / send to back
- Copy / paste / delete
- Undo / Redo
- Rulers and snapping
- Change canvas size / background color
- **Drag to extend the page height** — Drag the bar at the bottom edge of the canvas downward to make a tall page.
  Snaps in 10px steps (1px with Shift); double-click to trim to the bottom-most shape.
  Pages longer than the screen can still be edited by scrolling.
- **Page divider lines** — A line is drawn every screen height, labeled with the wrap position and px, such as "Page 2 / 500px"
  (use it together with the `◯ページごとにスクロールしたとき` (when scrolled every ◯ pages) trigger).
- **Fit one page to the preview** — The monitor button at the bottom left sets the size of the preview window in a separate tab
  as exactly one page (canvas width + divider spacing).
  If the window is open it uses its size; otherwise it opens full-screen and measures.
- **Page-by-page snap scrolling** — The magnet button at the bottom left. Scrolling stops cleanly one screen at a time.
- **Stick to screen** — A checkbox in the properties panel. Lets you make headers
  or follow buttons that stay in place while scrolling.

Images

- Insert (file picker / drag & drop / paste from clipboard)
- Paste images dragged from the browser or image URLs
- Copy the selected image to the clipboard (paste into other apps)
- Resize, rotate, and layer them just like shapes

> Images are embedded in the project as data URLs,
> so you don't need to carry external files after exporting HTML.

---

## 🎬 Interaction (Trigger → Action)

Specify "on which element", "when what happens", "which element", and "how it moves".
Since the trigger source and the target are held separately,
you can build cases like **"pressing a hamburger button opens a different menu."**

### Triggers (15 standard + 10 physics events)

|Type|Meaning|
|----|----|
|`click`|When clicked|
|`dblclick`|When double-clicked|
|`hover`|While the mouse is over it|
|`touch`|When the mouse pointer touches the shape (once per touch)|
|`overlap`|When shape A touches shape B (once at the moment they overlap)|
|`press`|While pressed|
|`inview`|When scrolled into view|
|`load`|When the page is displayed|
|`key`|When a key is pressed|
|`scroll`|When scrolled to a specified amount|
|`scrollpage`|Each time scrolled by ◯ pages (one screen each)|
|`timer`|At fixed intervals|
|`scrollany`|On every scroll (use together with branching)|
|**`scrollview`**|**In sync with the shape passing through the screen (scroll-linked)**|
|**`scrollprogress`**|**In sync with the scroll of the whole page (scroll-linked)**|

> For physics events (when broken, when cracked, when durability drops to ~%, when a rope is cut, when grabbed, and 5 more — 10 in total), see the [Physics Block Reference](docs/en/PHYSICS_BLOCKLY_REFERENCE.md).
> Blocks in the "Input" category (mouse is pressed, ◯ key is pressed, pointer is over ◯, ◯ is touching △, mouse coordinates) are used together with "if".

### Actions (33 blocks)

**Actions** — change one state

|Type|Meaning|
|----|----|
|**`変形`** (transform)|**Match the position, size, and angle of another shape all at once (like PowerPoint Morph)**|
|`scale`|Scale up / down|
|`rotate`|Rotate|
|`move`|Move|
|`skew`|Skew|
|`flip`|Flip horizontally / vertically|
|`fade`|Change opacity|
|`show` / `hide`|Show / hide|
|`blur`|Blur|
|`brightness`|Brightness|
|`grayscale`|Grayscale|
|`saturate`|Saturation|
|`hue`|Hue shift|
|`glow`|Add a shadow|

**Appear** — bring in something that is not yet visible

Fade in / slide in / grow in / pop / spin in / flip in / unblur

**Exit** — disappear

Fade out / shrink away / move away

**Keep moving** — repeat

Pulse (scale up and down) / spin / sway / keep shaking / pendulum / blink / bounce /
**move along a line (path)**

> Repetition lets you choose a **count** (0 = forever) and **one-way / round trip**.
> A path uses a line drawn with the pen or line tool as its route. You can hide the line
> in the layers panel.

> Anything that moves position is specified as **X ◯px, Y ◯px** (right is +, down is +).
> Diagonal motion is written the same way.

> **Transform** is specified as "transform A into B's position and size". B is a destination marker
> and can be hidden in the layers panel (only its position is used).
> If you move the marker, the destination follows.

For "keep moving" blocks, combined with `load` they run forever from the start,
with `hover` only while hovered, and with `click` they toggle start / stop.

### Page Operations

Scroll to a specified element / return to top of page / open a link / wait ◯ seconds / undo

**Value blocks** (return a number)

- `スクロールしたpx` (scrolled px) — distance from the top. The top is 0
- `スクロールしたページ数` (scrolled pages) — one screen counts as one page. Choose integer or decimal
- `画面の高さ(px)` (screen height in px) — the height of the viewer's one screen

Combined with branching, loops, variables, and functions (standard Blockly),
you can build sequenced animations and conditional motion.
For example: "**on every scroll** → if `スクロールしたページ数` = 1 → scale up".
Values are read at that moment, so **combined with `ページが表示されたとき` (when the page is displayed),
the check runs only once at load time**. To react to scrolling, use
`スクロールするたびに` (on every scroll).

### Repeat Modes (toggleMode)

|Mode|Behavior|Default triggers|
|----|----|----|
|`once`|Fires once and keeps that state|`load`|
|`hold`|Active only while the condition is true; reverts automatically when it ends|`hover` / `press`|
|`toggle`|Switches the state ON / OFF|`click` / `dblclick` / `inview` / `key` / `scroll` / `scrollpage` / `timer`|
|`scrub`|Motion progresses with scroll position rather than time|`scrollview` / `scrollprogress`|

> Scroll-linked motion works with CSS alone (`animation-timeline`). For browsers
> that don't support it, equivalent JS is exported alongside.
> Combined with "keep moving" blocks or paths, you can make motion that traces a line as you scroll.

Each block lets you set duration, delay, **easing**, and **stagger**.
There are 9 easings (smooth / constant speed / **overshoot and return** / **burst out** /
**spring-like wobble then settle** / **steppy**, and more).
**Stagger** delays the children one by one when the target is a group
(e.g. "cards appear 0.1 seconds apart").
For "keep moving" blocks, the duration field is the seconds per cycle.

Scale, rotate, move, blur, and brightness are each written to their own CSS variables and composed,
so several can be layered on one element. A warning appears in the Coding tab
only when multiple blocks compete for the same property.

---

## Materials and Physics
> Became an official feature in RC3. See the [Physics Guide](docs/en/PHYSICS_GUIDE.md), [Material Guide](docs/en/MATERIAL_GUIDE.md), [Destruction and Durability Guide](docs/en/DESTRUCTION_GUIDE.md), [Physics Block Reference](docs/en/PHYSICS_BLOCKLY_REFERENCE.md), and [Performance](docs/PHYSICS_PERFORMANCE.md) (Japanese). 16 materials (patterns are auto-generated), stepwise destruction as durability goes 100→0%, ropes and springs, 59 physics blocks (including movement restrictions), and 17 samples.


Load the [material experiment](examples/material-lab.mlc) with "File → Open (ファイル → 開く)" and switch to "Canvas (キャンバス)": five balls fall from the same height. To try again, press replay on the playback bar.

1. In Design, select a rectangle, circle/ellipse, triangle, polygon, line, text or a group and open "Materials and Physics (素材と物理演算)" in the properties.
2. Choose one of rubber, metal, wood, ice, stone, or glass. "Regenerate (再生成)" changes the pattern; the same seed value reproduces a pattern. "Original fill (元の塗り)" removes the pattern.
3. Set balls to "Falls (落下する)" and the floor to "Fixed (scaffold) (固定する（足場）)". Choose "None (なし)" to change only the appearance. Bounce, friction, and density are relative values for visual effect.
4. After "Apply (適用)", play it on the canvas. The original position and settings are saved in the .mlc. If there are moving bodies, Matter.js 0.20.0 (MIT; license inside AppCore/vendor/matter-0.20.0.js) is bundled into the HTML.

The physics area is the four edges of the page. Screen-fixed shapes are excluded. Triangles, polygons, lines and text collide with their real shape (a line is a thin rectangle), and a group moves as one body whose collision shape is the convex hull of its members (concave parts are filled in). Rounded rectangles are approximated as rectangles and ellipses as polygons for collisions. Visual moves and transforms made with Blockly are not reflected in collision detection. Physics supports pause, play, and replay, but does not support jumping in time with the playback-position slider.

To run the tests, after preparing dependencies, run `node tests/materials.mjs chromium` (or webkit / firefox) from the repository root.

### Controlling Physics with Blockly

Load the [physics blocks example](examples/physics-blocks.mlc) with "File → Open", then click the red ball on the canvas: it flies right and stops at the wall. Press Enter to return it to its original position. You can also try the [exported HTML](examples/physics-blocks.html).

To build your own, select a rectangle, circle, or ellipse and set "Falls" or "Fixed (scaffold)" under "Materials and Physics". Drag blocks from "Coding → Physics (コーディング → 物理演算)" and connect them under a trigger.

- **Gravity** acts on everything. Normally X=0, Y=1. Setting both to 0 gives zero gravity. Existing velocity is kept.
- **Set / add velocity** is in px/second. Right and down are positive. To launch upward, put a negative value in Y.
- **Fix / unfix** stops or releases a body. For a fixed body, unfix it first and then specify its velocity.
- **Reset to initial state** restores the target's position, angle, and fixed state, and stops velocity and rotation. Global gravity is unchanged.
- **On collision** fires when contact with another body or the page edges begins. It does not repeat while in contact; it fires again if they separate and hit again.

Run the behavior test with `node tests/physics-blocks.mjs chromium`. webkit and firefox are also supported.

### Throw, Explode, Destroy, Spring, Rope

In the [physics playground (HTML)](examples/physics-playground.html), drag and release the red, wood-grain, and light-blue balls. The metal button at the bottom right triggers explosion and destruction, the Space key disconnects, and the Enter key restores. Open the [editable .mlc](examples/physics-playground.mlc) to see how the blocks are assembled.

Using shapes with motion set in "Materials and Physics", add the following blocks from "Coding → Physics".

| Block | How to use |
| --- | --- |
| Make grabbable and throwable | Connect to "when page is displayed". Fixed bodies can't be grabbed. Releasing while moving throws it. |
| Explosion | Accelerates bodies within the radius outward from the center. The center itself and fixed bodies don't move. |
| Destroy | Removes the target and replaces it with physics-enabled fragments. Fragments disappear after 3 seconds, up to 160 at once. When combined with an explosion, explode first. |
| Spring | Connects the centers of two different bodies, with a specified rest length and stiffness. Fixing one end makes it an anchor. |
| Rope | Connects bodies at both ends with a chain of short rigid segments. It bends when something hits it midway, and between two fixed points it can catch falling objects. |
| Detach all springs and ropes | Releases the connections of the selected body. Reconnecting the same two bodies replaces them with the latest settings. |

Destruction also releases connections. After restoring bodies with "Reset to initial state", run the needed connection blocks again. Replay in the preview also plays the whole work from the start. Run the test with `node tests/physics-playground.mjs chromium` (or webkit / firefox).

### Rope and Wood Experiment

[Open the demo](examples/rope-fracture.html) · [Editable .mlc](examples/rope-fracture.mlc)

When the wood lands on the rope, click the wood to break it. "Retry (やり直す)" restores it, and "Detach rope (ロープを外す)" lets it fall to the floor. To use the keyboard, first click a blank area inside the canvas.

- The rope is approximated with a 6px thickness and up to 100 segments. Segments of the same rope do not collide with the bodies at its endpoints. Extremely thin bodies, fast movement, or heavy loads can cause tunneling or stretching.
- "Destroy" splits the shape's outline with a Voronoi division. Each fragment reflects its outline, rotation, material pattern, friction, and bounce. Wood splits easily along the grain, and destroying directly under "On collision" produces fine fragments near the contact point. Fragments from the same destruction skip collisions with each other.
- HTML exported before the update contains the old physics engine. To use the new behavior, open the .mlc and export again.

### Cracking Glass, Impact Destruction, Cutting Ropes

[Glass and rope demo](examples/glass-cut.html) · [.mlc to edit in Blockly](examples/glass-cut.mlc)

When glass lands on the rope, it cracks. Click the glass to add cracks, or press "Cut rope (ロープを切る)" to drop it to the floor. "Retry" restores the glass and rope.

- Enable motion in "Materials and Physics" and enter the impact speed in px/second under "Auto-break (自動破壊)". The judgment uses the component of the approach speed at the contact point that is perpendicular to the contact surface. It is not an impact force derived from mass. It can also be set on fixed bodies.
- The default for glass is 600 px/second. It cracks at 40% (240 px/second) or more and breaks at 100% or more. Other materials default to 0. 0 disables auto-break and automatic cracks.
- Blockly's "set auto-break speed to ..." changes the threshold at runtime. "Add a crack" works regardless of material and can stack up to 5. Resetting to the physics initial state removes the cracks.
- "Cut rope at ...%" measures from the body specified first and cuts one inner node closest to that position. The rope on both sides stays attached to its anchors. Running "connect with rope" again restores it.
- Run the test from the repository root with `node tests/glass-cut.mjs chromium`. webkit and firefox are also available.

### Breaking Differently by Mass and Material Strength

[Open the 4-column drop experiment](examples/mass-strength.html) · [Editable .mlc](examples/mass-strength.mlc)

Press "Drop (落とす)" and balls of the same size fall from the same height. The two left columns vary only the ball mass; the two middle columns vary only the glass strength. Press "Reset (元に戻す)" to try again.

1. Draw a ball and a plate, and in "Materials and Physics" set the ball to "Falls" and the plate to "Fixed".
2. Enter the ball's mass. If left blank, it is computed automatically from area and density. If entered directly, physics also uses that mass, and resizing does not change it. A fixed body doesn't move, so its mass takes effect when it is unfixed.
3. Switch the plate's "Break judgment (破壊判定)" to "Mass and strength (質量と強度)". Default strengths are glass 50, ice 65, original fill 100, wood 130, stone 240, rubber 450, and metal 600. You can change the values freely.
4. Blockly's "set material strength to ..." switches to "Mass and strength" at runtime. "Set auto-break speed to ..." switches back to the classic speed-based judgment. Existing works remain speed-based.

The rough collision energy is `0.5 × reduced mass × (approach speed / 100)²`. Reduced mass is `m1 × m2 / (m1 + m2)` for two moving bodies, and the moving body's mass for a collision with a fixed body. The approach speed uses the component perpendicular to the surface at the contact point (px/second). Glass cracks at 40% or more of its strength, and all materials break at 100% or more. Depending on the ratio of energy to strength, the number of fragments and their scatter speed increase up to 2x. The numbers are relative values for animation and do not correspond to real material test values.

`node tests/mass-strength.mjs chromium` verifies the preview and the saved HTML output. webkit and firefox are also supported.

### Durability and Partial Destruction

[Drop and damage comparison demo](examples/durability.html) · [Editable .mlc](examples/durability.mlc)

Repeating "Drop ball (球を落とす)" on the left accumulates damage on the wood. The glass on the right can be broken stepwise with "+ 20 damage (＋ 20 ダメージ)". "Repair (修復)" restores durability and shape in place, and "Reset (最初に戻す)" restores even fully destroyed bodies to their original position.

1. Select a rectangle, circle, or ellipse and enable motion in "Materials and Physics".
2. Set "Durability (耐久力)" from 1 to 10000. To see the remaining amount, turn on "Show remaining durability (残り耐久力を表示)". 0 means the classic one-hit judgment.
3. With "Impact speed (衝突速度)" the baseline is the auto-break speed, and with "Mass and strength" it is the material strength. A collision equal to the baseline deals 100 damage, and half of it deals 50. Collisions under 10% of the baseline, and those with speed set to 0, are ignored.
4. When the remainder falls below or equals 80%, 60%, 40%, and 20%, cracks increase. At 40% and 20%, corners and edges on the impacted side chip off, and the hit area also shrinks. At 0, the remaining body shatters.

Blockly's "Deal damage" applies damage directly to a target with durability set. Use "Repair durability and chips" before full destruction. After full destruction, use "Reset to initial state". Only the initial settings are saved; damage during playback is not. Partial destruction approximates by shaving the outline and does not support internal holes or splitting into multiple bodies.

The verification command is `node tests/durability.mjs chromium`. webkit and firefox can also be selected.

## 📂 Layers

- Add / delete layers
- Layer folders
- Show / hide
- Reorder by dragging
- Move up / down

---

## 🌐 Three.js (WebGL) Integration API

- A canvas for WebGL rendering (`#cv-three`) is provided alongside
- Objects added with `addObject()` can be shown/locked/reordered
  in the same layers panel as 2D shapes
- `registerThreeRenderer()` notifies the WebGL side of changes to layer visibility and lock state

> Three.js itself is not bundled. Integration works by preparing (installing) a separate MOD
> that actually renders with WebGL. The sample MOD that used to be bundled (`webgl_threejs`) has been
> removed and currently does not work out of the box.

---

## 🤖 AI

- AI assistant (chat style)
- **The AI builds whole works**: from instructions like "a ball that bounces and flies when clicked" it adds shapes, physics, materials and blocks together (with confirmation, undoable as one; no code is executed)
- Multiple providers (switch between OpenAI / Gemini / Claude / Grok)
- AI-generated Canvas API code (animation presets: starry sky, fireworks, snow, fire, waves, particles, etc.)
- AI-generated Three.js code
- Preview of generated code and dangerous-word check
- Apply generated code / turn into a MOD / send to the editor
- Attach canvas images (Vision)
- Conversation history and usage statistics

No server is required. The browser sends requests directly to each provider's API,
and API keys, conversation history, and usage statistics are stored in the browser (localStorage).

### Verification Status

Because the browser calls the APIs directly, whether it works depends on whether each provider
allows browser-originated requests (CORS). The ones confirmed with a real API key are:

|Provider|Status|
|----|----|
|Gemini|✅ Confirmed|
|OpenAI|Unconfirmed|
|Claude|Unconfirmed (sends the header for direct browser calls)|
|Grok|Unconfirmed|

"Unconfirmed" does not mean it doesn't work; it means it hasn't been tried with a real key yet.
Please update this table once you have tried it. If it can't connect,
an error that includes the possibility of CORS appears in the chat field.

> ⚠ **Handling API keys**
> Keys are stored in plain text in the browser. They can be read by anyone who can use the same browser
> and by code running on this page (including installed MODs).
> Don't use this on a shared computer, and delete the key from the settings screen when finished.
> Opening via `file://` may cause some browsers to reject API requests,
> so when using AI features we recommend opening via a local server.

### Safety Measures for AI Code

- Before applying or previewing, the code is **trial-run in a separate thread (Web Worker)**; infinite loops and overly heavy code are forcibly terminated and not executed (the app itself doesn't freeze).
- It is also monitored while running, and a shape that is heavy or keeps erroring is **automatically stopped, for that shape only** (recorded in the `.mlc`).
- If the app terminates abnormally while running, the next launch starts in **AI code stopped mode**, and you can resume with "Resume AI code (AIコードを再開)" in the banner. You can also start in the stopped state with `index.html?noai=1`.
- Infinite loops that slip past the trial run cannot be prevented ([KNOWN_ISSUES](docs/en/KNOWN_ISSUES.md)).

---

## 📦 Save and Export

|Action|Details|
|----|----|
|Save (⌘S) / Open|Write / read the project as a `.mlc` file|
|**Export HTML**|Export a ready-to-run web page including CSS / JS|
|Export PNG|Export the canvas as an image|

Autosave is also supported (a backup is made only when there are unsaved changes, and restoration is offered at next launch).

---

## 🔌 MOD System

Motion Loom supports MODs.
Install a MOD as a ZIP file from your local machine
("MOD" in the toolbar → "Install MOD (MODをインストール)").
Installed MODs are stored in the browser and loaded from the next launch on.
Uninstalling asks for confirmation and then reloads the page.

No sample MODs are bundled. See the MOD SDK below for how to make one.

### MOD API

- createLayer()
- registerTool()
- registerBrush()
- registerShapeType()
- addShape()
- registerThreeRenderer()
- registerMod()
- **registerTriggerBlock() / registerActionBlock()** — Add your own trigger and
  action blocks to the Coding tab. They are new blocks that combine existing kinds (click, scroll,
  scale, move, ...), so they plug straight into toolbox display and
  CSS/JS generation.
- **physics.\*** — Operate, read, and subscribe to events of the physics (e.g. `setVelocity()` / `getBody()` / `on('broken', …)`; see [docs/en/MOD_API_REFERENCE.md](docs/en/MOD_API_REFERENCE.md) for details)
- **on() / off() / once()** — Subscribe to events for projects, shapes, selection, preview, export, and MOD enable/disable
- **data.\*** — Save and restore MOD-specific data in `.mlc` (with version migration)
- **scene.\*** — Find, bulk-update, duplicate, and group shapes and layers, with a single Undo step for a whole batch (`transaction`)
- **blocks.\*** — Add your own categories and blocks (actions, values, conditions, events) with JS generation
- **log.\*** / `mod.json` `permissions` `dependencies` `apiVersion` — MOD-specific logs, declared permissions (not a sandbox), dependent MODs, and API version
- **Revocable permissions** — Users can later turn off a MOD's permissions from the MOD list (revoking `events` / `physics` also unsubscribes immediately)
- **Undo for data** — Changes to `api.data` can be undone with ⌘Z (one Undo step together with `scene.transaction`, with a `dataChange` event)
- **Signing, checksums, and update checks** — ECDSA (P-256) + SHA-256 signatures (`tools/mod-sign.mjs`), SHA-256 shown at install time, and update checks through `updateUrl`
- **Loop guard for MOD blocks** — A `while` / `for` produced by a MOD block that runs for 3 seconds or more is stopped, in the preview and in exported HTML too
- **Sandbox MODs** — Write `isolation: "sandbox"` in `mod.json` to run the MOD isolated from the screen, storage, and networking
- **tabs.\*** — MODs can add their own tabs to the top of the screen (`api.tabs.register` / `open` / `onChange`, `tabs` permission)
- libraries.load() / libraries.declare() / libraries.get() / libraries.has() / libraries.list() (register and use external libraries)

---

## 🧩 MOD SDK

Provided as a documentation site under `docs/`.

- [Overview](docs/overview.html) (Japanese) / [Tutorial](docs/tutorial.html) (Japanese) / [API Reference](docs/api.html) (Japanese)
- API Reference ([`docs/en/MOD_API_REFERENCE.md`](docs/en/MOD_API_REFERENCE.md))
- Development Guide ([`docs/en/MOD_DEVELOPMENT_GUIDE.md`](docs/en/MOD_DEVELOPMENT_GUIDE.md))

---

# 🎓 Getting Started

- A **welcome screen** appears on first launch (New / Open a sample / How to use / Skip). You can show it again anytime from the **?** at the top right.
- **Tutorial** (8 steps in total): rectangle → Coding tab → click event → scale animation → check on Canvas → export HTML. "Show me (やってみせて)" runs it automatically, and you can close it anytime with ×.
- **42 samples** (File > Open sample (ファイル > サンプルを開く)): UI parts (button, hover card, hamburger, FAQ, toggle, modal, dropdown, FAB, card flip) / Websites (product page, portfolio, cafe, cosmetics, IT company, photo gallery, app intro) / Animation effects (fade-in title, loader, motion logo, bubble background, dashboard, opening) / Scroll (scroll reveal, parallax, scroll-linked story) / Materials, physics, destruction (17 works). Includes keyword search, difficulty and category filters, and a "Recommended" mark for beginners. All are built from ordinary shapes and blocks only, and also work as exported HTML.
- Choosing New / Open / Sample with unsaved changes shows a confirmation. Opening a broken file keeps your current work.
- **Safe mode**: `index.html?nomods=1` starts without running MODs (they remain in the MOD list as "Stopped" and can be deleted). `index.html?noai=1` starts without running AI code.
- **Version**: currently `1.0.0-rc.4` (release candidate). See Help ❓ > About (バージョン情報); the changelog is [CHANGELOG.md](CHANGELOG.md) (Japanese). The version is managed centrally in `AppCore/core/version.js`.
- **Documentation**: [Quick Start](docs/en/QUICKSTART.md) / [User Manual](docs/en/USER_MANUAL.md) (includes shortcuts, FAQ, and troubleshooting) / [Release Readiness](docs/RELEASE_READINESS.md) (Japanese) / [Known Issues](docs/en/KNOWN_ISSUES.md)

## 🧪 Tests

```bash
cd tests && npm install && npx playwright install chromium webkit firefox
node run.mjs chromium webkit firefox   # regression tests (results in tests/results.json)
node build-samples.mjs                 # regenerate samples/ from tests/samples-src*.mjs (ONLY=id,id for a subset)
node rc3-blocks.mjs chromium           # physics blocks (events, actions, values)
node rc3-rope.mjs chromium             # ropes and springs
node rc3-save.mjs chromium             # save, export, and playback controls
node rc3-samples.mjs chromium          # do the physics samples behave as described
node rc3-touch.mjs chromium            # "when touched" block and hit detection
node rc3-input.mjs chromium            # movement-mode blocks and input (boolean) blocks
node mod-physics-api.mjs chromium       # MOD API: api.physics (operations, reads, events)
node mod-lifecycle.mjs chromium         # MOD API: event subscription, MOD-specific data, bulk shape operations
node mod-blocks.mjs chromium            # MOD API: custom blocks, JS generation, kept even when the MOD is missing
node mod-guard.mjs chromium             # MOD: permissions, namespaces, error isolation, logs, dependencies
node mod-ui-api.mjs chromium            # MOD: fixed gateway, settings, dialog
node mod-dts.mjs chromium               # MOD API type definitions (docs/mod-api.d.ts) vs the runtime API
node mod-data-undo.mjs chromium         # MOD data: Undo/Redo and dataChange
node mod-perm-revoke.mjs chromium       # revoking permissions later
node mod-loop-guard.mjs chromium        # loop protection for MOD blocks
node mod-signing.mjs chromium           # checksum, signatures and update check
node mod-sandbox.mjs chromium           # sandbox MODs (isolation, blocked network, hang stop)
node mod-tabs.mjs chromium              # MOD: custom tabs (api.tabs)
node mod-custom-shape.mjs chromium      # MOD: custom shape preview and HTML export
node ai-scene.mjs chromium             # AI: validating and applying scene specs (shapes, physics, blocks)
node ai-fix-mod.mjs chromium            # AI: auto-fixing answer errors, isolated least-privilege MOD install
node phys-shapes.mjs chromium           # Physics: triangles, polygons, lines, text, groups
node group-name.mjs chromium           # Naming and renaming groups
node mod-hardening.mjs chromium         # MOD: overwrite protection, async errors, slow calls, log rate, read-only copies
node phys-lab.mjs chromium             # physics stability (tunneling, stacking, many bodies, leaks, etc.)
node phys-perf.mjs <app location> out.json chromium   # physics performance measurement (chrome can also be given as the engine)
node compat.mjs chromium               # project compatibility: old formats, huge projects, special characters, etc.
node real-browser.mjs                  # check 5 sizes x 13 screens in installed Google Chrome
APP_DIR=.. node perf.mjs out.json 5    # performance measurement (median, P95)
```

---

# 📁 Directory Structure

```text
AppCore/
├── ai/           ... AI assistant
├── canvas/       ... drawing, shapes, DOM mirror
├── core/         ... state, events, history
├── export/       ... site export
├── features/     ... feature modules
├── interactions/ ... Trigger→Action (blocks, CSS/JS generation)
├── io/           ... project save/load
├── mod/          ... MOD API and loader
└── ui/           ... toolbar, panels, text editor

samples/    ... 42 bundled samples (.mlc / thumbnails / samples.js / data/)
examples/   ... .mlc files and exported HTML for physics and material experiments (7 kinds)
tests/      ... Playwright regression tests (run.mjs) and sample generation (build-samples.mjs)
docs/       ... user manual, physics/material/destruction guides, MOD SDK, release readiness (RELEASE_READINESS.md), known issues
mod-samples/... sample MODs (neon_mod / sandbox_counter / tab_notes / custom_badge)
index.html
style.css
README.md
```

---

# 🚀 How to Launch

It runs as a static site. No server is required.

## Open directly

Just open `index.html` in a browser.

## Open via a local server (recommended)

Even when opened directly via `file://`, design, coding, save, export, samples, and MOD ZIP installation have been confirmed to work.
For AI features, a simple server is recommended, since browsers may restrict requests to external APIs.

```bash
python3 -m http.server 8000
```

Then open

```
http://localhost:8000
```

in your browser.

> The former Flask AI backend (`app.py` / `ai_api.py`) has been removed. AI features run in the browser alone, so no server is needed.

---

# 🌎 Supported Browsers

Recommended

- Google Chrome
- Microsoft Edge
- Firefox

The latest versions are recommended.

---

# ⌨ Shortcuts

## Tools

|Key|Tool|
|----|----|
|V|Select|
|R|Rectangle|
|C|Circle|
|T|Triangle|
|P|Polygon|
|L|Line|
|E|Eraser|

## Editing

|Key|Function|
|----|----|
|Ctrl + Z|Undo|
|Ctrl + Shift + Z|Redo|
|Ctrl + C|Copy|
|Ctrl + V|Paste (inserts an image if the clipboard has one)|
|Ctrl + Shift + C|Copy the selected image to the clipboard|
|Ctrl + S|Save|
|Ctrl + P|Preview in a separate tab|
|Ctrl + ]|Bring to front|
|Ctrl + [|Send to back|
|Delete / Backspace|Delete (Design screen only)|
|Esc|Deselect / end text editing (shapes are not deleted)|
|Ctrl + K|Command palette|
|Ctrl + D|Duplicate|
|Ctrl + G / Ctrl + U|Group / ungroup|
|Shift (while drawing)|Snap lines and angles|

> On macOS, ⌘ can be used in place of Ctrl.

---

# 📚 Roadmap

- Improve AppCore distribution (move to ES Modules)
- 3D output, materials, and 3D edit animation
- Shape and layer manipulation commands from the text editor
- AI image editing assistance
- Physics state snapshots (save and compare states such as at start or right after a collision) and visualization of event firing
- Show the sync state between text editor and blocks (which is the source of truth) and reduce duplicate import logs
- Show the link between `ai-code-shape_*.js` and shapes/layers, and a workflow for cleaning up unused files

---

# 🤝 Contributing

Please send bug reports, improvement ideas, and requests via Issues.

MOD development is also welcome.

---

# 📄 License

<p align="center"><a href="LICENSE"><img src="docs/images/license-mlsal-1.0.png" alt="MLSAL-1.0 — Motion Loom Source-Available License" width="420"></a></p>

Copyright © 2026 Motion Loom Project.

Released under the **Motion Loom Source-Available License 1.0 (MLSAL-1.0)**. See [LICENSE](LICENSE) for the full text (the English text is authoritative). In short (a summary; LICENSE is authoritative):

- You may redistribute and use the source and binaries as long as you keep the copyright notice, the conditions and the disclaimer.
- **Works and exported files** (HTML, CSS, JavaScript, images and so on) belong to their creators. The restrictions of this license do not apply to them.
- **MODs** may be distributed under any license their authors choose. Writing and distributing MODs and MOD frameworks that use unofficial APIs, runtime hooks, function wrappers or extensions (including mixin-like ones), or compatibility patches is also allowed. Forging signatures (ECDSA), bypassing the sandbox, and circumventing permission controls are prohibited (giving a MOD more than the permissions the user granted counts as circumventing). The software does not guarantee that any of these keep working.
- **Offering the software as a commercial or for-profit web service (SaaS) is prohibited without prior written permission.** Personal use, non-commercial hosting and non-profit mirror sites are allowed if the notices and terms stay intact.

Bundled and loaded third-party libraries follow their own licenses (Matter.js is MIT, with the full text in `AppCore/vendor/matter-0.20.0.js`; GSAP, Blockly, Monaco and JSZip are loaded from a CDN).

---

# ⭐ Motion Loom

> Design it. Trigger it. Ship it.
>
> **Canvas. Interaction. WebGL. AI.**
