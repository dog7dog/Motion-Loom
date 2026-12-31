# Physics Guide

[日本語](../PHYSICS_GUIDE.md) | English

## Basics
- The targets are **rectangles, circles, triangles, polygons, lines, text and groups** (a group moves as one body). Setting a shape to "Movable (動く)" or "Fixed (固定)" in the Material & Physics (素材と物理演算) screen makes it part of the physics simulation.
- Projects that do not use physics do not include the physics program. Projects that do include Matter.js (MIT) and its license notice in the exported HTML. It can be opened via `file://`.
- Time advances in fixed steps (1/120 s), so motion speed does not change even under heavy load. Fast bodies are automatically sub-stepped, making it harder for them to tunnel through thin walls.

## Preview and export
The same program runs in the Design screen, the Canvas preview, and the exported HTML. Pause, play, and "Restart (最初から)" in the preview are supported.

**Note (rewinding)**: Physics cannot be rewound. Moving the preview seek bar pauses physics, and "Restart" rebuilds the simulation.

## Units
- Velocity is in px/s. As a guide for force, a force of 1000 on a body of mass 25 gives about 400 px/s.
- Mass and density are relative values for visual effect.

## Limits
- Ropes and springs: up to 24 in total. Fragments: up to 160.
- About 1000 bodies still work, but it becomes heavy while they fall ([PHYSICS_PERFORMANCE.md](../PHYSICS_PERFORMANCE.md) (Japanese)).

## Using the blocks
See [PHYSICS_BLOCKLY_REFERENCE.md](PHYSICS_BLOCKLY_REFERENCE.md).
