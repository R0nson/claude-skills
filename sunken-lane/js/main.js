// Boot, start screen, main loop.
import { View, QUALITY } from './gfx/view.js';
import { on } from './gfx/shared.js';
import { Overlay, Minimap } from './overlay.js';
import { Game } from './game.js';
import { Hud, $ } from './hud.js';
import { Menu } from './menu.js';
import { Match } from './net.js';
import { Sound } from './audio.js';
import { NATIONS } from './data.js';

const KEY = 'sunken-lane', store = { ...(() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } })() };
const save = o => { Object.assign(store, o); try { localStorage.setItem(KEY, JSON.stringify(store)); } catch { } };
const params = new URLSearchParams(location.search), coarse = matchMedia('(pointer:coarse)').matches;
let game, view, hud, menu, over, audio = new Sound(), last = 0, slow = 0, fast = 0, avg = 16, q = 'medium', busy = true, state = 'boot', target = 1, todo = [];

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
  busy = true; todo = []; cover(true); await loadStep('Drawing the map', .5); const map = game.begin(o); await view.setMap(map, game.sim.nats, loadStep); game.mini.base(map); size(); document.body.className = state === 'home' ? 'home' : o.spectate ? 'watch' : 'play'; await view.compile(loadStep); await loadStep('Positioning troops', .97);
  game.clean = state === 'home'; game.orbit = !!o.spectate; game.locked = false; view.cut = true; hud.begin(); $('hud').hidden = state === 'home'; if (!o.spectate) { const S = game.sim, t = game.team, n = S.nats[t]; todo = [...hud.blds.map(k => [n + ':' + k, k, n]), ...S.roster[t].map(id => [id, id])].filter(([k]) => !hud.shots[k]); } last = 0; busy = false; await loadStep('Ready', 1); cover(false);
}
async function home() {
  state = 'home'; $('start').hidden = false; $('hud').hidden = true; $('menu').hidden = true; game.locked = true; const r = view.rig; await start({ spectate: true, seed: 11, base: 1, nats: ['us', 'de'] }); game.locked = true; for (let i = 0; i < 15 * 70; i++) { game.sim.step(); if (i % 15 === 0) game.sim.events = game.sim.events.filter(e => ['crater', 'ground', 'laid', 'flatten', 'building', 'raise', 'collapse'].includes(e.t)); } game.ft = 0; game.follow(1); Object.assign(r, { x: r.tx, z: r.tz, d: 74, td: 62, tilt: 0, ttilt: -.12 }); view.time = 0;
}
async function battle(o) { if (busy) return; state = 'play'; $('start').hidden = true; for (const k of ['help', 'fx', 'credits']) $(k).hidden = true; await start(o); if (!o.spectate && !o.link && store.taught !== 2) hud.tasks(true); if (o.spectate) { game.orbit = true; view.rig.td = 80; } game.now = o; }
async function join(g) { // everyone in the lobby gets the same instructions and builds the same battle
  while (busy) await new Promise(r => setTimeout(r, 100)); const L = menu.lobby, seat = g.s.find(s => s.id === L.room.me), control = [0, 1].map(t => g.s.some(s => s.t === t) ? 'human' : 'ai'); let M;
  await battle({ side: seat.t ? 1 : 0, level: g.c.level, base: g.c.base, size: g.c.size, map: g.c.map, nats: g.n.map(n => NATIONS[n] ? n : 'us'), seed: g.seed | 0, control, link: (sim, side) => M = new Match(L.room, { ...g, s: g.s.map(s => ({ ...s })) }, sim, side) }); L.begun(M); M.peers(L.last || []); hud.mode();
  M.onpause = (p, nm) => { hud.feed(`${nm} ${p ? 'paused' : 'resumed'} the battle`); hud.paused(); }; M.ondrop = (nm, ai) => hud.feed(`${nm} has left${ai ? '. The computer takes over' : ''}`, undefined, undefined, 'warn'); M.onalone = () => hud.feed('You lost touch with the others. The computer plays on for them', undefined, undefined, 'warn'); M.onsplit = () => hud.feed('The players no longer see the same battle. Start a new one', undefined, undefined, 'bad');
}

