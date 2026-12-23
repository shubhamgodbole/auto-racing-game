# Ahmedabad Auto Rush

A browser racing game: drive a yellow-and-green auto rickshaw through ten Ahmedabad localities,
dodge traffic, collect coins and CNG, and chase a high score.

Plain HTML, CSS and JavaScript. There is no build step and nothing to install.

## Run it

**Quickest:** double-click `index.html`. The game runs straight from the file system.

**From a local server** (closer to how it would be hosted):

```
node tools/serve.js          # http://127.0.0.1:8080
node tools/serve.js 9000     # or pick a port
```

Any other static server works too, for example `python -m http.server`.

## Controls

| Action | Keys |
| --- | --- |
| Accelerate / brake and reverse | `W` `S` or `↑` `↓` |
| Steer | `A` `D` or `←` `→` |
| Handbrake | `Space` |
| Horn | `H` |
| Pause / resume | `P` (or `Esc`) |
| Restart the race | `R` |
| Sound on / off | `M` |
| Fullscreen | `F` |
| Start, resume, race again | `Enter` |

On touch screens, on-screen buttons appear automatically. They can be forced on or off in Settings.

Sound starts after the first click or key press, as browsers require.

## The game

- **Ten localities**, each with its own road, traffic mix, scenery, landmarks and time of day:
  CG Road, Manek Chowk, Law Garden, SG Highway, Sabarmati Riverfront, Kankaria Lake, Lal Darwaja,
  Science City, Ellis Bridge and Bopal. Pick one on the map or from the cards; the live preview
  shows the street you are about to drive.
- **Traffic and obstacles:** cars, buses, trucks, bikes, other rickshaws, cows, cones and barriers.
  Crashes add damage; too much damage ends the run.
- **Fuel:** the tank drains as you drive. Green CNG cans refill it. An empty tank ends the run.
- **Power-ups:** turbo boost, shield (invincibility) and score multiplier.
- **Difficulty:** Easy, Medium and Hard, and every checkpoint makes the traffic denser and faster.
- **Garage:** spend coins on paint jobs, horns and engine upgrades.
- **Leaderboard:** the ten best runs, plus a best score per locality.
- **Settings:** driver name, difficulty, volumes, graphics quality, rendering mode, touch controls.
  The time of day (day, evening, night) can be changed on the location screen.

Progress is saved in the browser's `localStorage`. If that is unavailable (some private modes),
the game still runs and simply forgets progress when the page closes.

## Rendering modes

The game picks the best mode the browser supports and falls back automatically, so it never shows
a blank screen:

| Mode | Badge | Used when |
| --- | --- | --- |
| Three.js + WebGL | `3D · WebGL` | WebGL is available |
| Canvas 2D pseudo-3D | `2.5D · Canvas` | WebGL is missing, fails to start, or its context is lost and not restored |
| HTML + CSS | `Lite · HTML/CSS` | Canvas is not available either; a "Simplified graphics mode" banner is shown |

All three modes draw the same game: one simulation and one game loop feed whichever renderer is
active, so switching modes in the middle of a race keeps the score, position and traffic.

The active mode is shown in the small badge at the top of the screen and in Settings, where it can
also be changed by hand.

If the WebGL context is lost during a race, the game pauses and waits three seconds for the browser
to restore it. If it comes back, the scene is rebuilt and the race resumes; if not, the game switches
to Canvas 2D and carries on.

### Testing the modes

Add these to the address, for example `index.html?renderer=canvas2d`:

| Parameter | Effect |
| --- | --- |
| `?renderer=webgl` / `canvas2d` / `css` | Force a rendering mode |
| `?nowebgl=1` | Behave as if WebGL were unavailable |
| `?nowebgl=1&nocanvas=1` | Behave as if neither WebGL nor Canvas were available |
| `?autostart=sg-highway` | Skip the menu and start a race (any location id) |
| `?time=day` / `evening` / `night` | Override the time of day |
| `?nopause=1` | Do not pause when the window loses focus |

From the browser console:

```js
AAR.debug.info()             // active renderer, loop state, frame count
AAR.debug.loseContext(1000)  // lose the WebGL context and restore it after 1 s
AAR.debug.loseContext()      // lose it for good: falls back to Canvas 2D after 3 s
```

## Tests

The gameplay code has no browser dependencies, so it is tested with Node's built-in test runner
(Node 18 or newer, no packages needed). Run this from the project folder:

```
node --test
```

The tests cover the simulation (physics, collisions, fuel, damage, power-ups, scoring, difficulty),
track and location data, the game loop, and the renderer fallback chain including context loss.

All three renderers also have smoke tests that run them against a stand-in document
(`tests/fake-dom.js`): every location at every time of day, every landmark, every vehicle and
pickup, and a long run to check that nothing keeps growing. The WebGL test uses the real Three.js
scene code with a stand-in for the GPU, so it checks that scenes build without errors, not how they
look.

## Project layout

```
index.html              page, menus and HUD markup; loads the scripts in order
css/styles.css          interface styles and the HTML/CSS renderer's styles
vendor/three.min.js     Three.js r160 (if it fails to load, Canvas 2D is used)
js/main.js              wires simulation, loop, renderers, UI, input and audio together
js/core/                small shared helpers
js/game/                simulation: state, track, physics, traffic, pickups, collisions, scoring, loop
js/locations/           one data file per locality, plus the shared registry
js/render/              RendererManager and the three renderers (webgl/, canvas2d/, css/)
js/ui/                  menus and HUD, garage catalogue, saved data
js/audio/               synthesised engine, horns, effects and music (Web Audio)
js/input/               keyboard and touch input
tests/                  node --test unit tests
tools/serve.js          optional static server
```

Every script is a classic `<script>` that attaches to one global, `window.AAR`. All artwork and
sound are generated in code; there are no image or audio files.
