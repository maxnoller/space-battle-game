# VOID ARMADA — Design Document

An original real-time tactical space battle game in the spirit of the space
skirmishes from *Empire at War*-style RTS games: fleets of capital ships,
frigates, corvettes and fighter squadrons slugging it out around orbital
stations, with **targetable hardpoints** as the centerpiece mechanic.

All names, factions, ships and art here are original.

---

## 1. Research: what makes this genre's space battles fun

These are the core mechanics we identified from the genre, and whether the
first build includes each one.

| # | Mechanic | Why it matters | v0.1 |
|---|----------|----------------|------|
| 1 | **Targetable hardpoints** on big ships (shield generator, engines, weapon batteries, hangars) | Signature mechanic. Knocking out a shield generator first, or the engines so a ship can't escape, is the main tactical decision. | ✅ |
| 2 | **Shields vs. hull** | Shields soak energy weapons and regenerate. Torpedoes skip shields; ion weapons strip them. This is why you need a mixed fleet. | ✅ |
| 3 | **Rock-paper-scissors unit roles** | Fighters beat bombers, corvettes beat fighters, frigates beat corvettes, bombers beat capitals, and capitals beat frigates. | ✅ |
| 4 | **Fighter squadrons** made of individual craft that dogfight and make strafing runs | Busy, cinematic fights; one squadron is one selectable unit. | ✅ |
| 5 | **Carriers and hangars** that launch fighters during battle | Capital ships and stations keep producing defenders until their hangar is destroyed. | ✅ |
| 6 | **Orbital space station** as the base: builds units, has hardpoints, defends itself, can be upgraded | Gives the battle a win condition and a tech tree. | ✅ |
| 7 | **Station tech levels** that unlock bigger ships | Gives the match a structure: early skirmishing, then capital ships late. | ✅ (3 levels) |
| 8 | **Economy** from a base trickle plus capturable mining points | Reason to spread out and fight over the map. | ⏸ station income only; mining built but switched off (`FEATURES.mining`) |
| 9 | **Population cap** | Keeps fleets readable and makes you choose units. | ✅ |
| 10 | **Unit special abilities** (power to weapons, power to shields, engine boost, tractor beam, ion pulse, torpedo barrage) | Active play and big moments. | ✅ |
| 11 | **Environment hazards**: asteroid fields, nebulae | Terrain in space. Asteroid fields block frigates and capitals, which route around them (chokepoints). Fighters, bombers and corvettes weave through, dodging individual rocks, and get +15% evasion inside. Nebulae disable shields. | ✅ |
| 12 | **Fog of war / sensor range** | Scouting matters. | ✅ |
| 13 | **Tactical camera**: tilted 3D view, pan, zoom, rotate | Lets you enjoy the spectacle and still control the fleet. | ✅ |
| 14 | **RTS controls**: box select, control groups, attack-move, formation moves, rally points | Baseline expectations. | ✅ |
| 15 | **AI opponent** that expands, builds counters, attacks and defends | Single-player skirmish. | ✅ (3 difficulties) |
| 16 | Heroes/named ships, galactic campaign layer, multiplayer, superweapons | Later. | ❌ later |

---

## 2. Factions (original)

| | **Solar Covenant** | **Khar Ascendancy** |
|---|---|---|
| Identity | Disciplined naval fleet, slab-sided grey-white hulls, blue engines | Predatory raiders, swept crescent hulls in bronze and crimson, red engines |
| Bonus | +20% shields, −10% hull | +15% hull, −15% shields, +5% damage, +5% speed |
| Weapon color | Cyan | Orange-red |

Both factions have the same roles, with different stats and models.

## 2a. Ship design language

The ship models are built in Blender from committed scripts (`art/blender/`, see
section 6). Every role has its own silhouette in each faction, so a fleet reads at RTS
zoom: **fighter** = small dart, **bomber** = wider, heavier twin-pod craft,
**corvette** = slim fast escort, **frigate** = mid-size hull with two battery
sponsons, **cruiser** = long hull with a visible launch bay and broadside turrets,
**battleship** = the largest hull, four heavy turrets, a spinal ion cannon and a tall
command tower, **station** = radial, symmetric about its vertical axis.

### Solar Covenant: "the Line"
- **Silhouette:** long, parallel-sided keel hulls. A blunt prow under a heavy brow with
  an undercut, raked lower bow (never a pointed wedge). A stepped citadel rises along
  the spine to one aft command tower. Always bilaterally symmetric.
