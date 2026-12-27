# Island Survival — Web Prototype (v3)

![Waterfall lagoon with the ruined cooling tower behind it](docs/screenshots/waterfall.jpg)

Single-player, touch-first web prototype of the Rust-inspired mobile survival game
(see [`docs/game-design.md`](docs/game-design.md)). Built to feel the loop
before the Unity version. Everything is procedural; Three.js (MIT, vendored as
`three.module.js` / `three.core.js`) is bundled locally so it loads fast with
no external assets.

## Screenshots

### Gameplay

| ![Build a base and upgrade it from twig to stone](docs/screenshots/base-building.jpg) | ![Fight raiders at Site 7](docs/screenshots/raider-fight.jpg) |
|:---:|:---:|
| Build a base and upgrade it from twig to stone | Fight raiders at Site 7 |
| ![Blow bases open with rockets](docs/screenshots/rocket.jpg) | ![Craft tools, weapons and gear](docs/screenshots/crafting.jpg) |
| Blow bases open with rockets | Craft tools, weapons and gear |

### The island

| ![The volcano at sunset](docs/screenshots/volcano.jpg) | ![The lighthouse at night](docs/screenshots/lighthouse.jpg) |
|:---:|:---:|
| The volcano at sunset | The lighthouse at night |
| ![Moon stones, awake after dark](docs/screenshots/moon-stones.jpg) | ![The exposed reactor core](docs/screenshots/reactor.jpg) |
| Moon stones, awake after dark | The exposed reactor core |

## What v3 looks like
Everything you see is still generated in code, with no downloaded assets:
- **World:** a new, larger island with a smoking volcano and lava crater, waterfall lagoon and river,
  lighthouse with a sweeping beam, shipwreck beside the spawn, moon stones whose runes wake at night,
  and Site 7, the radiation monument, rebuilt around an exposed reactor core. Dirt trails link them.
- **Atmosphere:** full sky with clouds, stars and moon, sun-tinted haze, sunset grading, bloom, light shafts,
  water with depth colour, caustics and shore foam, wind-blown grass that bends around you.
- **Models:** first-person arms, detailed tools and guns, tiered building pieces, animated boars and raiders,
  falling trees, particles, and item icons photographed from the real 3D models.
- **Quality tiers:** phones start on Medium, desktops on High. The game lowers resolution, then detail, if it runs slowly.

| File | Contents |
|---|---|
| `game.js` | Gameplay, HUD, saving |
| `src/engine.js` | Renderer, sky, day/night light, post effects, quality tiers |
| `src/terrain.js` | Island shape, ground, water, grass, minimap |
| `src/flora.js` | Trees, ore, bushes, rocks |
| `src/landmarks.js` | Monument, wreck, lighthouse, moon stones, colliders |
| `src/models.js` | Items, arms, building pieces, creatures |
| `src/fx.js` | Particles, fire, smoke, wildlife, sound |
| `src/kit.js`, `src/core.js` | Textures, materials, modelling helpers, noise, shared shader uniforms |

## Run locally
```bash
python3 -m http.server 8765
# open http://localhost:8765
```
Optional single-file bundle build (needs Vite; output is gitignored):
```bash
vite build --config vite.config.mjs   # writes dist-space/
```

## Controls
- **Phone:** left joystick move (push far = sprint), drag right side to look,
  big context button to gather/loot/place, Jump, Fire + Aim (hold) + Reload
  when a gun/bow is equipped, Bag (inventory/crafting/settings), Build
  (scrollable piece picker + ghost preview + rotate).
- **Desktop:** WASD + mouse (click for pointer lock), E interact, B build mode,
  R rotate/reload, F aim toggle, Tab inventory, 1–6 hotbar, Shift sprint, Space jump.

## Loop in the prototype
Beach spawn with rock + torch → chop trees / mine stone, metal, sulfur nodes /
pick berries (cloth + food) → craft hatchet, hammer, bow, gunpowder → build
foundation/walls/doorway/roof/door, upgrade twig → wood → stone → sheet metal
(WB L2) → armored (WB L3) → Tool Cupboard upkeep (deposit wood or base decays)
→ **Workbench L1** (150 wood + 50 stone + 20 metal: revolver, pistol ammo,
satchel, rad suit/pills) → **L2** (200 wood + 80 metal + 20 scrap: semi rifle,
rifle ammo, metal armor, C4) → **L3** (250 wood + 180 metal + 60 scrap: AK,
rocket launcher + rockets) → loot barrels for scrap (richer at the ☢️ radiation
monument inland; radiation accumulates, rad suit/pills protect) → boars,
gun-armed monument raiders, periodic raider attacks on your base → raid with
satchel/C4/rockets → hunger/thirst/temperature/radiation, armor sets,
campfire cooking, sleeping-bag respawn, death drops your loot.
Progress **auto-saves** (localStorage): Continue / Wipe on the start screen.
Settings in Bag: sensitivity, graphics, sound, aim assist, auto-fire, button size.
Minimap + compass markers for monument/base. Day/night cycle ~6 minutes.

## Limitations
Single-player only; save data is local (browser localStorage), no server
persistence. No electricity, vehicles, clans, or server wipes.

## Roadmap to the full game
1. Unity (C#) + URP project; port the touch FPS controller/HUD from this prototype.
2. Data-driven items/crafting/building from the design doc.
3. Authoritative multiplayer (FishNet/Mirror) with server-side TC upkeep,
   persistence, and anti-cheat validation.
4. Monuments/content, then a real-device performance pass (60 FPS target).
