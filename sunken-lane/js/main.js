// Boot, start screen, main loop.
import { View, QUALITY } from './gfx/view.js';
import { on } from './gfx/shared.js';
import { Overlay, Minimap } from './overlay.js';
import { Game } from './game.js';
import { Hud, $ } from './hud.js';
import { Sound } from './audio.js';
import { ROSTER } from './data.js';
import { buildMap } from './map.js';

const KEY = 'sunken-lane', store = { ...(() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } })() };
const save = o => { Object.assign(store, o); try { localStorage.setItem(KEY, JSON.stringify(store)); } catch { } };
const params = new URLSearchParams(location.search), coarse = matchMedia('(pointer:coarse)').matches;
let game, view, hud, over, audio = new Sound(), last = 0, slow = 0, fast = 0, avg = 16, q = 'medium', busy = true, state = 'boot', target = 1;

const pick = v => { const r = document.querySelector(`#setup input[value="${v}"]`); return r; };
const form = () => Object.fromEntries(new FormData($('setup')));
const loadStep = async (t, k) => { $('ltext').textContent = t; $('lbar').style.width = Math.round(k * 100) + '%'; await new Promise(r => { let d = 0; const f = () => d++ || r(); requestAnimationFrame(() => setTimeout(f, 0)); setTimeout(f, 60); }); };
const cover = v => $('load').classList.toggle('off', !v);

function guess(gl) { // a sensible first setting; the resolution then adapts to the measured frame rate
  let n = ''; try { const e = gl.getExtension('WEBGL_debug_renderer_info'); n = gl.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || ''; } catch { } if (/swiftshader|llvmpipe|basic render|software/i.test(n)) return 'low'; if (coarse) return /apple|adreno \(tm\) [78]|mali-g7[1-9]|xclipse/i.test(n) ? 'medium' : 'low'; if (/nvidia|geforce|rtx|radeon (rx|pro)|apple m/i.test(n)) return 'high'; return 'medium';
}
function size() { if (!view) return; const w = innerWidth, h = innerHeight, dpr = devicePixelRatio || 1, cap = { low: 1, medium: 1.25, high: 1.5 }[q]; view.resize(w, h, Math.min(dpr, cap)); over.resize(w, h); }
async function makeView(name) {
  q = QUALITY[name] ? name : 'medium'; const old = view; if (old) { view = null; old.r.dispose(); old.r.forceContextLoss(); old.canvas.remove(); } const c = document.createElement('canvas'); $('stage').append(c); c.addEventListener('webglcontextlost', e => { if (view?.canvas !== c) return; e.preventDefault(); busy = true; cover(true); $('ltext').textContent = 'The graphics card reset. Reload the page to continue.'; });
  const v = new View(c, QUALITY[name]); target = v.scale; await v.load(loadStep); view = v; if (game) { game.view = v; v.sfx = (k, x, z, s, n) => audio.play(k, x, z, s, n); } return v;
}
async function start(o) { // build a clean field, then fight on it
  busy = true; cover(true); await loadStep('Drawing the map', .5); const map = game.begin(o); await view.setMap(map, loadStep); game.mini.base(map); size(); document.body.className = o.spectate ? 'watch' : 'play'; await view.compile(loadStep); await loadStep('Positioning troops', .97); if (!hud.shots.us_rifle) try { for (const t of [0, 1]) for (const id of ROSTER[t]) hud.shots[id] = view.portrait(id); } catch (e) { console.warn('portraits skipped', e); }
  game.clean = state === 'home'; game.orbit = !!o.spectate; game.locked = false; view.cut = true; hud.begin(); $('hud').hidden = state === 'home'; last = 0; busy = false; await loadStep('Ready', 1); cover(false);
}
async function home() { state = 'home'; $('start').hidden = false; $('hud').hidden = true; game.locked = true; const r = view.rig; await start({ spectate: true, seed: 11 }); game.locked = true; for (let i = 0; i < 15 * 75; i++) { game.sim.step(); if (i % 15 === 0) game.sim.events.length = 0; } game.sim.events.length = 0; game.ft = 0; game.follow(1); Object.assign(r, { x: r.tx, z: r.tz, d: 74, td: 62, tilt: 0, ttilt: -.12 }); view.time = 0; }
async function battle(o) { state = 'play'; save({ side: o.side, level: o.level }); $('start').hidden = true; $('help').hidden = $('fx').hidden = true; await start(o); if (!o.spectate && !store.taught) hud.tasks(true); if (o.spectate) { game.orbit = true; view.rig.td = 80; } game.now = o; }

function loop(t) {
  requestAnimationFrame(loop); if (busy || !view || !game?.sim) { last = t; return; } const dt = Math.min(.1, (t - (last || t - 16)) / 1000); const raw = t - last; last = t; try { game.frame(dt); } catch (e) { if (!loop.bad) { loop.bad = 1; console.error(e); } } if (state !== 'home') hud.tick(dt);
  if (raw > 0 && raw < 400 && !document.hidden) { avg += (raw - avg) * .06; slow = avg > 27 ? slow + raw : 0; fast = avg < 17.6 ? fast + raw : 0; const lo = q === 'low' ? .45 : .5; if (slow > 1400 && view.scale > lo) { view.rescale(Math.max(lo, view.scale * .86)); slow = 0; avg = 20; loop.cool = t; } else if (fast > 5000 && view.scale < target && t - (loop.cool || 0) > 15000) { view.rescale(Math.min(target, view.scale * 1.1)); fast = 0; } }
}
(async () => {
  try {
    const probe = document.createElement('canvas').getContext('webgl2'); if (!probe) throw new Error('nogl'); const g = params.get('q') || store.gfx || guess(probe); probe.getExtension('WEBGL_lose_context')?.loseContext(); over = new Overlay($('over')); const mini = new Minimap($('mini')); await loadStep('Loading the engine', .01); const v = await makeView(g); game = new Game(v, over, mini, audio); game.bind($('over')); hud = new Hud(game); hud.save = save; audio.setVol((store.vol ?? 70) / 100); $('vol').value = store.vol ?? 70; pick(q).checked = true; if (store.side) $('sideB').checked = true; if (store.level !== undefined) $('lv' + store.level).checked = true;
    hud.leave = a => { audio.start(); if (a === 'home') home(); else battle({ ...game.now, seed: undefined }); }; addEventListener('resize', size); requestAnimationFrame(loop);
    $('setup').onsubmit = e => { e.preventDefault(); if (busy) return; audio.start(); const f = form(); battle({ side: +f.side, level: +f.level }); }; $('watch').onclick = () => { audio.start(); if (!busy) battle({ side: 0, level: 1, spectate: true }); }; $('how').onclick = () => hud.sheet('help'); $('efx').onclick = () => hud.sheet('fx');
    for (const r of document.querySelectorAll('input[name=gfx]')) r.onchange = async () => { if (busy) { pick(q).checked = true; return; } busy = true; save({ gfx: r.value }); cover(true); await makeView(r.value); hud.shots = {}; await home(); };
    window.SL = { get game() { return game; }, get view() { return view; }, hud, on, get busy() { return busy; }, battle, home };
    await home();
  } catch (e) { console.error(e); cover(true); $('lbar').parentNode.hidden = true; $('ltext').textContent = e.message === 'nogl' ? 'This browser cannot run WebGL 2, which the game needs. Try a current version of Chrome, Edge, Firefox or Safari.' : 'The game could not start: ' + e.message; }
})();