- **Shape language:** rectangles and chamfered octagons, 45° chamfers, stacked armour
  belts, horizontal bands. Even fighters have flat chisel noses.
- **Materials:** ceramic grey-white armour (`hull`), steel-blue secondary plates
  (`accent`), gunmetal machinery (`dark`), bright blue belt-line stripes (`team`),
  cyan engines and shield emitters (`glow`), warm white windows in tidy rows (`window`).
- **Details:** a protruding armour belt along each flank carrying the team stripe,
  inset panel seams, round turret barbettes with faceted gunhouses, vertical-launch
  missile blocks, polished shield domes with glowing collars and vanes, square engine
  banks with round bells, masts and radiator wings.

### Khar Ascendancy: "the Brood"
- **Silhouette:** forked mandible prows that hook inward, faceted diamond-section
  spines with the mass aft, crescent blade wings swept back. Deliberately
  **asymmetric**: one wing is always longer, the bridge is offset to port and a blade
  fin rises to starboard.
- **Shape language:** triangles, hooks, curved blades, overlapping scale plates, ribs.
- **Materials:** weathered bronze hull with rust streaking (`hull`, more metallic and
  rougher than the Covenant's), oxblood armour scales (`accent`), blackened iron ribs
  and machinery (`dark`), crimson markings (`team`), orange-red engines and a glowing
  maw (`glow`), sparse amber slit windows (`window`).
- **Details:** exposed ribs over the flanks, leading-edge scale bands on the wings,
  claw-footed wedge turrets with forked muzzles, raked missile pods, a caged glowing
  shield core, hooded raptor-skull bridges, clustered flared engine nozzles.

### Rules shared by both factions
- Models match each unit's `length` and `radius` from `src/sim/defs.ts`, and every
  hardpoint's visual sits exactly on its `offset` (turret, missile block, shield
  generator, engine block or hangar bay).
- One shared, tiling detail texture set per faction (panel seams, hatches, vents and
  rivets as a normal map, plus albedo and roughness variation). Nothing is painted per
  ship, so the whole fleet costs about 1 MB of textures.
- Emissives are kept for things that should bloom: engines, shield emitters, hangar
  light, running lights and windows.

### The fourteen hulls

| Role | Solar Covenant | Khar Ascendancy |
|---|---|---|
| Interceptor | **Lance**: chisel-nosed dart, cranked delta wings with slight anhedral, wingtip gun pods, canted twin fins | **Razorwing**: beaked dart between two forward-hooking sickle blades (starboard longer), hooded cockpit offset to port |
| Bomber | **Hammer**: armoured cockpit hull behind a transverse "hammerhead" gun brow, two low ordnance pods on an anhedral wing, ventral torpedo | **Talon**: heavy faceted body whose two unequal mandible pods cradle a glowing plasma charge, short swept blades aft |
| Corvette | **Sentinel**: slim belted hull, laser sponsons forward, two flak turrets on a low citadel, outboard engine nacelles on swept pylons | **Viper**: needle spine with a short forked beak, laser shoulders, one big starboard scythe and a small port blade |
| Frigate | **Bastion**: belted naval hull with an undercut prow, two battery sponsons, missile block and shield dome on a stepped citadel, aft tower | **Scourge**: diamond spine with forked mandibles and a lit maw, battery shoulders, unequal crescent wings, hooded bridge to port |
| Cruiser | **Aegis**: long belted hull, broadside sponsons, forward turret, a dorsal launch bay on a long citadel, tall aft tower, radiator wings | **Dread**: broad faceted spine between long mandibles, battery shoulders, maw-like launch slot, starboard blade fin, crescent wings |
| Battleship | **Sovereign**: three stepped sponsons a side, spinal ion cannon on the forward deck, launch bay and fire-control tower on the citadel, two-tier command tower, twin square engine banks | **Leviathan**: hooked mandibles carrying the forward batteries, a lance cannon through the maw, shoulder batteries, wing-root flak, tall port tower, vast starboard scythe, two engine clusters |
| Station | **Citadel**: octagonal hub with a shield crown and ventral spine, eight spokes to a broad armoured octagonal ring carrying the batteries, flak and launch bays | **Spire**: hexagonal spire with a caged shield core, four scythe arms swept like a pinwheel to the batteries, four hooked pod arms for flak and launch maws |

## 3. Unit roster

