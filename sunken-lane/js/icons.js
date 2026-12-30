// Line icons on a 24 unit grid, shared by the buttons (SVG) and the battlefield overlay (canvas).
const C = (x, y, r) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
export const PATH = {
  // controls
  pause: 'M8 5v14M16 5v14', play: 'M7 5l12 7-12 7z', fx: `M4 7h9M17 7h3M4 17h3M11 17h9${C(15, 7, 2)}${C(9, 17, 2)}`, help: 'M9 9a3 3 0 1 1 4.500 2.600c-1 .6-1.500 1.200-1.500 2.400M12 18v.1', menu: 'M4 7h16M4 12h16M4 17h16', x: 'M6 6l12 12M18 6L6 18', ok: 'M5 13l5 5 9-11', lock: 'M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3',
  // support
  recon: 'M12 3v18M3 11h18M8.500 20h7', smoke: 'M6 18a4 4 0 0 1 .6-7.900A5 5 0 0 1 16 8.500a4.500 4.500 0 0 1 2 9.500z', decoy: 'M3 14h3M9 14h3M15 14h3M5 18h3M11 18h3M17 18h3M8 10V6h3M14 6h1v4', barrage: 'M7 3v8M12 6v8M17 3v8M4 20l3-4 3 3 2-4 3 4 2-3 3 4', strike: 'M12 3c3 3 3 8 0 13-3-5-3-10 0-13zM9 17l3 4 3-4',
  bombers: 'M12 2v10M3 7h18M9 12h6M7 15v5M12 17v5M17 15v5', rockets: 'M4 20L15 9M9 21L19 11M3 14L13 4M15 9l1-4M19 11l1-4M13 4l1-2', paras: 'M3 10a9 7 0 0 1 18 0zM3 10l9 9 9-9M9 10l3 9 3-9M12 19v3',
  // buildings
  hq: 'M6 22V2M6 3h13l-4 4 4 4H6', barracks: 'M3 20V11l9-7 9 7v9zM10 20v-6h4v6', supply: 'M4 7h16v13H4zM4 7l16 13M20 7L4 20', depot: `M2 16V8h10v8M12 11h5l4 3v2${C(7, 17.5, 2.5)}${C(17, 17.5, 2.5)}`, factory: 'M3 20V10l6 4v-4l6 4V4h5v16z', yard: `M12 8v13M7 11h10M4 14c0 4 4 7 8 7s8-3 8-7${C(12, 5, 2.5)}`, air: 'M12 2v20M3 12l9-3 9 3M8 21l4-2 4 2', battery: `M3 17L17 5M12 9l4 5${C(9, 17, 4)}`,
  tower: 'M7 3h10v6H7zM8 9L5 22M16 9l3 13M7 15h10', pillbox: 'M3 19c0-9 4-13 9-13s9 4 9 13zM7 13h10', nest: 'M3 15a9 7 0 0 0 18 0M12 15V3M9 3h6', lab: 'M9 3h6M10 3v6L4 20h16L14 9V3M7.500 15h9', coastal: 'M4 14h9v-4h8M4 14V9h6v5M2 19q2.500-3 5 0t5 0 5 0 5 0', flak: 'M6 20h12M12 20v-6M12 14L7 3M12 14l5-11',
  trench: 'M2 8h6l3 8h4l3-8h4', bags: 'M3 19v-5h9v5zM12 19v-5h9v5zM7.500 14V9h9v5', wire: `M2 12h20${C(7, 12, 4)}${C(12, 12, 4)}${C(17, 12, 4)}`, hogs: 'M4 5l16 15M20 5L4 20M12 3v18', mines: `M12 4v3M5 7l2 2M19 7l-2 2${C(12, 14, 6)}`, fleet: 'M2 14h20l-3 6H5zM7 14V9h10v5M12 9V4',
  // research
  heavy: 'M2 15a3 3 0 0 0 3 4h14a3 3 0 0 0 3-4zM6 15v-5h9v5M15 12h7', shells: 'M9 21V9c0-3 1.500-5 3-7 1.500 2 3 4 3 7v12zM9 17h6', plate: 'M12 2l8 3v6c0 5-3 9-8 11-5-2-8-6-8-11V5z', engines: `M12 2v4M12 18v4M2 12h4M18 12h4M5 5l3 3M16 16l3 3M19 5l-3 3M8 16l-3 3${C(12, 12, 4)}`, training: 'M4 8l8-4 8 4M4 13l8-4 8 4M4 18l8-4 8 4', radar: 'M4 8a9 9 0 0 0 12 12zM10 14l6-6M16 4a5 5 0 0 1 4 4M15 8l2-1', cruisers: 'M2 14h20l-3 5H5zM6 14v-3h5v3M13 14V7h3v7M2 12l4-1', torpedoes: 'M3 12h13a5 5 0 0 0 0-5H7M16 7a5 5 0 0 1 4 3M3 12V7h4M3 17q3-3 6 0t6 0 6 0', logistics: 'M4 7h16v13H4zM4 12h16M12 3v9', concrete: 'M3 6h18v12H3zM3 12h18M9 6v6M15 12v6', medicine: 'M10 4h4v6h6v4h-6v6h-4v-6H4v-4h6z',
};
export const svg = (k, x = '') => `<svg viewBox="0 0 24 24" aria-hidden="true" ${x}><path d="${PATH[k] || PATH.x}"/></svg>`;
const P2 = {};
export function draw(c, k, x, y, s) { const p = P2[k] ||= new Path2D(PATH[k] || PATH.x); c.save(); c.translate(x - s, y - s); c.scale(s / 12, s / 12); c.lineWidth = 2.6; c.lineCap = c.lineJoin = 'round'; c.stroke(p); c.restore(); }

