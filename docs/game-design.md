# Mobile Open-World Survival — Game Design & Technical Plan
*Rust-inspired 3D multiplayer survival for iOS/Android*

## 1. Engine decision: Unity (C#), not UE5
- Unity wins on mobile: smaller builds, better low/mid Android support, mature touch input, Addressables, IL2CPP, and networking options (Netcode for GameObjects, Mirror, FishNet, Photon Fusion).
- UE5 looks better out of the box but builds are heavy, iteration is slower, and 60 FPS on mid Android is much harder.
- Rendering: URP, stylized low-poly, baked lighting + one directional light with tight shadow cascade, fog for atmosphere and draw-distance masking.

## 2. Core loop (first 30 minutes)
Spawn naked on beach with rock + torch → gather wood/stone → craft hatchet, campfire, sleeping bag → build 1x1/2x2 twig base → upgrade to wood/stone → loot barrels/monument → workbench tier 1 → bow/revolver → raid or be raided → wipe cycle (weekly/biweekly servers).

## 3. Systems

### Vitals
Health, Hunger, Thirst, Temperature, Radiation, Bleeding, Comfort (near fire/base).
- Tick server-side every 1s (batched, not per-frame). Client predicts UI only.
- Hunger/thirst drain scaled by activity (sprint/gather faster). Starvation/dehydration damage over time. Cold at night/high altitude; radiation zones at monuments require suit/rad pills.

### Gathering
Trees (wood + bonus weak-spot), stone/metal/sulfur nodes, barrels/crates, animals, hemp/food plants.
- Nodes are server-authoritative with HP; client plays swing animation + predicted hit sound/particles, server confirms yield.
- Respawn via pooled spawners per biome chunk; node density tuned so beach = safe/low yield, monuments = high yield/high risk.

### Inventory & crafting
Grid inventory + 6-slot hotbar, clothing slots, full-loot drop on death (body bag despawn timer).
- Data-driven items: ScriptableObjects (id, icon, stack, category, recipe, tier, stats). One ItemDatabase shared client/server.
- Crafting queue with timers; hand-crafting (primitive), Workbench L1 (tools/bow/revolver), L2 (semi rifle, metal doors, garage), L3 (AK, rockets, C4, armored).
- Blueprint/research system optional for v2; MVP = tier gating only.

### Building & raiding
Grid modular: foundation (square/triangle), wall, doorway, window, floor, roof, stairs, door, TC, furnace, boxes.
- Placement: ghost preview (green/red), snap points, stability/support check, building privilege radius from TC.
- Tiers: Twig (decay fast, 1-hit) → Wood → Stone → Sheet Metal → Armored. Upgrade with hammer + resource cost; HP and raid cost scale per tier.
- TC upkeep: stores resources, consumes per building block per hour; empty TC = decay. Offline raid protection optional (server setting).
- Raiding: satchel (cheap, unreliable), C4 (timed, loud), rockets (splash, expensive), explosive ammo. Soft-side/hard-side damage multipliers.

### Combat & PvP
First-person (better immersion, cheaper than third-person animation), primitive → firearms progression.
- Hitscan with server lag compensation for rifles; projectile for bow/rocket. Recoil patterns simplified for touch + aim assist (magnetism + slowdown, toggleable).
- Full loot, sleeping bags/beds as respawn points with cooldown, spawn protection timer on beach.

## 4. Multiplayer architecture (the hard part)
- **Authoritative server is mandatory** (anti-cheat, persistence, raiding while offline). No peer-to-peer.
- MVP: FishNet or Mirror + dedicated server build (headless Unity on Linux VPS), 50–100 players/server, interest management by chunk (only replicate nearby entities).
- Persistence: server saves world state (buildings, TC contents, player inventory/position) to SQLite/Postgres every X minutes + on shutdown. Wipe schedule per server.
- Tick: 20–30 Hz server; client interpolation + prediction for movement only. Gathering/crafting/building = RPC request → server validate → broadcast result.
- Anti-cheat basics: server validates speed, gather rate, placement distance/privilege, inventory changes. Never trust client damage.

## 5. Mobile controls (HUD)
- Left: floating virtual joystick. Right half: drag to look. 
- Buttons (right thumb cluster): Fire (big), Aim/ADS, Jump, Crouch, Interact (context), Reload.
- Context interaction: looking at tree/node/barrel shows contextual button; hold = auto-swing/auto-loot. Auto-fire toggle + aim assist toggle in settings.
- Hotbar bottom-center (6 slots, tap to equip), inventory/crafting/build menus as full-screen panels with large touch targets, build radial wheel for piece selection.
- Gyro aim optional. All buttons repositionable/scalable (essential for mobile FPS retention).

## 6. Performance budget (60 FPS mid Android)
- Stylized low-poly, texture atlases, GPU instancing for trees/rocks/grass, LOD groups + impostors, occlusion/frustum culling, chunk streaming (load/unload terrain + props around player), object pooling (projectiles, particles, loot bags, animals).
- No real-time GI; baked lightmaps for monuments, vertex-color AO on props. One shadow-casting light, 1024–2048 shadow map, shadows off/low on weak devices. Dynamic resolution scaling.
- Budgets: <150 draw calls, <500k tris visible, <1.5 GB RAM, APK < 500 MB initial + Addressables on demand.
- Quality tiers auto-detected: Low/Medium/High/Ultra with FPS-based auto-drop.

## 7. Map
Procedural island (seeded) ~2×2 km for mobile (Rust is 4.5 km — too big): beach spawn ring, forest, desert, snow mountain, 4–6 monuments (harbor, power plant, airfield, launch site-lite, supermarket, tunnels), roads + river. Same seed = same map across servers; wipe = new seed optional.

## 8. MVP scope (build this first — 3–4 months solo/small team)
Single island, 50-player servers, vitals, gather, inventory, hand+WB1 crafting, building twig/wood/stone + TC upkeep, bow + revolver + semi rifle, satchel raiding, full loot, sleeping bags, barrels + 2 monuments, day/night, touch HUD.
**Cut from MVP:** WB2/WB3, rockets/C4, armored tier, vehicles, electricity, farming, clans/teams UI, blueprint research, radiation (add simple version later).

## 9. Roadmap
1. **Prototype (2–3 wks):** FPS controller + touch HUD, terrain island, gather tree/rock, inventory, craft hatchet/campfire. Single-player.
2. **Building (2–3 wks):** modular placement, tiers, TC, doors, decay.
3. **Multiplayer (4–6 wks):** authoritative server, replication, persistence, combat, full loot, respawn.
4. **Content (4 wks):** monuments, barrels, WB1 items, animals, day/night, audio.
5. **Polish/launch:** performance pass on real devices, anti-cheat hardening, server browser, monetization (cosmetics/skins only — never pay-to-win in Rust-like), soft launch.

## 10. Risks to respect
- Multiplayer persistence + raiding is where most Rust clones die; keep server simple and authoritative from day one.
- Cheating will come; budget time for validation, not client trust.
- Content treadmill: players consume monuments/items fast; design data-driven so adding items is cheap.
- Legal: be "inspired by", never copy Rust assets/names/branding.