| Role | Covenant | Khar | Strong vs | Weak vs | Tier |
|---|---|---|---|---|---|
| Interceptor squadron (5 craft) | Lance | Razorwing | Bombers, fighters | Corvettes | 1 |
| Bomber squadron (4 craft) | Hammer | Talon | Frigates, capitals | Interceptors, corvettes | 1 |
| Corvette | Sentinel | Viper | Fighters, bombers | Frigates | 1 |
| Frigate (hardpoints) | Bastion | Scourge | Corvettes | Bombers, capitals | 2 |
| Cruiser (hardpoints, hangar) | Aegis | Dread | Frigates | Bombers | 3 |
| Battleship (hardpoints, hangar) | Sovereign | Leviathan | Everything big | Bomber swarms | 3 |
| Station (hardpoints, 2 hangars) | Citadel | Spire | — | — | — |
| Mining platform | Extractor | Extractor | — | — | — |

### Weapons
| Weapon | Behavior |
|---|---|
| Laser | Fast bolts that hit shields first. All-rounder. |
| Fighter laser | Weak, fixed forward-firing, tracks fighters well. |
| Heavy laser | Big slow-firing bolts, long range. Terrible against fighters. |
| Flak | Area bursts. Fighters and bombers only. |
| Missile | Homing. Half its damage bypasses shields. |
| Torpedo | Slow. Bypasses shields completely. Can't hit fighters. |
| Ion cannon | 3× damage to shields, little hull damage. |

### Hardpoint types
| Hardpoint | When destroyed |
|---|---|
| Weapon battery | Its weapons go offline |
| Shield generator | Shields collapse and never regenerate |
| Engines | Ship slows to 30% speed |
| Hangar | No more fighter launches |

Damage that hits a ship with hardpoints lands on a hardpoint (the one you
picked, or a random live one) and 60% of it carries through to the hull. When
every hardpoint is gone, damage goes straight to the hull. A ship dies when
its hull reaches 0.

### Abilities
| Ability | Who | Effect |
|---|---|---|
| Engine Boost | Fighters, corvettes | +80% speed for 8 s |
| Torpedo Barrage | Bombers | Torpedoes fire 3× faster for 6 s |
| Power to Weapons | Frigates | +50% damage, no shield regen, 12 s |
| Power to Shields | Cruisers | 4× shield regen, 12 s |
| Tractor Lock | Cruisers (targeted) | Holds a non-capital target in place for 8 s |
| Ion Pulse | Battleships | Strips shields of all enemies within 350 and blocks regen for 8 s |

## 4. Economy & flow
- Start: 2,500 credits, a starting fleet, and a level-1 station.
- Income: 16 credits/s from the station while mining is switched off
  (`FEATURES.mining` in `src/sim/defs.ts`). With mining on: 10 credits/s from
  the station, plus 6 credits/s per mining platform.
- **Mining nodes**: park a ship near a neutral node with no enemies close by
  for 8 s and it builds a platform. Destroy enemy platforms to take the node
  back to neutral.
- Station levels: L1 has fighters, bombers and corvettes. L2 (1,500 credits)
  adds frigates. L3 (3,000 credits) adds cruisers and battleships. Each level
  raises the population cap and the station's hull, and adds a build bay: L1
  builds one queued item at a time, L2 two and L3 three, in queue order.
- **Win** by destroying the enemy station. **Lose** if yours is destroyed.

