# Destruction & Durability Guide

[日本語](../DESTRUCTION_GUIDE.md) | English

## Two ways to break
- **Break all at once by speed / impact**: when "Break automatically (自動で壊れる)" is on and the impact strength exceeds the material's strength, the shape shatters.
- **Break by wearing down durability**: when durability is set, each impact reduces it, and the shape is destroyed completely at 0.

## How durability progresses
| Remaining | Appearance |
|---|---|
| 100% | Normal |
| 80% or less | Small cracks |
| 60% or less | Cracks spread |
| 40% or less | Parts chip off (the chipped parts also disappear from the collision shape) |
| 20% or less | Larger chips |
| 0% | Total destruction (breaks into fragments that scatter) |

- "Cracks" and "partial destruction (chipping)" can each be turned off.
- Repairing restores the cracks, chips, and collision shape.

## What does not cause damage
- Simply resting on the floor, small vibrations, and merely staying in contact.
- A single collision is never counted twice.
- Fragments do not damage the original body. Extremely small fragments have no power to break other things.

## How each material breaks
Glass = radial cracks and sharp fragments, wood = cracks along the grain, stone / brick / concrete = corners chip off, metal = dents, paper / styrofoam / rubber = no cracks, deform or crumble finely, and so on. See [MATERIAL_GUIDE.md](MATERIAL_GUIDE.md) for the material table.

## What is not possible (known limitations)
- Effects such as opening holes inside, or splitting completely apart from the middle, are not supported. Only partial destruction (chipping) of the outer edge is available.
- Up to 160 fragments can exist at once. Beyond that, the oldest ones disappear first.
- Physics applies to rectangles, circles, triangles, polygons, lines, text and groups (sticky notes, pen, brush and single images are excluded). Triangles and the like break in their real shape; a group breaks as the convex hull of its members.
