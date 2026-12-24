import { smooth, clamp, lerp } from './util.js';

/* Each course is data plus two functions: the shape of the
   land and the colour of its ground. Points are [x, z, y]; the road closes on itself. */

export const COURSES = [
  {
    id: 'dawn', hour: '05:40', time: 5.67, name: 'Kumo Ridge', word: 'Dawn', seed: 11,
    blurb: 'Blossom, lake mist and quick changes of direction.',
    accent: '#ffb3c1', ink: '#3b2140',
    pts: [
      [-300, 360, 24], [-180, 372, 24], [-40, 360, 25], [90, 330, 28], [180, 262, 33], [280, 250, 38], [372, 300, 42], [470, 270, 47],
      [500, 160, 54], [440, 70, 61], [330, 60, 66], [250, 10, 70], [290, -90, 77], [390, -140, 83], [410, -250, 88],
      [320, -330, 88], [200, -310, 83], [130, -220, 76], [40, -190, 71], [-50, -250, 67], [-140, -330, 62], [-260, -340, 56],
      [-350, -270, 50], [-330, -170, 45], [-230, -110, 41], [-210, -20, 37], [-300, 40, 34], [-420, 50, 31], [-490, 130, 28], [-480, 250, 25], [-410, 335, 24],
    ],
    jumps: [[1.9, 1.9, 19], [19.2, 2.2, 20]],
    width: 7.2, shoulder: 2.4, barrier: 'lacquer', water: 14, bridges: [],
    sun: { az: 118, el: 9, color: '#ffc39a', power: 5 },
    sky: { zenith: '#4a6fb5', mid: '#c3a7cf', horizon: '#ffcdb4', glow: '#ff9a66', k: [5, 1.5], cloud: 0.5, cloudLit: '#ffd9cf', cloudShade: '#a18bb8', cloudScale: 0.55 },
    hemi: ['#b9bfe8', '#8a6f78', 1.25], fog: [0.00125, 22, 0.05, 0.0028], shafts: 0.55, exposure: 1.32,
    grade: { lift: '#2b1a3c', liftAmt: 0.05, gain: '#fff3ee', sat: 1.08, contrast: 1.04 },
    weather: { type: 'petal', count: 420 },
    height(x, z, d, ry, n) {
      const lakeD = Math.hypot((x - 60) / 1.35, z - 110);
      let h = 30 + n.fbm(x * 0.0032, z * 0.0032, 4) * 34 + (-z) * 0.055 + n.ridge(x * 0.0016 + 3, z * 0.0016, 5) * 95 * smooth(260, 900, Math.hypot(x, z));
      h = lerp(h, 4, 1 - smooth(70, 215, lakeD));
      return lerp(ry + (h - ry) * 0.75, h, smooth(20, 140, d));
    },
    ground: `
      float m = nz(p.xz*.011).r, s = nz(p.xz*.09).g;
      vec3 grass = mix(vec3(.10,.17,.055), vec3(.23,.27,.08), m*.9+s*.35);
      grass = mix(grass, vec3(.42,.22,.24), smoothstep(.56,.78, nz(p.xz*.02+.3).a)*.6);
      float tea = smoothstep(.50,.55,nz(p.xz*.0041+.23).a)*smoothstep(.80,.88,n.y); // tea terraces follow the contours
      float tr = p.y*2.6 + nz(p.xz*.02).r*2.; vec3 rowc = mix(vec3(.06,.12,.035), vec3(.24,.34,.07), smoothstep(-.5,.7,sin(tr*3.14))); grass = mix(grass, mix(rowc, vec3(.15,.22,.055), clamp(fwidth(tr)*1.6,0.,1.)), tea*.9);
      vec3 rock = mix(vec3(.18,.16,.17), vec3(.36,.32,.32), nz(vec2(p.x+p.z,p.y*2.)*.03).r);
      vec3 c = mix(rock, grass, smoothstep(.62,.8,n.y+ (s-.5)*.16));
      c = mix(vec3(.24,.2,.16), c, smoothstep(14.2,16.5,p.y+s));
      rough = .95;`,
  },
  {
    id: 'noon', hour: '12:15', time: 12.25, name: 'Redwall', word: 'Noon', seed: 23,
    blurb: 'Flat out between canyon walls. Crests will lift you.',
    accent: '#ffd23f', ink: '#4a1508',
    pts: [
      [-420, 330, 20], [-280, 350, 20], [-120, 350, 21], [40, 340, 24], [190, 350, 33], [330, 330, 30], [450, 270, 30], [530, 160, 36],
      [520, 30, 44], [440, -50, 50], [320, -60, 58], [210, -10, 52], [110, 70, 46], [0, 90, 44], [-80, 30, 48], [-70, -80, 56],
      [20, -160, 62], [150, -190, 60], [280, -230, 64], [340, -330, 68], [260, -420, 68], [110, -430, 62], [-60, -400, 60], [-220, -350, 52],
      [-360, -370, 44], [-490, -330, 38], [-540, -210, 33], [-480, -100, 30], [-370, -30, 30], [-330, 70, 27], [-410, 150, 24], [-520, 200, 21], [-540, 290, 20],
    ],
    jumps: [[2.2, 3, 21], [17, 3, 21], [22, 3.4, 22], [24.7, 2.8, 20]],
    width: 8, shoulder: 3, barrier: 'rail', water: null, bridges: [],
    sun: { az: 212, el: 46, color: '#fff1d6', power: 4.6 },
    sky: { zenith: '#1262b8', mid: '#4fa3dc', horizon: '#cfe4e6', glow: '#fff0c8', k: [4.2, 1.3], cloud: 0.4, cloudLit: '#ffffff', cloudShade: '#8fa9c4', cloudScale: 0.8 },
    hemi: ['#a8d0f2', '#b8683c', 1.35], fog: [0.0007, 10, 0.02, 0.0005], shafts: 0.12, exposure: 1.0,
    grade: { lift: '#3a1a10', liftAmt: 0.03, gain: '#fffaf0', sat: 1.12, contrast: 1.06 },
    weather: { type: 'dust', count: 260 },
    height(x, z, d, ry, n) {
      const open = smooth(-0.15, 0.45, n(x * 0.0042 + 9, z * 0.0042));
      const wall = 22 + open * 60 + n(x * 0.02, z * 0.02) * 9;
      const base = lerp(ry, 26 + n.fbm(x * 0.004, z * 0.004, 3) * 10, smooth(30, 160, d));
      const plate = n(x * 0.0036 + 40, z * 0.0036 - 12), top = 34 + 46 * smooth(-0.35, 0.5, plate);
      let u = smooth(wall, wall + 26, d + n.fbm(x * 0.045, z * 0.045, 3) * 10) * smooth(-0.42, -0.2, plate + (1 - open) * 0.25);
      const st = u * 4, f = st - Math.floor(st); u = (Math.floor(st) + smooth(0.55, 1, f)) / 4 * 0.86 + u * 0.14;
      return base + top * u + n.fbm(x * 0.03, z * 0.03, 3) * 1.8;
    },
    ground: `
      float s = nz(p.xz*.08).g, m = nz(p.xz*.012).r;
      float yy = p.y + nz(p.xz*.006).r*9. + s*.8;
      float band = nz(vec2(yy*.021,.37)).r*.6 + nz(vec2(yy*.09,.71)).g*.4;
      vec3 rock = mix(vec3(.30,.075,.03), vec3(.62,.25,.10), smoothstep(.3,.7,band));
      rock = mix(rock, vec3(.78,.50,.30), smoothstep(.62,.74,nz(vec2(yy*.034,.13)).a)*.7);
      rock *= .72+.5*nz(vec2(p.x+p.z,p.y*.35)*.05).r;
      vec3 sand = mix(vec3(.50,.21,.095), vec3(.70,.37,.18), m*.7+s*.4);
      sand = mix(sand, vec3(.30,.27,.12), smoothstep(.6,.72,nz(p.xz*.035).a)*.5);
      vec3 c = mix(rock, sand, smoothstep(.74,.9,n.y+(s-.5)*.1));
      rough = .97;`,
  },
  {
    id: 'dusk', hour: '19:50', time: 19.83, name: 'Costa Lume', word: 'Dusk', seed: 37,
    blurb: 'Along the sea wall, over the cove, up through the pines.',
    accent: '#ff8a3c', ink: '#2a1030',
    pts: [
      [-380, 335, 9], [-250, 350, 9], [-110, 340, 10], [20, 318, 13], [120, 325, 17], [215, 352, 20], [310, 352, 22], [400, 310, 25], [490, 240, 30],
      [520, 130, 37], [460, 40, 45], [350, 50, 53], [250, 110, 59], [150, 80, 65], [130, -20, 71], [210, -100, 78], [320, -130, 84], [380, -230, 88],
      [310, -330, 88], [180, -330, 83], [70, -270, 76], [-30, -200, 69], [-140, -200, 62], [-230, -280, 55], [-350, -300, 48], [-450, -230, 41],
      [-450, -120, 34], [-350, -60, 28], [-280, 20, 23], [-330, 110, 18], [-450, 140, 14], [-530, 210, 11], [-500, 305, 9],
    ],
    routes: [
      { name: 'Cove Cut', from: 2.3, to: 8.6, side: 1, rise: 13 },
      { name: 'Pine Viaduct', from: 19.1, to: 23.7, side: -1, rise: 16, roll: true },
    ],
    jumps: [[1.6, 2, 19], [20.3, 2.6, 21]],
    width: 7.2, shoulder: 2, barrier: 'stone', water: 0, bridges: [[4.15, 6.4]],
    sun: { az: 28, el: 7.5, color: '#ffa65a', power: 6.4 },
    sky: { zenith: '#34508f', mid: '#d08a8c', horizon: '#ffb263', glow: '#ff6a1f', k: [6.5, 1.7], cloud: 0.55, cloudLit: '#ffb07a', cloudShade: '#6f5684', cloudScale: 0.6 },
    hemi: ['#a3a9e0', '#a86c48', 1.75], fog: [0.00095, 4, 0.03, 0.001], shafts: 0.55, exposure: 1.36,
    grade: { lift: '#1c1440', liftAmt: 0.055, gain: '#fff4e4', sat: 1.1, contrast: 1.06 },
    weather: { type: 'mote', count: 220 },
    height(x, z, d, ry, n) {
      const coast = 392 + n(x * 0.006, 3.1) * 26 - 150 * Math.exp(-(((x - 235) / 62) ** 2)) + 26 * Math.exp(-(((x - 520) / 70) ** 2));
      const inl = coast - z;
      let h = inl < 0 ? Math.max(-26, inl * 0.32 - 1.5) : 1.5 + 15 * smooth(0, 26, inl) + inl * 0.085 + n.fbm(x * 0.0045, z * 0.0045, 4) * 26 * smooth(0, 180, inl);
      h += n.ridge(x * 0.0015, z * 0.0015 + 7, 5) * 150 * smooth(520, 1300, inl + Math.abs(x) * 0.25);
      const east = smooth(560, 760, x) + smooth(600, 800, -x) * 0.6;
      h = lerp(h, Math.min(h, -16), clamp(east) * smooth(500, 100, inl));
      return h;
    },
    ground: `
      float s = nz(p.xz*.09).g, m = nz(p.xz*.011).r;
      vec3 grass = mix(vec3(.20,.19,.055), vec3(.46,.35,.12), m*.8+s*.4);
      grass = mix(grass, vec3(.30,.18,.34), smoothstep(.6,.75,nz(p.xz*.025+.2).a)*.55);
      float fld = smoothstep(.50,.54,nz(p.xz*.0043+.61).a)*smoothstep(.86,.93,n.y); // vineyards
      vec2 cid = floor(p.xz/95.); float ang = fract(sin(dot(cid, vec2(12.9,78.2)))*43758.5)*3.14; float row = dot(p.xz, vec2(cos(ang), sin(ang)))*1.9;
      float px = fwidth(row); vec3 vine = mix(vec3(.44,.30,.17), vec3(.17,.23,.05), smoothstep(-.25,.35,sin(row)+(s-.5)*.9)); grass = mix(grass, mix(vine, vec3(.28,.26,.10), clamp(px*.55,0.,1.)), fld*.9);
      vec3 rock = mix(vec3(.34,.24,.17), vec3(.70,.55,.40), nz(vec2(p.x+p.z,p.y*2.6)*.028).r*.8+s*.25);
      vec3 c = mix(rock, grass, smoothstep(.72,.88,n.y+(s-.5)*.14));
      c = mix(vec3(.74,.60,.42), c, smoothstep(1.4,3.6,p.y+s*1.4));
      c *= mix(.45,1.,smoothstep(-.2,.9,p.y));
      rough = .93;`,
  },
  {
    id: 'night', hour: '23:58', time: 23.97, name: 'Vetr Pass', word: 'Midnight', seed: 58,
    blurb: 'Hairpins on packed snow, with the aurora for company.',
    accent: '#7df5c8', ink: '#04121f',
    pts: [
      [-330, 340, 30], [-200, 350, 30], [-60, 350, 31], [80, 335, 35], [190, 280, 41], [300, 280, 47], [410, 310, 53], [500, 250, 59],
      [490, 140, 66], [390, 100, 73], [280, 130, 79], [170, 100, 86], [180, 0, 94], [290, -30, 101], [400, -60, 107], [450, -160, 112],
      [390, -260, 114], [270, -260, 112], [170, -190, 107], [70, -240, 101], [30, -340, 95], [-90, -380, 88], [-190, -310, 81], [-180, -200, 74],
      [-80, -120, 68], [-90, -20, 62], [-200, 0, 56], [-300, -70, 51], [-410, -60, 45], [-470, 40, 40], [-420, 140, 36], [-470, 230, 32], [-440, 315, 30],
    ],
    jumps: [[1.9, 2.2, 20], [13, 2, 20]],
    width: 7.4, shoulder: 2.2, barrier: 'snow', water: 16, bridges: [], gallery: [[13.2, 14.9], [22.6, 23.6]],
    sun: { az: 300, el: 34, color: '#9dbcff', power: 1.05 }, moon: true, lamps: true,
    sky: { zenith: '#030b20', mid: '#0a2446', horizon: '#1e4a66', glow: '#2f6f8a', k: [3.2, 1.2], cloud: 0.16, cloudLit: '#29506e', cloudShade: '#0c1c33', cloudScale: 0.6, stars: 1, aurora: 1 },
    hemi: ['#3f7f9c', '#26405c', 1.15], fog: [0.0013, 28, 0.03, 0.0012], shafts: 0.0, exposure: 1.3,
    grade: { lift: '#041a33', liftAmt: 0.05, gain: '#eefaff', sat: 1.1, contrast: 1.03 },
    weather: { type: 'snow', count: 1500 },
    height(x, z, d, ry, n) {
      const lakeD = Math.hypot((x + 170) / 1.2, z - 170);
      let h = 40 + n.fbm(x * 0.0035, z * 0.0035, 4) * 40 + (-z) * 0.09 + n.ridge(x * 0.0019 + 1, z * 0.0019 + 4, 6) * 190 * smooth(230, 900, Math.hypot(x, z));
      h = lerp(h, 6, 1 - smooth(55, 165, lakeD));
      return lerp(ry + (h - ry) * 0.8, h, smooth(20, 120, d));
    },
    ground: `
      float s = nz(p.xz*.07).g, m = nz(p.xz*.01).r;
      vec3 snow = mix(vec3(.62,.72,.84), vec3(.86,.91,.97), m*.6+s*.5);
      vec3 rock = mix(vec3(.07,.08,.10), vec3(.19,.20,.24), nz(vec2(p.x+p.z,p.y*2.)*.035).r);
      vec3 c = mix(rock, snow, smoothstep(.60,.74,n.y+(s-.5)*.22+(m-.5)*.1));
      rough = .78;`,
  },
];