## 5. Controls
| Input | Action |
|---|---|
| LMB / drag | Select / box select (Shift adds) |
| Double-click | Select all of that type on screen |
| RMB | Move / attack / target the hardpoint under the cursor |
| F + click | Attack-move |
| H | Stop / hold |
| Z / X / C | Unit abilities |
| Ctrl+1–9 / 1–9 | Assign / recall control group |
| WASD / arrows / screen edge | Pan camera |
| Q / E or middle-drag | Rotate camera |
| Mouse wheel | Zoom |
| G | Center on selection (or double-tap a group number) |
| Tab | Toggle hardpoint markers |
| Space / V | Cinematic camera (Space, V, Esc or a click leaves it) |
| F3 or ` | Performance panel (also in Settings) |
| - / + | Game speed (also the top-bar switch) |
| P / Esc | Pause |

### Cinematic camera

**Research (Empire at War).** EaW's space battles have a cinematic camera
that you switch on from a HUD button. The game hides its icons, and the
camera plays the battle back "like a movie": it cuts between units and shows
the fight from varied, low, close angles. Tapping Space jumps the camera to a
new subject and holding Space stays on the current one. A separate
controllable cinematic view (select a unit, press C) lets you steer with the
mouse. The sim keeps running, and reviewers singled out fighter dogfights and
capital flybys as the spectacle. Players complained that squadron icons stayed
on screen even with the HUD off (I), which is a reason to hide *all* UI.
Sources: Steam *EaW Gold Pack* discussions ("BattleCam help", camera threads),
GameReplays "Secrets of EaW" FAQ, the EaW manual's controls page, a
VideoGamer review, and LucasForums archive threads.

**Our version** (`src/render/cinematic.ts`, original design):
- **Toggle:** Space or V, as in EaW where Space is the cinematic key. Esc, V, Space or any click leaves it, and P leaves it and pauses. Letterbox
  bars (2.39:1) animate in, and the HUD, overlay, minimap and selection rings hide. A
  caption in the lower bar names the subject ("Khar Ascendancy · Leviathan
  Battleship"). The sim keeps running, and sound is heard from the shot's
  focus. On exit the RTS camera eases back from the cinematic pose (position,
  rotation and FOV over about 1 s) to where it was.
- **Shots:** *establishing* (wide slow orbit over the hottest cluster),
  *orbit*, *chase* (behind and above, looking ahead), *flyby* (camera parked
  low beside a ship's predicted path, panning as it passes, often under a
  capital's belly), *broadside* (dolly alongside, sliding rear quarter to
  front quarter), *duel* (over the shoulder of an attacker onto its target),
  *hardpoint* (close-up on a battery, engine or shield generator), and
  *demise* (held shot on a big explosion with a slow pull-back).
- **Subject choice:** an interest score for each visible unit (class weight,
  recent damage, enemies nearby, capitals about to die, fresh warp-ins) with
  a strong penalty for recently filmed units and squadrons. Then a weighted pick
  of one of the top five, and a class-appropriate shot (fighters get
  chase/duel/flyby, capitals get flyby/broadside/orbit/hardpoint). There is a
  wide shot every few cuts. Up to four variants are tried to find one where no
  other hull blocks the view.
- **Cutting:** hard cuts, 4–8 s per shot (7–13 s in menu mode). Events
  can interrupt once a shot has run its minimum hold: capital or frigate deaths
  (demise), hardpoint kills, Ion Pulse and Tractor Lock. There is at least
  3.5 s between event cuts, and explosions already in frame don't cause a cut.
  If the subject dies mid-shot the camera holds on its explosion, or for a
  beat, then cuts. With no units left it slowly orbits the map center.
- **Safety:** the camera follows a filtered subject position (with velocity
  lead, so fast fighters stay framed) and smooths its offset in the subject's
  frame. It is pushed out of heading-aligned hull ellipsoids and lifted above
  asteroid fields.
- **Menu backdrop:** `new CinematicDirector(camera, world, { menu: true })`
  runs with no input and favors longer, more majestic orbit, flyby and wide shots.

## 6. Technical approach
- **Stack**: TypeScript and Three.js (WebGL) with an UnrealBloom post pass. Bun is the
  package manager, dev server, bundler and test runner (`scripts/dev.ts`, `scripts/build.ts`).
  Runs in any modern browser, with no assets to download.
- **Ships are built in Blender from scripts** (`art/blender/`, `bun run models`):
  14 Draco-compressed GLBs (about 1.4 MiB) plus one shared tiling texture set per
  faction (about 0.9 MiB), loaded at startup with progress in the main menu. Every
  model falls back to the old procedural ship (extruded silhouette plus greebles)
  if its GLB fails or is late; `?procedural` forces the fallback for comparison.
  Fighters and bombers are drawn instanced, one draw call per material per type.
- **The rest is procedural**: the starfield, planet, asteroids and nebula are
  generated at load time.
- **Simulation is separate from rendering** (`src/sim`). The sim runs on the
  XZ plane, emits events (fire, hit, explosion, message), and is unit-tested
  headless with `bun test`.
- **Render layer** (`src/render`) mirrors sim entities into Three.js objects.
  Projectiles are instanced meshes and particles are pooled.
- **UI**: a DOM HUD plus one 2D canvas overlay for health bars, hardpoint
  markers and the drag box, and a canvas minimap.
- **Audio**: sound effects synthesized with WebAudio, so there are no audio files.

## 7. Roadmap after v0.1
1. More maps and a map selector; 2v2 and free-for-all.
2. Hero ships with unique abilities.
3. Galactic conquest layer (planets, fleets moving between systems).
4. Lockstep multiplayer (the sim is already deterministic-friendly).
5. Real ship models (glTF) replacing the procedural ones.
