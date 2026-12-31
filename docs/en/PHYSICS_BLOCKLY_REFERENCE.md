# Physics Block Reference

[日本語](../PHYSICS_BLOCKLY_REFERENCE.md) | English

The Coding tab toolbox has 6 categories. All existing blocks remain. Because the app UI is Japanese, block names are given as English description (日本語ラベル).

## Physics (物理演算)
Make grabbable and throwable (つかんで投げられるようにする) / Set movement to … (動き方を〜にする) (free (自由) / no rotation (回転しない) / left-right only (左右にだけ) / up-down only (上下にだけ) / spin in place only (その場で回るだけ)) / Set gravity to … (重力を〜にする) / Set velocity to … (速度を〜にする) / Add … to velocity (速度に〜を加える) / Apply force (力を加える) / Apply torque (回転力を加える) / Set angular velocity to … (角速度を〜にする) / Explosion (爆発) (the object used as the center does not move itself; to push an object, explode around a different one) / Fix (固定) / Release fixed (固定を解除) / Reset to initial state (初期状態に戻す) / Pause physics (物理演算を一時停止) / Resume (再開)

## Physics Events (物理イベント) (triggers)
On collision (衝突したとき) / On collision with … (〜に衝突したとき) (specify the other shape) / On destroyed (破壊されたとき) / On partially broken (部分的に壊れたとき) / On cracked (ひびが入ったとき) / On repaired (修復されたとき) / When durability drops to … % or less (耐久力が〜%以下になったとき) / On rope cut (ロープが切れたとき) / On grabbed (つかんだとき) / On released (離したとき)

- "Durability is … % or less" fires **once, at the moment** it drops below the value (it fires again if the shape is repaired above the value and then drops again).
- Each event is guarded against re-entry during execution and limited to 20 times per second (to prevent infinite chains).

## Material (マテリアル)
Set material to … (素材を〜にする) / Set mass / density / friction / bounce to … (質量 / 密度 / 摩擦 / 反発を〜にする) (changed at runtime; "Reset to initial state" restores the originals)

## Destruction & Durability (破壊・耐久力)
Deal damage (ダメージを与える) / Repair (修復する) / Set durability to … (耐久力を〜にする) / Restore … (〜回復する) / Break partially (部分的に壊す) / Destroy (破壊する) / Add cracks (ひびを入れる) / Material strength (素材の強度) / Auto-break speed (自動破壊速度)

## Rope & Spring (ロープ・バネ)
Connect with spring (バネでつなぐ) / Connect with rope (ロープでつなぐ) / Cut rope at …% (ロープを〜%で切る) / Detach (外す) / Rope thickness and color (ロープの太さと色) / Spring stiffness and damping (バネの硬さと減衰)

## Physics Info (物理情報) (value blocks)
Durability (耐久力) / Max durability (最大耐久力) / Durability % (耐久力%) / Mass (質量) / Speed (速さ) / Horizontal velocity (横速度) / Vertical velocity (縦速度) / Angle (角度) / Angular velocity (角速度) / Impact strength (衝突の強さ) / Impact energy (衝突のエネルギー) / x / y / Is broken (壊れている) (boolean) / Is fixed (固定されている) (boolean)

These combine directly with the standard "if (もし)", comparison, variable, and math blocks. Pointing at a shape that does not exist or has been deleted does not cause an error; nothing happens (values are 0 / false).

Block counts: 34 actions (18 existing + 16 added; including movement restrictions), 10 events (1 existing + 9 added), 15 values.
59 blocks in total.

## Touch triggers (triggers that do not use physics)
These are ordinary blocks in the Triggers category.
- **When the mouse pointer touches X (マウスポインターが〇に触れたとき)**: fires once at the moment the pointer (a finger on touch screens) enters the shape.
- **When X touches Y (〇が△に触れたとき)**: fires once at the moment the two shapes start overlapping. If they separate and overlap again, it fires again. The check uses the bounding rectangle of each shape, so it is a bit wider for rotated shapes. For true physics collisions, use "On collision (衝突したとき)".

## Movement restrictions
"Set movement of X to … (〇の動き方を〜にする)" restricts how a body moves.
- **Free (自由)**: moves normally.
- **No rotation (回転しない)**: position is free, but it does not tilt.
- **Left/right only (左右にだけ動く) / Up/down only (上下にだけ動く)**: moves only along a rail (and does not rotate). The height (position) at the moment the block is used is the reference.
- **Spin in place only (その場で回るだけ)**: position stays fixed and it only rotates (it cannot spin while resting on the floor; use it as a rotation axis for something placed in mid-air).
"Reset to initial state" returns it to free.

## Input (yes/no and number) blocks
Found under "Input (入力)" in the Triggers category. Use them together with "if (もし)".
- Mouse button is pressed (マウスのボタンが押されている)
- Key X is pressed (〇キーが押されている) (Enter, Space, arrows, Shift, Ctrl, Esc, A-Z, 0-9)
- Mouse pointer is over X (マウスポインターが〇の上にある)
- X is touching Y (〇が△に触れている) (checked with the bounding rectangle)
- Mouse X / Y coordinate (マウスのX座標 / Y座標) (relative to the top-left of the canvas, in px)
