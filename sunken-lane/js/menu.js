// The opening screen: solo set-up, and the multiplayer lobby.
import { NATIONS, TEAMS, SIZES } from './data.js';
import { MAPS, mapDef } from './map.js';
import { mapPicture } from './overlay.js';
import { $, esc, BRIEF } from './hud.js';
import { Lobby, MAXP, transport, newCode, cleanCode } from './net.js';

const NAT = Object.keys(NATIONS);
const KIND = { land: 'Land', beach: 'Beach landing', channel: 'Land and sea', islands: 'Islands and fleets', sea: 'Ships only' }, LEVEL = ['Green', 'Regular', 'Veteran'], BASE = ['Headquarters only', 'Full base'];
const seg = (name, L, v, off) => L.map(([k, n]) => `<label><input type="radio" name="${name}" value="${k}"${String(k) === String(v) ? ' checked' : ''}${off ? ' disabled' : ''}><span>${n}</span></label>`).join('');
const sideNames = d => d.kind === 'beach' ? ['Land from the sea', 'Defend the coast'] : ['South, blue', 'North, red'];
const sizeText = z => { const s = SIZES[z] || SIZES[0]; return `Up to about ${s.units} units on each side.${z > 2 ? ' Needs a strong computer.' : ''}`; };
const pics = {}, pic = id => pics[id] ||= mapPicture(mapDef(id)).toDataURL();
const maps = (name, v, off) => `<div class="maps">${MAPS.map(m => `<label><input type="radio" name="${name}" value="${m.id}"${m.id === v ? ' checked' : ''}${off ? ' disabled' : ''}><span><img src="${pic(m.id)}" alt="" width="150" height="150"><b>${m.n}</b></span></label>`).join('')}</div>`;
const mapText = id => { const m = mapDef(id); return `<b>${KIND[m.kind]}.</b> ${m.place}. ${m.d}`; };
const pickOther = (n, d) => { const L = NAT.filter(k => k !== n); return L[(Math.random() * L.length) | 0]; };