// Staff-map unit symbols in a unit box -1..1.
const TAU = Math.PI * 2;
export function symbol(c, k, x, y, s) {
  c.save(); c.translate(x, y); c.scale(s, s); c.lineWidth = .2; c.lineJoin = c.lineCap = 'round'; c.beginPath(); const oval = () => c.ellipse(0, 0, 1.05, .6, 0, 0, TAU), hull = () => { c.moveTo(-1.3, .05); c.lineTo(1.3, .05); c.lineTo(.95, .62); c.lineTo(-.95, .62); c.closePath(); };
  switch (k) {
    case 'eng': c.moveTo(-1, .6); c.lineTo(-1, -.5); c.lineTo(1, -.5); c.lineTo(1, .6); c.moveTo(0, -.5); c.lineTo(0, .45); break;
    case 'inf': c.moveTo(-1.1, -.7); c.lineTo(1.1, .7); c.moveTo(1.1, -.7); c.lineTo(-1.1, .7); break;
    case 'mg': c.moveTo(0, .75); c.lineTo(0, -.75); c.moveTo(-.42, -.3); c.lineTo(0, -.78); c.lineTo(.42, -.3); c.moveTo(-.55, .35); c.lineTo(.55, .35); break;
    case 'at': c.moveTo(-.9, .7); c.lineTo(0, -.7); c.lineTo(.9, .7); break;
    case 'mor': c.moveTo(0, .1); c.lineTo(0, -.85); c.moveTo(-.36, -.5); c.lineTo(0, -.88); c.lineTo(.36, -.5); c.moveTo(.36, .42); c.arc(0, .42, .36, 0, TAU); break;
    case 'rec': c.moveTo(-1.1, .7); c.lineTo(1.1, -.7); break;
    case 'apc': oval(); c.moveTo(-.72, -.42); c.lineTo(.72, .42); c.moveTo(.72, -.42); c.lineTo(-.72, .42); break;
    case 'gun': c.moveTo(-.9, .7); c.lineTo(0, -.2); c.lineTo(.9, .7); c.moveTo(0, -.2); c.lineTo(0, -.85); c.moveTo(-.4, -.85); c.lineTo(.4, -.85); break;
    case 'tank': oval(); break;
    case 'td': oval(); c.moveTo(-.55, .34); c.lineTo(0, -.32); c.lineTo(.55, .34); break;
    case 'hvy': oval(); c.stroke(); c.beginPath(); c.ellipse(0, 0, .58, .26, 0, 0, TAU); c.fill(); break;
    case 'tb': hull(); c.moveTo(-.2, .05); c.lineTo(-.2, -.45); c.lineTo(.4, .05); break;
    case 'dd': hull(); c.moveTo(-.1, .05); c.lineTo(-.1, -.7); c.moveTo(.45, .05); c.lineTo(.45, -.35); break;
    case 'ca': hull(); c.moveTo(-.5, .05); c.lineTo(-.5, -.4); c.moveTo(0, .05); c.lineTo(0, -.85); c.moveTo(.5, .05); c.lineTo(.5, -.4); break;
  }
  c.stroke(); c.restore();
}
