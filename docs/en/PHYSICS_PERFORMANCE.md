# Physics Performance (RC3)

[日本語](../PHYSICS_PERFORMANCE.md) | English

Measured with `tests/phys-perf.mjs` (the pre-RC3 state was extracted into a separate folder, and the same scenario was measured on both).
Scenario: in a 1280×720 area with a floor and left/right walls, N moving bodies (half circles, half squares) are dropped from the top of the screen (random numbers are fixed). We measure "while falling (3 seconds)" and "after settling (2 seconds)".
Environment: macOS, headless (Playwright). The screen refresh cap is 60Hz (120Hz for Firefox).

## Chromium (script time = ms per second. CPU is CDP TaskDuration)
The 300 and 1000 body counts are the median of 3 runs; 10, 50, 100, and 500 are single measurements. Run-to-run variation is about ±15%.

| Bodies | FPS (before→after) | Script time while falling (before→after) | CPU% (before→after) |
|---|---|---|---|
| 10 | 60→60 | 19→24 | 6→7 |
| 50 | 60→60 | 47→45 | 11→10 |
| 100 | 60→60 | 83→66 | 16→13 |
| 300 | 60→60 | 124→154 | 22→24 |
| 500 | 60→60 | 199→204 | 29→29 |
| 1000 | 60→60 | 309→382 | 41→51 |

- After settling, results are comparable (1000 bodies, after 25 seconds: before 148-216 ms/s, after 117-138 ms/s).
- Exported HTML size (no materials, physics only): 711KB→919KB at 1000 bodies (the increase is the physics runtime code and the material table). For shapes with materials, the image of each material is embedded only once, so at 100 bodies it went from 1,048KB→209KB.
- Most of the time is Matter.js collision detection (profiling shows about 20% in collision overlap tests; the app's own processing is around 4%).

## WebKit / Firefox (frame interval)
| Bodies | WebKit FPS before→after | WebKit max interval (ms) | Firefox FPS before→after | Firefox P95 (ms) |
|---|---|---|---|---|
| 100 | 60→60 | 22→18 | 119→120 | 9.2→9.3 |
| 500 | 60→60 | 22→18 | 118→119 | 9.2→8.3 |
| 1000 | 60→56.7 | 18→82 | 51→43 | 25→42 |

## Conclusion
- Up to 500 bodies, all three engines hold 60fps (120fps for Firefox).
- At 1000 bodies, while falling, Firefox drops about 15% of frames and WebKit shows a momentary stutter. The causes are the anti-tunneling processing that "subdivides steps only for fast bodies" and the check that wakes sleeping bodies (it returns to normal once things settle). We accepted this as the cost of fixing tunneling through thin walls.
- The check that wakes sleeping bodies now runs once every 4 steps instead of every step, making it lighter (this change reduced the falling phase by about 5%).

## Not measured
- Numbers on real Safari / Chrome / Firefox (automated tests are headless Playwright only).
- FPS in heavy scenarios with continuous destruction (the 160-fragment cap and lifetime-based disappearance are verified in `phys-lab.mjs`).
- Long continuous runs (tens of minutes). That timers and the DOM do not keep growing over repeated short runs is verified in `phys-lab.mjs`.
