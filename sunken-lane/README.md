# Sunken Lane

An original WW2 real-time strategy game that runs in the browser. Build a base, research, and fight over five points on land and sea, alone against the computer or with up to four players. Plain ES modules and three.js, with no build step. The name, maps, models and interface are its own; it is not connected to any other game or series.

    npm start        # game and multiplayer relay on http://localhost:8080
    npm test         # AI-vs-AI battles, then the multiplayer sync tests

Needs Node 18 or newer to serve it and a browser with WebGL 2 to play it. Nothing has to be installed.

## What is in it

- **Seven nations:** United States, Ukraine, Russia, Italy, Germany, Japan, France. Each has its own uniforms, small arms, vehicles, aircraft and warships, and one national strength. Ukrainians and Russians both fought in the Red Army, so those two share some equipment.
- **Six maps:** Valcourt and Zelena Balka on land, Marais Beach for a landing, Cape Sorrel Narrows for a channel crossing, Kirua Atoll for island fighting, Iron Sound for fleets only.
- **Buildings:** headquarters, barracks, motor pool, tank works, shipyard, airfield, research facility, howitzer battery, supply depot, watchtower, pillbox, gun emplacement, flak position, coastal battery, trenches, sandbags, barbed wire, tank obstacles and mines.
- **Research:** heavy tanks, cruisers, bombers, paratroopers, rockets and general improvements.
- **Twelve graphics effects,** each with a switch in the game: procedural noise, normal maps, roughness, ambient occlusion, HDRI sky, soft shadows, planar reflection, subsurface scattering, particles, volumetric light, motion blur, colour grade.

There is no campaign yet.

## Multiplayer

One player opens a game and passes on the five-letter code. Up to four can join, two or more to a side if they like. If a side has nobody, or a player leaves, the computer takes over. All machines run the same battle and exchange only orders, and a checksum catches any difference.

The page picks its connection by itself:

| Where the page runs | How players meet |
|---|---|
| Served by `node server.mjs [port]` | WebSocket relay in the same process, for a home network or a server of your own |
| As a Claude artifact | A room on the artifact. Players must be signed in and have access to it |
| With `?tabs` in the address | Two tabs of one browser, for testing |

## Address options

`?q=low`, `?q=medium` or `?q=high` forces a graphics level. `#join-<code>` opens the join screen for a game.

## Source

| Path | Contents |
|---|---|
| `js/sim.js`, `ai.js`, `map.js`, `build.js`, `data.js` | The battle itself: no graphics, fixed 15 Hz step, same result on every machine |
| `js/net.js`, `server.mjs` | Lobby, lockstep, connections, relay |
| `js/gfx/` | Terrain, plants, water, buildings, vehicles, ships, aircraft, soldiers, particles, post-processing |
| `js/game.js`, `hud.js`, `menu.js`, `overlay.js`, `audio.js`, `main.js` | Input, interface, sound, start-up |
| `test/headless.mjs` | `node test/headless.mjs [maps] [seeds] [nations] [verbose]` plays battles without graphics |
| `test/lockstep.mjs` | Multiplayer over a simulated bad network |
| `test/room.mjs` | The hosted connection against a stand-in |
| `test/balance.mjs` | Win counts by side and nation |
| `tools/soldiers`, `tools/surfaces`, `tools/fire` | Rebuild `assets/`. Not needed to play |

All sound is synthesised when the game starts.

## Credits

- Bodies: MakeHuman (CC0). Clothing remodelled from work by Elvaerwyn, punkduck and Mindfront for the MakeHuman community (CC BY).
- Movement: Carnegie Mellon University motion capture database.
- Scanned materials and some props: Poly Haven (CC0).
- three.js (MIT). Barlow and Stardos Stencil (SIL Open Font License).