// Extra circuits share scenery with a tour stop, but have independent routes and terrain.
export const ALL_COURSES = [
  ...COURSES,
  {
    id: 'sol', base: 'noon', hour: '16:20', time: 16 + 1 / 3, name: 'Sol Basin', word: 'Afternoon', seed: 71,
    blurb: 'Twin crests on the salt flats, then a long climb to the rim.',
    accent: '#ffc578', ink: '#421b22',
    pts: [
      [-350, 320, 19], [-180, 320, 19], [0, 320, 19], [180, 320, 19], [340, 310, 21],
      [470, 250, 26], [535, 130, 34], [520, 0, 42], [430, -100, 50], [390, -230, 58],
      [295, -340, 66], [150, -390, 72], [0, -370, 76], [-110, -285, 77], [-115, -165, 72],
      [-20, -90, 65], [110, -65, 59], [185, 20, 54], [130, 115, 48], [0, 125, 42],
      [-135, 70, 36], [-250, -50, 32], [-305, -195, 31], [-405, -260, 30], [-510, -190, 28],
      [-555, -40, 25], [-555, 110, 22], [-490, 255, 20],
    ],
    routes: [
      { name: 'Canyon Rim', from: 3.4, to: 9.1, side: 1, rise: 14, roll: true },
      { name: 'Salt Run', from: 18, to: 23.5, side: -1, rise: 16 },
    ],
    jumps: [[1.15, 2.6, 22], [2.6, 3, 24], [20.8, 2, 22]],
    width: 8.6, shoulder: 3, barrier: 'rail', water: null, bridges: [],
    sun: { az: 253, el: 19, color: '#ffd09f', power: 5.3 },
    sky: { zenith: '#384e91', mid: '#a59cc4', horizon: '#ffcf99', glow: '#ff904a', k: [5, 1.6], cloud: 0.22, cloudLit: '#ffdfbc', cloudShade: '#937598', cloudScale: 0.45 },
    hemi: ['#bfbeed', '#c88058', 1.45], fog: [0.00086, 18, 0.03, 0.0006], shafts: 0.32, exposure: 1.12,
    grade: { lift: '#361835', liftAmt: 0.04, gain: '#fff5e6', sat: 1.06, contrast: 1.06 },
    weather: { type: 'dust', count: 320 },
    height(x, z, d, ry, n) {
      const rim = smooth(0, 480, 240 - z + 45 * n(x * 0.006, z * 0.006));
      const ridge = n.ridge(x * 0.002, z * 0.002, 4);
      return 17 + rim * (45 + 30 * n.fbm(x * 0.005, z * 0.005, 4))
        + ridge * 135 * smooth(490, 950, Math.hypot(x, z));
    },
    ground: `
      float grain = nz(p.xz*.08).g, m = nz(p.xz*.009).r;
      float strata = sin(p.y*.55 + m*5.)*.5+.5;
      vec3 cliff = mix(vec3(.22,.06,.055), vec3(.55,.21,.11), strata*.7+grain*.3);
      vec3 sand = mix(vec3(.49,.23,.12), vec3(.75,.46,.25), m);
      vec3 c = mix(cliff, sand, smoothstep(.73,.94,n.y));
      c = mix(vec3(.64,.59,.56)*(.8+grain*.3), c, smoothstep(17.,22.,p.y+m*3.));
      rough = .94;`,
  },
  {
    id: 'haku', base: 'dawn', hour: '08:30', time: 8.5, name: 'Haku Sound', word: 'Morning', seed: 89,
    blurb: 'Cross the sound twice between wooded switchbacks.',
    accent: '#84e6ec', ink: '#113243',
    pts: [
      [-310, 280, 30], [-165, 280, 27], [0, 280, 27], [165, 280, 27], [310, 315, 31],
      [435, 350, 38], [520, 275, 44], [490, 160, 51], [360, 125, 58], [240, 80, 65],
      [215, -30, 71], [305, -95, 77], [435, -90, 81], [510, -175, 83], [460, -295, 77],
      [340, -355, 69], [235, -300, 60], [175, -195, 51], [90, -145, 43], [0, -130, 39],
      [-105, -145, 39], [-200, -210, 43], [-260, -320, 49], [-380, -365, 56], [-485, -285, 62],
      [-465, -165, 68], [-355, -100, 71], [-235, -60, 68], [-200, 40, 62], [-290, 105, 55],
      [-415, 85, 48], [-510, 145, 41], [-460, 250, 34],
    ],
    routes: [
      { name: 'East Crossing', from: 2, to: 6.4, side: 1, rise: 18 },
      { name: 'West Crossing', from: 16, to: 22.2, side: -1, rise: 15, roll: true },
    ],
    jumps: [[11.65, 1.8, 21], [26.3, 2.1, 20]], mist: 0.0007,
    width: 7.6, shoulder: 2.4, barrier: 'lacquer', water: 14, bridges: [[1.2, 2.8], [17.6, 20.4]],
    sun: { az: 133, el: 29, color: '#fff4d6', power: 4.2 },
    sky: { zenith: '#2364a7', mid: '#79c5e4', horizon: '#fff3d9', glow: '#ffdeac', k: [4, 1.4], cloud: 0.55, cloudLit: '#fffdf3', cloudShade: '#8eacc7', cloudScale: 0.72 },
    hemi: ['#bde3ff', '#71957b', 1.4], fog: [0.00105, 21, 0.065, 0.002], shafts: 0.26, exposure: 1.07,
    grade: { lift: '#123550', liftAmt: 0.035, gain: '#f6ffff', sat: 1.08, contrast: 1.04 },
    weather: { type: 'petal', count: 240 },
    height(x, z, d, ry, n) {
      const shore = Math.abs(x) + 22 * n(z * 0.008, 4);
      const hills = 50 + 28 * n.fbm(x * 0.005, z * 0.005, 4)
        + 165 * n.ridge(x * 0.002, z * 0.002, 5) * smooth(400, 870, Math.hypot(x, z));
      return lerp(2, hills, smooth(88, 205, shore));
    },
    ground: `
      float grain = nz(p.xz*.07).g, m = nz(p.xz*.012).r;
      vec3 moss = mix(vec3(.045,.13,.075), vec3(.22,.36,.12), m*.8+grain*.25);
      vec3 rock = mix(vec3(.12,.16,.18), vec3(.36,.39,.38), grain);
      vec3 c = mix(rock, moss, smoothstep(.64,.85,n.y));
      c = mix(vec3(.47,.42,.33), c, smoothstep(14.,18.,p.y+grain));
      rough = .91;`,
  },
  {
    id: 'keys', base: 'dusk', name: 'Marea Keys', word: 'Lagoon', hour: '14:15', time: 14.25, seed: 109,
    blurb: 'Three ramp shortcuts above the island roads. Follow the gold arrows.',
    accent: '#68f4d1', ink: '#073139',
    pts: [
      [-420, 310, 11], [-270, 310, 11], [-120, 310, 11], [10, 390, 14], [140, 420, 16],
      [260, 330, 14], [390, 300, 12], [530, 230, 16], [555, 90, 22], [475, -15, 28],
      [340, -30, 27], [240, -100, 24], [260, -210, 20], [400, -270, 16], [420, -380, 14],
      [285, -445, 14], [115, -410, 15], [-20, -300, 17], [-150, -290, 18], [-270, -395, 15],
      [-405, -430, 13], [-525, -350, 11], [-530, -215, 15], [-410, -140, 25], [-270, -75, 33],
      [-215, 35, 34], [-300, 115, 26], [-440, 125, 20], [-545, 195, 14], [-535, 280, 11],
    ],
    routes: [
      { name: 'Lagoon Express', from: 1.2, to: 6, side: 1, rise: 12 },
      { name: 'Reef Crossing', from: 14.9, to: 20.2, side: -1, rise: 16, roll: true },
      { name: 'Cliff Run', from: 7.4, to: 11.4, side: 1, rise: 19 },
    ],
    width: 8.4, shoulder: 2.4, barrier: 'stone', water: 0, bridges: [[2.3, 4.7], [16.6, 19.1]],
    jumps: [[9.6, 2.2, 24], [13.3, 1.8, 22]],
    sun: { az: 225, el: 50, color: '#fff3d1', power: 4.3 },
    sky: { zenith: '#1872b1', mid: '#5ac8e6', horizon: '#cfeaf0', glow: '#fff3bf', k: [5, 1.5], cloud: 0.46, cloudLit: '#ffffff', cloudShade: '#83b3c7', cloudScale: 0.65 },
    hemi: ['#c3f4ff', '#88ad96', 1.45], fog: [0.0006, 12, 0.045, 0.0007], mist: 0.0004, shafts: 0.17, exposure: 1.06,
    grade: { lift: '#094354', liftAmt: 0.032, gain: '#fffbe9', sat: 1.1, contrast: 1.06 },
    weather: { type: 'mote', count: 140 },
    height(x, z, d, ry, n) {
      const reef = n.fbm(x * 0.005, z * 0.005, 4);
      const rock = smooth(0.08, 0.54, reef) * (40 + n.ridge(x * 0.004, z * 0.004, 4) * 95);
      return -10 + 15 * reef + rock + 3 * n(x * 0.035, z * 0.035);
    },
    ground: `
      float fleck = nz(p.xz*.087).r, reefMask = nz(p.xz*.014).g;
      vec3 turf = mix(vec3(.025,.17,.11),vec3(.24,.48,.14),reefMask);
      vec3 chalk = mix(vec3(.27,.26,.22),vec3(.74,.68,.47),fleck*.6+reefMask*.4);
      vec3 c = mix(chalk, turf, smoothstep(.66,.89,n.y+.1*fleck));
      c = mix(vec3(.9,.72,.43)*(.72+.3*fleck), c, smoothstep(2.,7.,p.y+reefMask*2.));
      rough = .9;`,
  },
];
export const courseById = id => ALL_COURSES.find(c => c.id === id);
