# Material Guide

[日本語](../MATERIAL_GUIDE.md) | English

Right-click a shape (or choose "Material & Physics (素材と物理演算)") to open the screen where you set its material, physical properties, and destruction properties.

## Materials (16 types + original fill)
All textures are generated automatically inside the app (no image files are used). The same "material + seed" always gives the same texture.
| ID | Name | Category | Bounce | Friction | Density | Strength | Crack pattern |
|---|---|---|---|---|---|---|---|
| plain | Original fill (元の塗り) | Basic | 20 | 40 | 40 | 100 | radial |
| rubber | Rubber (ゴム) | Man-made | 86 | 85 | 24 | 450 | none |
| steel | Metal (金属) | Metal | 18 | 32 | 95 | 600 | dent |
| glass | Glass (ガラス) | Mineral | 8 | 15 | 55 | 50 | radial |
| wood | Wood (木材) | Natural | 34 | 55 | 18 | 130 | grain |
| ice | Ice (氷) | Natural | 12 | 2 | 22 | 65 | radial |
| stone | Stone (石材) | Mineral | 5 | 80 | 68 | 240 | chip |
| concrete | Concrete (コンクリート) | Mineral | 4 | 75 | 70 | 200 | chip |
| brick | Brick (レンガ) | Mineral | 6 | 70 | 62 | 150 | chip |
| plastic | Plastic (プラスチック) | Man-made | 55 | 35 | 20 | 180 | radial |
| ceramic | Ceramic (陶器) | Mineral | 10 | 30 | 58 | 70 | radial |
| paper | Paper (紙) | Natural | 5 | 60 | 6 | 25 | none |
| carbon | Carbon (カーボン) | Man-made | 25 | 40 | 30 | 420 | grain |
| marble | Marble (大理石) | Mineral | 6 | 25 | 72 | 110 | radial |
| gold | Gold (金) | Metal | 12 | 30 | 100 | 480 | dent |
| copper | Copper (銅) | Metal | 14 | 35 | 88 | 440 | dent |
| foam | Styrofoam (発泡スチロール) | Man-made | 18 | 55 | 3 | 18 | none |

- The numbers are **relative values for visual effect**, not real engineering values.
- Bounce, friction, and density are in %; strength is a relative value for "how hard it is to break".

## Screen layout
1. **Material (素材)**: list (with thumbnails), preview, base color, pattern size, pattern strength, seed, randomize, and reset to defaults.
2. **Physical properties (物理特性)**: physics on/off, movable/fixed, mass, density, friction, bounce, air resistance, and rotation on/off.
3. **Destruction properties (破壊特性)**: break automatically, detection method (speed / mass and strength), strength, durability with remaining-gauge, cracks and chips, and fragment amount, lifetime, and scatter force.

Interaction rules: sections can be collapsed. Sliders and numeric fields are linked. The project does not change until you press "Apply (適用)", and "Cancel (キャンセル)" discards your edits. When several shapes are selected, **only the items you touched** are applied to all of them. Undo/Redo is supported.

## Mass and density
- If you specify a mass (greater than 0), it takes priority over density. If it is 0, mass is computed automatically as "density x area".
- Fixed bodies can also have a mass (they move with that weight when released).

## Export
The images for the materials in use are included in the exported HTML **only once** (the file does not grow no matter how many shapes use the same material).
