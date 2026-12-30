# Known Issues and Limitations (1.0.0-rc.4)

[日本語](../KNOWN_ISSUES.md) | English

## Things that could not be implemented / cannot be prevented
1. **Infinite loops in AI code cannot be fully prevented.** When code is applied, previewed, or loaded, it is trial-run in a Web Worker and infinite loops are forcibly terminated (this is effective). However, code that passes the trial run but enters an infinite loop only in production (the main thread), because it depends on runtime values, time, or randomness, cannot be stopped. Browsers have no way to stop JS running on the main thread from outside. In that case, reloading makes the next launch start in "AI code stopped mode" (because a running marker remains).
2. **`ai-code` included in exported HTML** runs on the main thread of the page it is exported to. Shapes with AI disabled (`aiDisabled`) are excluded from the export, but there is no trial run or monitoring at the destination.
3. In environments without OffscreenCanvas, the trial run uses a do-nothing stand-in instead of the normal `ctx`. In environments where Workers are unavailable, no trial run is done and only runtime monitoring applies.
4. A limit and automatic stop for timers created by AI code with `setInterval` and similar are not implemented (static checks only warn).

## Physics, materials, and destruction (RC3)
- Physics applies to rectangles, circles, triangles, polygons, lines, text and groups (sticky notes, pen, brush and images are excluded). Collision shapes for triangles, polygons and groups are convex, so a group's concave parts are filled in. Material textures are not shown on triangles, polygons, lines, text or groups (only the physical values and the way they break come from the material). Rectangles with a corner radius under 8px get a collision shape with unrounded corners (larger radii are approximated with chamfers).
- **Destruction that opens holes inside, or splits an object apart from the middle, is not supported.** Only chipping of the outer edge (partial destruction) and total destruction are available.
- **Physics cannot be rewound.** Moving the seek bar pauses physics; use "Restart (最初から)" to rebuild.
- Newton's cradle transfers momentum imperfectly (the rightmost ball lifts, but not as high as in real life). The rope chain absorbs some of the motion.
- Chain reactions where objects lean and topple, like dominoes, are sensitive to spacing, friction, and density (if density is too low they stop partway). The samples are tuned to values that work.
- Dropping 1000 bodies causes about 15% load in Firefox while falling, and a momentary stutter in WebKit (`docs/PHYSICS_PERFORMANCE.md`). It returns to normal once things settle.
- Ropes and springs: 24 in total. Fragments: up to 160.
- The fragment counts for the legacy materials (rubber, steel, ice, stone) are unchanged, to preserve the appearance of existing projects.
- RC3 physics was additionally verified only on real-device Chrome 159. Physics has not been verified on real-device Safari / Firefox.

## Functional limitations
- The "X touches Y (〇が△に触れたとき)" and "is touching (触れている)" checks use the bounding rectangle of each shape (for rotated shapes and circles this is a bit wider than the real shape). For true physics collisions, use "On collision (衝突したとき)".
- Movement restrictions such as "left/right only" are implemented by resetting the position back to the original line every step. In tight situations with strong opposing pushes, slight jitter may occur.
- Physics rewind, state saving and comparison (snapshots), and visualization of event firing are not supported (candidates for the future).
- Nested groups are not supported (the FAQ sample uses stacking order instead).
- Blockly numeric fields use 0.1 steps (1.25 becomes 1.3).
- Legacy-format motions (`interactions` only) are not converted to blocks (they are kept and can be exported).
- Enabling/disabling and uninstalling MODs requires a reload (there is no mechanism to undo what a MOD added piece by piece).

## Environment and unverified items
- Real Safari was checked visually by the user (an OK report only, with no record by screen or size). Automated verification used only the WebKit bundled with Playwright. iOS Safari is unchecked.
- **Microsoft Edge is not installed**, so it is untested.
- On real-device Firefox 160, **only the startup screen was captured at 3 sizes** (operation and console checks were done with the Firefox bundled with Playwright).
- Touch devices, real mobile devices, low-spec devices, and long-running operation are untested.
- AI providers: only Gemini has been confirmed with a real key. OpenAI / Claude / Grok are unconfirmed.
- Depends on external CDNs (Blockly/GSAP/Monaco/JSZip/icons). Offline, the Coding screen shows a notice instead.

## Appearance
- At widths of 1024px or less, some toolbar buttons collapse into "⋯", and the project name and status display are abbreviated.
- Legacy modals other than `.mlc` handling (such as PNG export) have been unified to the common design, but dialogs that a MOD shows itself are up to each MOD.
