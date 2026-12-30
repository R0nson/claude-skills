// What a place looks like: soil, grass, sand and sea colours, building materials and tree shapes for each landscape.
const base = {
  grass: [.078, .108, .030], dry: [.150, .142, .052], wheat: [.310, .220, .078], soil: [.118, .078, .047], stubble: [.235, .182, .080], clover: [.074, .108, .034], mud: [.085, .062, .042], road: [.205, .172, .125], yard: [.170, .145, .100], sand: [.36, .29, .19], rock: [.17, .155, .13], wood: [.035, .05, .018],
  dryK: .28, beach: 17, bed: [.045, .05, .03], sea: [.030, .046, .034], absorb: [.62, .36, .44], wave: .6, foam: .5, lush: 1,
  plaster: ['#c9b795', '#b9a988', '#d3c5a6'], stone: ['#a89876', '#9d9078', '#b3a27c'], roof: ['#5c6067', '#8a5138', '#676158'], shutter: ['#5a7078', '#6d4a34', '#566a4c'], needles: 0, palm: 0, far: ['oak', 'oak', 'oak', 'oak', 'poplar'], farK: 1
};
export const THEMES = {
  bocage: {},
  steppe: { grass: [.112, .122, .036], dry: [.205, .172, .066], wheat: [.36, .25, .082], soil: [.062, .044, .031], mud: [.055, .042, .031], road: [.19, .152, .105], yard: [.20, .16, .10], dryK: .46, plaster: ['#dcd6c4', '#e2dccb', '#d5d0c2'], roof: ['#8d7746', '#977f4b', '#836f43'], shutter: ['#3f6a86', '#4d7d6a', '#7a4a34'], far: ['poplar', 'oak', 'poplar'], farK: .3 },
  coast: { beach: 58, sand: [.40, .325, .215], sea: [.020, .050, .052], absorb: [.62, .24, .20], bed: [.16, .145, .095], wave: 1.25, foam: 1 },
  dry: { beach: 15, grass: [.125, .118, .046], dry: [.225, .182, .086], soil: [.20, .135, .08], road: [.30, .25, .175], yard: [.27, .22, .15], sand: [.42, .35, .24], rock: [.27, .235, .18], sea: [.008, .046, .066], absorb: [.55, .17, .11], bed: [.20, .19, .13], dryK: .5, wave: .85, foam: .8, plaster: ['#d8b78a', '#e0cba6', '#cf9f7a'], stone: ['#c2ad86', '#b8a27c', '#c9b892'], roof: ['#a55d3c', '#b0694a', '#99583b'], shutter: ['#4f7566', '#3f5f7c', '#6a5a3c'], needles: 1, far: ['pine', 'poplar', 'pine'], farK: .4 },
  tropic: { beach: 14, grass: [.062, .120, .030], dry: [.120, .138, .042], sand: [.56, .49, .36], yard: [.40, .34, .24], road: [.47, .41, .30], mud: [.20, .16, .10], rock: [.20, .185, .16], sea: [.006, .070, .085], absorb: [.62, .105, .085], bed: [.42, .40, .28], dryK: .16, wave: .7, foam: .9, palm: 1, plaster: ['#c8bfa4', '#b7ae92', '#d6cdb3'], roof: ['#8a7748', '#7c6b43', '#968251'], shutter: ['#6d4a34', '#5a6f58', '#7a5a34'], far: ['palm'], farK: .5 },
  north: { beach: 7, grass: [.072, .080, .040], dry: [.130, .112, .060], sand: [.135, .125, .11], rock: [.115, .115, .115], soil: [.09, .075, .06], sea: [.008, .026, .036], absorb: [.62, .30, .26], bed: [.05, .055, .045], dryK: .5, wave: 1.7, foam: 1.2, needles: 1, spruce: 1, far: ['pine'], farK: .8 },
};
export let T = { ...base };
export function useTheme(def) { const k = def.theme === 'coast' && def.dry ? 'dry' : def.theme; T = { ...base, ...THEMES[k], key: k, seaMap: !!def.sea }; return T; }