function loop(t) {
  requestAnimationFrame(loop); if (busy || !view || !game?.sim) { last = t; return; } const dt = Math.min(.1, (t - (last || t - 16)) / 1000); const raw = t - last; last = t; try { game.frame(dt); } catch (e) { if (!loop.bad) { loop.bad = 1; console.error(e); } } if (state !== 'home') hud.tick(dt);
  if (todo.length && (raw < 60 || (loop.n = (loop.n | 0) + 1) % 3 === 0)) { const [k, id, n] = todo.shift(); try { hud.shots[k] = view.portrait(id, n); } catch (e) { console.warn('portrait skipped', id, e); } if (todo.length % 4 === 0) hud.faces(); view.cut = true; return; } // one card picture per frame, then none
  if (raw > 0 && raw < 400 && !document.hidden) { avg += (raw - avg) * .06; slow = avg > 27 ? slow + raw : 0; fast = avg < 17.6 ? fast + raw : 0; const lo = q === 'low' ? .45 : .5; if (slow > 1400 && view.scale > lo) { view.rescale(Math.max(lo, view.scale * .86)); slow = 0; avg = 20; loop.cool = t; } else if (fast > 5000 && view.scale < target && t - (loop.cool || 0) > 15000) { view.rescale(Math.min(target, view.scale * 1.1)); fast = 0; } }
}
const CREDITS = `<header><h2>Credits</h2><button class="x" aria-label="Close"></button></header><p>Sunken Lane is an original game. It is not connected to any other game or series.</p>
<h3>Soldiers</h3><p>Bodies from MakeHuman (CC0). Clothing remodelled from work by Elvaerwyn, punkduck and Mindfront for the MakeHuman community (CC BY). Movement from the Carnegie Mellon University motion capture database.</p><h3>Surfaces</h3><p>Scanned materials and some props from Poly Haven (CC0).</p><h3>Engine</h3><p>three.js (MIT). Typefaces Barlow and Stardos Stencil (SIL Open Font License).</p><h3>About the nations</h3><p>Ukrainians and Russians both fought in the Red Army during the war, so the two share some equipment here.</p>`;
(async () => {
  try {
    const probe = document.createElement('canvas').getContext('webgl2'); if (!probe) throw new Error('nogl'); const g = params.get('q') || store.gfx || guess(probe); probe.getExtension('WEBGL_lose_context')?.loseContext(); over = new Overlay($('over')); const mini = new Minimap($('mini')); await loadStep('Loading the engine', .01); const v = await makeView(g); $('credits').innerHTML = CREDITS; game = new Game(v, over, mini, audio); game.bind($('over')); hud = new Hud(game); hud.save = save; audio.setVol((store.vol ?? 70) / 100); $('vol').value = store.vol ?? 70; const G = v => document.querySelector(`#gfx input[value="${v}"]`); G(q).checked = true;
    menu = new Menu({ store, save, audio, hud, battle }); menu.launch = join; hud.leave = a => { audio.start(); if (a === 'home') home(); else if (a === 'lobby') { menu.lobby?.back(); menu.key = ''; home().then(() => menu.show('multi')); } else battle({ ...game.now, seed: undefined }); }; addEventListener('resize', size); requestAnimationFrame(loop);
    $('watch').onclick = () => { audio.start(); const s = menu.setup(); battle({ ...s, side: 0, spectate: true, base: 1 }); }; $('how').onclick = () => hud.sheet('help'); $('efx').onclick = () => hud.sheet('fx'); $('cred').onclick = () => hud.sheet('credits');
    for (const r of document.querySelectorAll('input[name=gfx]')) r.onchange = async () => { if (busy) { G(q).checked = true; return; } busy = true; save({ gfx: r.value }); cover(true); await makeView(r.value); hud.shots = {}; await home(); };
    const bg = () => { const t = performance.now(), dt = (t - (bg.t || t)) / 1000; bg.t = t; if (document.hidden && !busy && game.link?.seats) try { game.hidden(dt); } catch (e) { console.error(e); } }; try { new Worker(new URL('./ticker.js', import.meta.url)).onmessage = bg; } catch { setInterval(bg, 250); }
    window.SL = { get game() { return game; }, get view() { return view; }, get menu() { return menu; }, hud, on, get busy() { return busy; }, get todo() { return todo.length; }, battle, home };
    await home();
  } catch (e) { console.error(e); cover(true); $('lbar').parentNode.hidden = true; $('ltext').textContent = e.message === 'nogl' ? 'This browser cannot run WebGL 2, which the game needs. Try a current version of Chrome, Edge, Firefox or Safari.' : 'The game could not start: ' + e.message; }
})();
