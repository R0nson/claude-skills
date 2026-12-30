# Sunken Lane

An original WW2 real-time strategy game that runs in the browser. Plain ES modules and three.js, no build step.

    npm start        # serves the folder on http://localhost:8080
    npm test         # AI-vs-AI battles without graphics

- `js/sim.js`, `js/ai.js`, `js/map.js`, `js/data.js`: the battle itself, no graphics, fixed 15 Hz step
- `js/gfx/`: terrain, foliage, buildings, water, vehicles, soldiers, particles, post-processing
- `js/game.js`, `js/hud.js`, `js/overlay.js`, `js/audio.js`, `js/main.js`: input, interface, sound, start-up

Add `?q=low`, `?q=medium` or `?q=high` to the address to force a graphics level.