export class Menu {
  constructor({ store, save, battle, audio, hud }) { Object.assign(this, { store, save, battle, audio, hud }); this.f = { map: 'valcourt', me: 'us', foe: 'de', side: 0, level: 1, base: 0, size: 1, ...(store.solo || {}) }; if (!NATIONS[this.f.me]) this.f.me = 'us'; if (this.f.foe !== 'any' && !NATIONS[this.f.foe]) this.f.foe = 'de'; document.querySelectorAll('#modes button').forEach(b => b.onclick = () => this.show(b.dataset.m)); this.solo(); const c = cleanCode(location.hash.replace(/^#join-?/, '')); if (/^#join/.test(location.hash) && c) { this.code = c; this.show('multi'); } }
  show(m) { this.m = m; document.querySelectorAll('#modes button').forEach(b => b.classList.toggle('on', b.dataset.m === m)); $('solo').hidden = m !== 'solo'; $('multi').hidden = m !== 'multi'; if (m === 'multi') this.multi(); }

  // ------------------------------------------------ solo
  solo() {
    const F = $('solo'), f = this.f, d = mapDef(f.map); f.side = +f.side; f.level = +f.level; f.base = +f.base; f.size = SIZES[f.size] ? +f.size : 1; const top = F.scrollTop; F.innerHTML = `<fieldset class="mapset"><legend>Map</legend>${maps('map', f.map)}<p class="note">${mapText(f.map)}</p></fieldset>
      <fieldset class="nat"><legend>Your nation</legend>${seg('me', NAT.map(n => [n, BRIEF[n]]), f.me)}<p class="note">${NATIONS[f.me].perk}</p></fieldset>
      <fieldset class="nat foe"><legend>Enemy nation</legend>${seg('foe', [...NAT.map(n => [n, BRIEF[n]]), ['any', 'Any']], f.foe)}</fieldset>
      <fieldset><legend>Army size</legend>${seg('size', SIZES.map((z, i) => [i, z.n]), f.size)}<p class="note">${sizeText(f.size)}</p></fieldset>
      <div class="two"><fieldset><legend>Side</legend>${seg('side', sideNames(d).map((n, i) => [i, n]), f.side)}</fieldset><fieldset><legend>Enemy commander</legend>${seg('level', LEVEL.map((n, i) => [i, n]), f.level)}</fieldset>${d.ships ? '' : `<fieldset><legend>Start with</legend>${seg('base', BASE.map((n, i) => [i, n]), f.base)}</fieldset>`}</div>
      <button id="go" type="submit">Take command</button>`; F.scrollTop = top;
    F.onchange = e => { const n = e.target.name, v = e.target.value; f[n] = v; if (n === 'map') { const m = mapDef(v); if (m.nat) { [f.me, f.foe] = +f.side ? [m.nat[1], m.nat[0]] : m.nat; } } this.save({ solo: { ...f } }); this.solo(); $('solo').querySelector(`input[name="${n}"][value="${v}"]`)?.focus({ preventScroll: true }); };
    F.onsubmit = e => { e.preventDefault(); this.audio.start(); this.battle(this.setup()); };
  }
  setup() { const f = this.f, foe = f.foe === 'any' ? pickOther(f.me) : f.foe; return { side: f.side, level: f.level, base: f.base, size: f.size, map: f.map, nats: f.side ? [foe, f.me] : [f.me, foe] }; }

  // ------------------------------------------------ multiplayer
  multi() {
    const E = $('multi'), L = this.lobby; if (L) return this.room(); E.innerHTML = `<p class="note">Two to ${MAXP} players, on either side. The computer commands any side nobody takes.</p>
      <label class="field">Your name<input id="nick" maxlength="18" autocomplete="nickname" placeholder="Player"></label>
      <button type="button" class="big" id="host">Host a game</button>
      <div class="join"><label class="field">Game code<input id="code" maxlength="12" autocomplete="off" autocapitalize="none" spellcheck="false"></label><button type="button" id="join">Join</button></div>
      <p class="note" id="netmsg" role="status"></p><claude-people></claude-people>`;
    $('nick').value = this.store.nick || ''; $('code').value = this.code || ''; $('nick').onchange = () => this.save({ nick: $('nick').value.trim().slice(0, 18) }); const act = code => { this.audio.start(); this.save({ nick: $('nick').value.trim().slice(0, 18) }); this.enter(code); }; $('host').onclick = () => act(newCode()); $('join').onclick = () => { const c = cleanCode($('code').value); if (c.length < 3) { $('netmsg').textContent = 'Type the code the host sees on their screen'; return; } act(c); }; $('code').onkeydown = e => { if (e.key === 'Enter') $('join').click(); };
  }
  async enter(code) {
    if (this.busy) return; this.busy = true; const say = t => { const e = $('netmsg'); if (e) e.textContent = t; }; say('Connecting'); $('host').disabled = $('join').disabled = true; try {
      const room = await transport().open(code); this.lobby = new Lobby(room, code, { name: this.store.nick, nat: this.f.me, team: 0, cfg: { map: this.f.map, level: +this.f.level, base: +this.f.base, size: +this.f.size, foe: this.f.foe === 'any' ? pickOther(this.f.me) : this.f.foe } }); this.lobby.changed = () => this.room(); this.lobby.start = g => this.launch(g); this.placed = false; this.key = ''; this.room();
    } catch (e) { $('host').disabled = $('join').disabled = false; say(e?.message && !/undefined|null/.test(e.message) ? e.message : 'Could not connect'); } this.busy = false;
  }
  quit() { this.lobby?.leave(); this.lobby = null; this.key = ''; this.multi(); }
  room() { // drawn again only when something in it changed
    const L = this.lobby, E = $('multi'); if (!L || L.match || L.starting || $('start').hidden) return; const me = L.L.find(p => p.me); if (!this.placed && L.L.length > 1 && L.last?.length > 1) { this.placed = true; if (!L.isHost && L.team(0).length > L.team(1).length) L.set({ t: 1 }); }
    const c = L.cfg, H = L.isHost, d = mapDef(c.map), N = L.nations(), full = !me && L.L.length >= MAXP, key = JSON.stringify([L.L.map(p => [p.id, p.nm, p.t, p.na, p.r, p.bad, !!p.up]), c, H, L.on, full]); if (key === this.key) return; this.key = key; if (full) { E.innerHTML = '<p class="note">That game is full.</p><button type="button" id="out">Back</button>'; $('out').onclick = () => this.quit(); return; }
    const team = t => { const P = L.team(t), lead = P[0], mine = lead?.me || !lead && H; return `<div class="team t${t}"><h3>${sideNames(d)[t]}</h3><ul>${P.map(p => `<li${p.me ? ' class="me"' : ''}><b>${esc(p.nm)}</b><small>${p.bad ? 'Needs to reload' : p.up ? 'In battle' : p === L.host ? 'Host' : p.r ? 'Ready' : 'Not ready'}</small></li>`).join('') || `<li class="cpu"><b>Computer</b><small>${LEVEL[c.level]}</small></li>`}</ul>${mine ? `<label class="field">Nation<select data-n="${t}">${NAT.map(n => `<option value="${n}"${n === N[t] ? ' selected' : ''}>${NATIONS[n].n}</option>`).join('')}</select></label>` : `<p class="note">${NATIONS[N[t]].n}</p>`}${me && me.t !== t ? `<button type="button" data-t="${t}">Move here</button>` : ''}</div>`; };
    const others = L.L.filter(p => !p.me), wait = others.filter(p => !p.r); E.innerHTML = `<div class="code"><span>Game code</span><b>${esc(L.code)}</b><button type="button" id="copy">Copy</button><claude-share></claude-share></div>${L.on ? '' : '<p class="note warn">Connection lost. Trying again</p>'}<div class="teams">${team(0)}${team(1)}</div>
      <fieldset class="mapset"><legend>Map${H ? '' : ', chosen by the host'}</legend>${maps('nmap', c.map, !H)}<p class="note">${mapText(c.map)}</p></fieldset><fieldset><legend>Army size</legend>${seg('nsize', SIZES.map((z, i) => [i, z.n]), c.size, !H)}<p class="note">${sizeText(c.size)}</p></fieldset><div class="two"><fieldset><legend>Computer commander</legend>${seg('nlevel', LEVEL.map((n, i) => [i, n]), c.level, !H)}</fieldset>${d.ships ? '' : `<fieldset><legend>Start with</legend>${seg('nbase', BASE.map((n, i) => [i, n]), c.base, !H)}</fieldset>`}</div>
      ${H ? `<button type="button" class="big" id="nstart"${L.ready ? '' : ' disabled'}>${L.ready ? 'Start the battle' : !others.length ? 'Waiting for someone to join' : `Waiting for ${esc(wait.map(p => p.nm).join(', ') || 'players')}`}</button>` : `<button type="button" class="big" id="nready">${me?.r ? 'Not ready after all' : 'Ready'}</button>`}<button type="button" id="out">Leave</button>`;
    for (const s of E.querySelectorAll('[data-n]')) s.onchange = () => +s.dataset.n === me.t ? L.set({ na: s.value, r: 0 }) : L.setCfg({ foe: s.value }); for (const b of E.querySelectorAll('[data-t]')) b.onclick = () => L.set({ t: +b.dataset.t, r: 0 }); E.onchange = e => { const n = e.target.name; if (n === 'nmap') L.setCfg({ map: e.target.value }); else if (n === 'nlevel') L.setCfg({ level: +e.target.value }); else if (n === 'nsize') L.setCfg({ size: +e.target.value }); else if (n === 'nbase') L.setCfg({ base: +e.target.value }); };
    $('copy').onclick = () => navigator.clipboard?.writeText(L.code).then(() => $('copy').textContent = 'Copied', () => $('copy').textContent = 'Select it'); $('out').onclick = () => this.quit(); if (H) $('nstart').onclick = () => { this.audio.start(); if (L.ready) L.launch(); }; else $('nready').onclick = () => { this.audio.start(); L.set({ r: me?.r ? 0 : 1 }); };
  }
}
