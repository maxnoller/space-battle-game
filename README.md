<img src="assets/icon.svg" width="64" height="64" alt="">

# Void Armada

A real-time tactical space battle game in the browser, in the spirit of classic
capital-ship RTS skirmishes. Command fleets of fighters, bombers, corvettes,
frigates, cruisers and battleships. Snipe **hardpoints** (shield generators,
engines, weapon batteries, hangars) to break enemy ships, and destroy the
enemy station to win.

All factions, ships and art are original and procedurally generated. There
are no asset downloads.

## Play

```bash
bun install
bun run dev      # http://localhost:5173
```

Pick a faction (Solar Covenant or Khar Ascendancy) and an AI difficulty, then launch.

| Input | Action |
|---|---|
| Left click / drag | Select (Shift adds, double-click selects all of that type) |
| Right click | Move / attack / target the hardpoint under the cursor |
| F, then click | Attack-move |
| H | Stop |
| Z / X / C | Unit abilities |
| Ctrl+1–9 / 1–9 | Assign / select control group |
| WASD, arrows, screen edge | Pan |
| Q / E, middle-drag | Rotate camera |
| Wheel | Zoom |
| G / Home | Center on selection / station |
| Tab | Show all hardpoints |
| Space / V | Cinematic camera (Space, V, Esc or click to leave) |
| F3 or ` | Performance panel: frame time, CPU per system, GPU time, draw calls, memory |
| - / + | Slower / faster game speed (also in the top bar) |
| Esc / P | Pause |

## Scripts

| Command | |
|---|---|
| `bun run dev` | Dev server with hot reload (Bun's HTML bundler) |
| `bun run build` | Typecheck + production build into `dist/` |
| `bun run preview` | Serve the built `dist/` on http://localhost:4173 |
| `bun test` | Simulation tests, including full headless AI-vs-AI matches |
| `bun run models` | Rebuild every ship model in Blender (see `art/blender/README.md`) |

## Layout

```
docs/DESIGN.md      genre research, feature list, roster, ship design language, balance notes
scripts/            Bun dev server and production build
art/blender/        bpy scripts that build every ship model (bun run models)
public/models/      generated ship GLBs, shared hull textures, manifest
src/sim/            deterministic-friendly simulation (no rendering)
  defs.ts           units, weapons, hardpoints, abilities, factions
  world.ts          entities, economy, capture, fog of war, commands
  combat.ts         targeting, projectiles, shield/hardpoint damage
  movement.ts       steering: strafing fighters, orbiting corvettes, capital standoff
  ai.ts             skirmish AI (expansion, counter-building, waves, focus fire)
src/render/         Three.js view: GLB ship loading (procedural fallback), effects, environment
src/input/          RTS camera + selection/command controls
src/ui/             DOM HUD, 2D overlay (health bars, hardpoint markers), minimap
src/audio.ts        WebAudio-synthesized sound effects
```

See [docs/DESIGN.md](docs/DESIGN.md) for the design notes and roadmap.
