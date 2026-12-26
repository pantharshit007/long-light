import { smooth, clamp, lerp } from './util.js';

/* Each course is data plus two functions: the shape of the
   land and the colour of its ground. Points are [x, z, y]; the road closes on itself.
   `routes` are upper roads reached by a ramp, and `trails` are dirt roads that leave through a gap in the barrier. */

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
    trails: [
      { name: 'Bamboo Lane', from: 20.17, to: 21.83, side: 1, pts: [[-192, -356.9, 60.3], [-220.9, -385.1, 59.6], [-257.2, -394.4, 58.9], [-293.7, -385.9, 57.8], [-319.5, -359.1, 56], [-327.5, -319.5, 53.6]] },
      { name: 'Tea Field Track', from: 23.8, to: 26.52, side: -1, pts: [[-211, -104.1, 39.2], [-181.3, -82.7, 36.8], [-165.2, -48.6, 34.9], [-178.3, -14.8, 33.5], [-202, 16.4, 32.4], [-227.8, 42.4, 31.8], [-259.5, 65.2, 31.6], [-294.9, 71.1, 31.7], [-330.3, 54.6, 32.1]] },
    ],
    jumps: [[1.9, 1.9, 19], [19.2, 2.2, 20]],
    width: 7.2, shoulder: 2.4, barrier: 'lacquer', water: 14, bridges: [],
    sun: { az: 118, el: 9, color: '#ffd0a8', power: 4.8 },
    sky: { zenith: '#4a7fc4', mid: '#a6c2e2', horizon: '#f6d8c8', glow: '#ffae80', k: [5, 1.5], cloudLit: '#ffe6da', cloudShade: '#a5a9c6',
      clouds: { at: [0.1, 0.62], base: 480, top: 760, cover: 0.62, size: 1500, cell: 8000, dens: 0.07, tower: 0.5, ragged: 1.2, high: 0.8, stretch: 2.6, turn: -25, lit: 0.95, far: 9000, wind: 4, under: 0.02 } },
    hemi: ['#c0cee6', '#8f827a', 1.3], fog: [0.00112, 20, 0.06, 0.0020], shafts: 0.3, exposure: 1.1,
    grade: { lift: '#1e2030', liftAmt: 0.014, gain: '#fffaf7', sat: 1.04, contrast: 1.07 },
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
    trails: [
      { name: 'Prospector Trail', from: 4.1, to: 6.93, side: 1, pts: [[243.8, 357, 32.8], [283, 370.1, 32.8], [320.2, 381.3, 33], [358.6, 386.7, 33.3], [395.7, 376.3, 33.3], [429.5, 352.6, 33.1], [463, 333.1, 32.7], [498.5, 317, 32.5], [520.9, 286.5, 32.7], [524.5, 245.5, 33.4], [523.3, 206.6, 34.4]] },
      { name: 'Dry Wash', from: 18.17, to: 20.65, side: 1, pts: [[328.5, -263.1, 65.4], [361.6, -278.6, 65.8], [387.6, -306.9, 65.9], [387.5, -343.1, 65.7], [376.3, -377.9, 65.4], [360.2, -410.7, 65.1], [338.7, -440.3, 65], [308.7, -460.7, 65.2], [270, -466.5, 65.4], [234.7, -457.6, 65.4], [201.4, -442.4, 64.9]] },
    ],
    jumps: [[2.2, 3, 21], [17, 3, 21], [22, 3.4, 22], [24.7, 2.8, 20]],
    width: 8, shoulder: 3, barrier: 'rail', water: null, bridges: [], gallery: [[10.1, 11.8]], tunnel: true,
    sun: { az: 212, el: 46, color: '#fff1d6', power: 4.6 },
    sky: { zenith: '#1262b8', mid: '#4fa3dc', horizon: '#cfe4e6', glow: '#fff0c8', k: [4.2, 1.3], cloudLit: '#ffffff', cloudShade: '#8fa9c4',
      clouds: { at: [0.3, 0.1], base: 1500, top: 2700, cover: 0.44, size: 2700, cell: 15000, dens: 0.085, tower: 0.95, ragged: 1, high: 0.3, stretch: 3.4, turn: 35, lit: 1.35, far: 24000, wind: 8 } },
    hemi: ['#a8d0f2', '#b8683c', 1.35], fog: [0.0007, 10, 0.02, 0.0005], shafts: 0.12, exposure: 1.0,
    grade: { lift: '#2a1a14', liftAmt: 0.012, gain: '#fffcf6', sat: 1.05, contrast: 1.08 },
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
    trails: [
      { name: 'Olive Track', from: 9.57, to: 11.38, side: 1, pts: [[476, 37.9, 43.9], [457.8, 4.2, 45.9], [426.3, -7.4, 47.6], [389.1, 2, 49.4], [356.2, 15.7, 51.2], [333.9, 46.4, 53.3]] },
      { name: 'Goat Path', from: 13.65, to: 15.15, side: -1, pts: [[118.8, -24.1, 70.3], [122.4, -63.7, 71.9], [147.8, -91.8, 74], [186, -102.5, 76.4]] },
    ],
    routes: [
      { name: 'Cove Cut', from: 2.3, to: 8.6, side: 1, rise: 13 },
      { name: 'Pine Viaduct', from: 19.1, to: 23.7, side: -1, rise: 16, roll: true },
    ],
    jumps: [[1.6, 2, 19], [20.3, 2.6, 21]],
    width: 7.2, shoulder: 2, barrier: 'stone', water: 0, bridges: [[4.15, 6.4]], gallery: [[15.65, 16.95]], tunnel: true,
    sun: { az: 28, el: 7.5, color: '#ffb478', power: 6.2 },
    sky: { zenith: '#2f63ad', mid: '#93b2d4', horizon: '#f8cd9a', glow: '#ff8c3c', k: [6, 1.7], cloudLit: '#ffbf8a', cloudShade: '#7c83a4',
      clouds: { at: [0.3, 0.75], base: 1500, top: 3500, cover: 0.42, size: 3300, cell: 17000, dens: 0.06, tower: 1, ragged: 1, high: 0.75, stretch: 2.8, turn: 60, lit: 1.25, air: 0.85, iceLit: 1.1, far: 26000, wind: 7, under: -0.03 } },
    hemi: ['#b9c9e2', '#a88a68', 1.6], fog: [0.00095, 4, 0.03, 0.001], shafts: 0.32, exposure: 1.16,
    grade: { lift: '#1a1c2c', liftAmt: 0.014, gain: '#fffaf1', sat: 1.05, contrast: 1.08 },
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
    trails: [
      { name: 'Loggers’ Track', from: 20.83, to: 22.27, side: 1, pts: [[-107.4, -390.6, 88], [-142.1, -402.9, 86.5], [-177.3, -391, 84.7], [-194.8, -355.8, 82.8], [-199, -319.4, 80.9]] },
      { name: 'Cabin Lane', from: 5.35, to: 7.35, side: 1, pts: [[372.4, 315.3, 52.1], [399.9, 342.1, 54.9], [432.9, 360.9, 57.2], [468.2, 348.8, 59], [492, 322.5, 60.1], [506, 286.9, 60.7], [509.8, 248.7, 61.1]] },
    ],
    jumps: [[1.9, 2.2, 20], [13, 2, 20]],
    width: 7.4, shoulder: 2.2, barrier: 'snow', water: 16, bridges: [], gallery: [[13.2, 14.9], [22.6, 23.6]],
    sun: { az: 300, el: 34, color: '#d2dcf2', power: 1.75 }, moon: true, lamps: true, beams: true,
    sky: { zenith: '#030b20', mid: '#0c2342', horizon: '#26485e', glow: '#2f6f8a', k: [3.2, 1.2], cloudLit: '#29506e', cloudShade: '#0c1c33', stars: 1, aurora: 1,
      clouds: { at: [0.8, 0.4], base: 2300, top: 2620, cover: 0.44, size: 2300, cell: 16000, dens: 0.016, tower: 0.3, ragged: 1, high: 0.45, stretch: 3, turn: 15, lit: 2.4, iceLit: 1.4, far: 26000, wind: 10 } },
    hemi: ['#667488', '#434a56', 1.12], fog: [0.0013, 28, 0.03, 0.0012], shafts: 0.0, exposure: 1.3,
    grade: { lift: '#0a1626', liftAmt: 0.018, gain: '#fffdf9', sat: 0.98, contrast: 1.08 },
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
    trails: [
      { name: 'Mesa Loop', from: 4.32, to: 7.1, side: 1, pts: [[426.5, 292.1, 22.6], [463, 290.6, 23.1], [501.6, 284.7, 24], [535.4, 271.4, 25.5], [567.6, 249.4, 27.4], [592.7, 219.6, 29.6], [604.5, 185.3, 31.9], [605.6, 146.4, 34.2], [599.3, 107.8, 36.5], [587.5, 73.3, 38.5], [566.3, 40.7, 40.3], [540.4, 15.1, 41.7]] },
      { name: 'Rim Trail', from: 13.57, to: 15.43, side: 1, pts: [[-130.1, -175.9, 71.2], [-129.5, -135.2, 68.1], [-106.4, -105.8, 65.6], [-74.3, -80.6, 63.9], [-41.9, -62.3, 63], [-2.4, -72.2, 62.5]] },
    ],
    routes: [
      { name: 'Canyon Rim', from: 3.4, to: 9.1, side: 1, rise: 14, roll: true },
      { name: 'Salt Run', from: 18, to: 23.5, side: -1, rise: 16 },
    ],
    jumps: [[1.15, 2.6, 22], [2.6, 3, 24], [20.8, 2, 22]],
    width: 8.6, shoulder: 3, barrier: 'rail', water: null, bridges: [],
    sun: { az: 253, el: 19, color: '#ffd09f', power: 5.3 },
    sky: { zenith: '#2f66b0', mid: '#8fb6da', horizon: '#f5dcb8', glow: '#ffa860', k: [5, 1.6], cloudLit: '#fff0dc', cloudShade: '#8f98b4',
      clouds: { at: [0.42, 0.9], base: 2000, top: 2500, cover: 0.34, size: 2300, cell: 15000, dens: 0.04, tower: 0.7, ragged: 1.1, high: 0.85, stretch: 3.6, turn: 75, lit: 1.35, iceLit: 1.05, far: 24000, wind: 9 } },
    hemi: ['#b6cef0', '#b98a66', 1.4], fog: [0.0006, 18, 0.03, 0.0004], shafts: 0.24, exposure: 1.02,
    grade: { lift: '#241c30', liftAmt: 0.014, gain: '#fffbf3', sat: 1.04, contrast: 1.08 },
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
    trails: [
      { name: 'Shrine Path', from: 7.85, to: 9.75, side: -1, pts: [[344.4, 131.8, 56.7], [309.9, 141.2, 56.7], [274.4, 137.6, 57.5], [241.9, 123.1, 59.1], [215.6, 98.9, 61.4], [201.6, 66.6, 64], [205.3, 31, 66.8]] },
      { name: 'Fern Track', from: 13, to: 14.3, side: 1, pts: [[519.1, -215.5, 81.8], [519.1, -258.3, 80.6], [504.9, -296.1, 79], [465.7, -310.1, 77]] },
    ],
    routes: [
      { name: 'East Crossing', from: 2, to: 6.4, side: 1, rise: 18 },
      { name: 'West Crossing', from: 16, to: 22.2, side: -1, rise: 15, roll: true },
    ],
    jumps: [[11.65, 1.8, 21], [26.3, 2.1, 20]], mist: 0.0035,
    width: 7.6, shoulder: 2.4, barrier: 'lacquer', water: 14, bridges: [[1.2, 2.8], [17.6, 20.4]],
    sun: { az: 133, el: 29, color: '#fff4d6', power: 4.2 },
    sky: { zenith: '#2766b4', mid: '#86bce8', horizon: '#f0f0ea', glow: '#ffe2ba', k: [4, 1.4], cloudLit: '#fffdf3', cloudShade: '#94a8c4',
      clouds: { at: [0.7, 0.05], base: 950, top: 1550, cover: 0.52, size: 2200, cell: 10000, dens: 0.05, tower: 0.7, ragged: 1, high: 0.4, stretch: 3, turn: -40, lit: 1.15, far: 15000, wind: 8 } },
    hemi: ['#c2dafa', '#83897c', 1.35], fog: [0.0009, 21, 0.065, 0.0011], shafts: 0.2, exposure: 1.1,
    grade: { lift: '#122c40', liftAmt: 0.016, gain: '#fbfffd', sat: 1.04, contrast: 1.07 },
    weather: { type: 'petal', count: 240 },
    height(x, z, d, ry, n) {
      const shore = Math.abs(x) + 22 * n(z * 0.008, 4);
      const hills = 50 + 28 * n.fbm(x * 0.005, z * 0.005, 4)
        + 165 * n.ridge(x * 0.002, z * 0.002, 5) * smooth(400, 870, Math.hypot(x, z));
      return lerp(2, hills, smooth(88, 205, shore));
    },
    ground: `
      float grain = nz(p.xz*.07).g, m = nz(p.xz*.012).r;
      vec3 moss = mix(vec3(.05,.10,.045), vec3(.19,.28,.09), m*.8+grain*.25);
      vec3 rock = mix(vec3(.085,.10,.095), vec3(.27,.285,.265), grain);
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
    trails: [
      { name: 'Dune Track', from: 21.35, to: 22.98, side: 1, pts: [[-553.6, -266.3, 11.9], [-565.6, -226.8, 12.5], [-558.8, -188.8, 13.8], [-528.3, -161.9, 15.8], [-492.2, -147.1, 18.5], [-450.8, -147.2, 21.5]] },
      { name: 'Palm Lane', from: 26.95, to: 28.5, side: 1, pts: [[-470.5, 124, 17.4], [-506.7, 125.6, 14.9], [-537.9, 144.2, 13.2], [-562.9, 170.6, 12.3], [-565.4, 205.1, 12.1]] },
    ],
    routes: [
      { name: 'Lagoon Express', from: 1.2, to: 6, side: 1, rise: 12 },
      { name: 'Reef Crossing', from: 14.9, to: 20.2, side: -1, rise: 16, roll: true },
      { name: 'Cliff Run', from: 7.4, to: 11.4, side: 1, rise: 19 },
    ],
    width: 8.4, shoulder: 2.4, barrier: 'stone', water: 0, bridges: [[2.3, 4.7], [16.6, 19.1]], gallery: [[23.6, 24.8]], tunnel: true,
    jumps: [[9.6, 2.2, 24], [13.3, 1.8, 22]],
    sun: { az: 225, el: 50, color: '#fff3d1', power: 4.3 },
    sky: { zenith: '#1a68b8', mid: '#5fb2ea', horizon: '#d6e8f4', glow: '#fff3cf', k: [5, 1.5], cloudLit: '#ffffff', cloudShade: '#8fa8c4',
      clouds: { at: [0.15, 0.33], base: 850, top: 2000, cover: 0.44, size: 1900, cell: 10500, dens: 0.09, tower: 1, ragged: 1.05, high: 0.2, stretch: 3, turn: 20, lit: 1.3, far: 22000, wind: 11 } },
    hemi: ['#c4e0fc', '#a09c88', 1.4], fog: [0.0006, 12, 0.045, 0.0007], mist: 0.002, shafts: 0.17, exposure: 1.06,
    grade: { lift: '#0c3040', liftAmt: 0.014, gain: '#fffdf4', sat: 1.06, contrast: 1.07 },
    weather: { type: 'mote', count: 140 },
    height(x, z, d, ry, n) {
      const reef = n.fbm(x * 0.005, z * 0.005, 4);
      const rock = smooth(0.08, 0.54, reef) * (40 + n.ridge(x * 0.004, z * 0.004, 4) * 95);
      return -10 + 15 * reef + rock + 3 * n(x * 0.035, z * 0.035);
    },
    ground: `
      float fleck = nz(p.xz*.087).r, reefMask = nz(p.xz*.014).g;
      vec3 turf = mix(vec3(.05,.13,.05),vec3(.22,.34,.10),reefMask);
      vec3 chalk = mix(vec3(.20,.19,.165),vec3(.56,.53,.44),fleck*.6+reefMask*.4);
      vec3 c = mix(chalk, turf, smoothstep(.66,.89,n.y+.1*fleck));
      c = mix(vec3(.9,.72,.43)*(.72+.3*fleck), c, smoothstep(2.,7.,p.y+reefMask*2.));
      rough = .9;`,
  },
  {
    id: 'jungle', hour: '10:20', time: 10 + 1 / 3, name: 'Selva Balam', word: 'Jungle', seed: 137,
    blurb: 'Green gloom, red mud and old temples. Time your run past the swinging logs.',
    accent: '#c8f05a', ink: '#12301c',
    pts: [
      [-360, 330, 22], [-210, 335, 22], [-60, 320, 23], [70, 270, 26], [190, 250, 30], [310, 300, 33], [430, 340, 33],
      [530, 270, 30], [530, 150, 25], [470, 50, 22], [420, -60, 24], [470, -180, 31], [420, -300, 39], [300, -330, 46],
      [210, -240, 52], [230, -120, 56], [140, -50, 58], [20, -90, 57], [-20, -210, 54], [-80, -330, 50], [-210, -370, 45],
      [-330, -310, 40], [-340, -190, 35], [-230, -110, 31], [-290, -10, 27], [-400, 60, 23], [-500, 150, 22], [-470, 270, 22],
    ],
    trails: [
      { name: 'Tapir Track', from: 4.55, to: 7.35, side: 1, pts: [[288.9, 313.2, 33.1], [319.1, 338.8, 34.1], [351.4, 361.7, 34.7], [394.7, 378.2, 34.7], [450.5, 377.2, 34.3], [495.6, 355.9, 33.5], [527.8, 322, 32], [547.3, 278.2, 30.3]] },
      { name: 'Temple Path', from: 19.1, to: 21.9, side: 1, pts: [[-125.3, -376.7, 48.3], [-166.9, -399.6, 47.6], [-216.6, -409.8, 46.7], [-266.7, -401.1, 45.4], [-311.5, -380.6, 44], [-351.9, -345.9, 42.3], [-373, -293, 39.9], [-369.3, -243.1, 37.5]] },
    ],
    routes: [
      { name: 'Canopy Walk', from: 9, to: 12.6, side: -1, rise: 17 },
      { name: 'Vine Bridge', from: 24, to: 27.4, side: 1, rise: 15, roll: true },
    ],
    jumps: [[3.2, 2.4, 21], [17.3, 2, 21]], mist: 0.0045, hazard: 'log',
    width: 7.6, shoulder: 2.4, barrier: 'bamboo', water: 12, bridges: [[8.05, 8.9], [24.3, 25.75]],
    sun: { az: 148, el: 37, color: '#fff0c4', power: 5.2 },
    sky: { zenith: '#3478b4', mid: '#a2c8de', horizon: '#e6ebe2', glow: '#fff2c8', k: [4, 1.5], cloudLit: '#fffdf0', cloudShade: '#94a4b0',
      clouds: { steps: 0.9, at: [0.9, 0.7], base: 1000, top: 3900, cover: 0.52, size: 3400, cell: 14000, dens: 0.06, tower: 1, ragged: 0.95, high: 0.15, stretch: 2, turn: 5, lit: 1.2, far: 12000, wind: 5 } },
    hemi: ['#c0d8dc', '#66704c', 1.15], fog: [0.0010, 16, 0.045, 0.0009], shafts: 0.24, exposure: 1.12,
    grade: { lift: '#0c2a1e', liftAmt: 0.018, gain: '#fdfff6', sat: 1.05, contrast: 1.08 },
    weather: { type: 'leaf', count: 210 },
    height(x, z, d, ry, n) {
      const bank = 95 + 42 * Math.sin(x / 170) + 9 * n(x * 0.017, 3.3), w = Math.abs(z - bank), far = Math.hypot(x, z);
      const hills = 27 + n.fbm(x * 0.0042, z * 0.0042, 4) * 26 - z * 0.03 + 25 * Math.exp(-((x - 110) ** 2 + (z + 70) ** 2) / 36000);
      // limestone towers: sheer sides and round tops, thin inside the lap and thick around it
      const p = n.fbm(x * 0.0066 + 31, z * 0.0066 - 8, 3), core = smooth(0.1, 0.24, p + 0.2 * smooth(420, 900, far) - 0.02);
      let h = lerp(ry + (hills - ry) * 0.72, hills, smooth(20, 140, d)) + core * smooth(60, 118, d) * (44 + 120 * smooth(0.1, 0.5, p) + 46 * smooth(380, 1000, far)) * (1 + 0.16 * n(x * 0.03, z * 0.03));
      h = Math.max(h, 15 + n(x * 0.02, z * 0.02) * 1.5);
      return lerp(4 + n(x * 0.03, z * 0.03) * 2.5, h, smooth(15, 47, w));
    },
    ground: `
      float s = nz(p.xz*.085).g, m = nz(p.xz*.013).r, k = nz(p.xz*.034 + .4).a;
      vec3 moss = mix(vec3(.018,.060,.016), vec3(.085,.190,.030), m*.75 + s*.45);
      vec3 earth = mix(vec3(.150,.050,.022), vec3(.330,.120,.048), s*.6 + m*.4); // red laterite under the leaves
      vec3 floor_ = mix(moss, earth, smoothstep(.60,.72,k)*.8);
      floor_ = mix(floor_, vec3(.075,.062,.030)*(.7+.7*s), smoothstep(.52,.70,nz(p.xz*.21).r)*.45);
      vec3 lime = mix(vec3(.17,.18,.155), vec3(.50,.50,.43), nz(vec2(p.x+p.z,p.y*.30)*.045).r*.75 + s*.25); // rain-streaked cliffs
      float run = nz(vec2((p.x-p.z)*.055 + p.y*.006, p.y*.0045)).g, hang = nz(vec2((p.x+p.z)*.012, p.y*.030 + (p.x-p.z)*.004)).a;
      lime *= mix(1., .52, smoothstep(.46,.72,run)); lime = mix(lime, vec3(.215,.150,.085), smoothstep(.56,.80,nz(vec2((p.x+p.z)*.021, p.y*.006)).r)*.35); // black where water runs, rust where it has stopped
      lime = mix(lime, vec3(.040,.095,.026), smoothstep(.40,.80,hang + (n.y-.25)*.5)*.8); // what grows on the ledges
      vec3 c = mix(lime, floor_, smoothstep(.56,.78,n.y+(s-.5)*.18));
      c = mix(mix(vec3(.10,.050,.026), vec3(.21,.115,.055), s), c, smoothstep(12.1,15.2,p.y+s*1.2));
      rough = mix(.62, .96, smoothstep(12.4,17.,p.y));`,
  },
  {
    id: 'dark', hour: '02:30', time: 2.5, name: 'Raven Fen', word: 'Blackout', seed: 163,
    blurb: 'No moon and no street lamps. Follow the reflectors, and look after your headlights.',
    accent: '#ffc247', ink: '#1a1206',
    pts: [
      [-300, -360, 12], [-160, -370, 12], [-20, -350, 12], [110, -300, 14], [230, -330, 18], [360, -360, 24], [470, -290, 31], [470, -170, 37],
      [370, -100, 41], [250, -130, 43], [150, -60, 42], [200, 50, 38], [330, 80, 32], [450, 140, 25], [500, 260, 18], [420, 360, 12],
      [280, 370, 9], [140, 340, 8], [0, 350, 8], [-130, 390, 8], [-270, 370, 9], [-380, 300, 13], [-360, 190, 18], [-250, 140, 22],
      [-130, 170, 24], [-40, 90, 25], [-100, -10, 23], [-230, -30, 20], [-350, -80, 17], [-440, -180, 14], [-410, -300, 12],
    ],
    trails: [
      { name: 'Peat Road', from: 4.8, to: 7.3, side: -1, pts: [[386.9, -374.3, 25.4], [431.5, -368.1, 27.7], [472.5, -347.8, 30], [505.9, -308.2, 32.1], [521.5, -258.2, 34.1], [515.3, -211.3, 35.6], [492.4, -169.9, 36.9]] },
      { name: 'Reed Bank', from: 21.05, to: 23.35, side: -1, pts: [[-406.4, 243.3, 15.4], [-405.8, 196.5, 16.9], [-379.8, 152, 18.5], [-340, 124.6, 19.8], [-297.4, 112.7, 21], [-251.5, 118.2, 22]] },
    ],
    jumps: [[4.6, 2, 20], [12.4, 2, 21]], mist: 0.006,
    width: 7.6, shoulder: 2.2, barrier: 'post', water: 5.2, bridges: [[17.2, 18.4]],
    sun: { az: 62, el: 32, color: '#8fa6d6', power: 0.16 }, moon: true, beams: true, dark: true,
    sky: { zenith: '#010204', mid: '#03060c', horizon: '#0b1018', glow: '#141c28', k: [5.5, 1.6], cloudLit: '#0a0f18', cloudShade: '#020306', stars: 0.35,
      clouds: { steps: 0.6, at: [0.62, 0.35], base: 700, top: 1700, cover: 0.95, fill: 0.06, size: 3200, cell: 11000, dens: 0.02, tower: 0.5, ragged: 0.9, lit: 1.6, air: 1.9, far: 20000, wind: 7 } },
    hemi: ['#3c4a64', '#1a1d22', 0.6], fog: [0.0024, 6, 0.06, 0.0032], shafts: 0, exposure: 1.5,
    grade: { lift: '#0a1424', liftAmt: 0.014, gain: '#fffaf2', sat: 1.02, contrast: 1.07 },
    weather: { type: 'mote', count: 300 },
    height(x, z, d, ry, n) {
      const wet = smooth(120, 250, z + 50 * n(x * 0.006, 2.2)) * smooth(760, 560, Math.abs(x) + z * 0.2);
      let h = 19 + n.fbm(x * 0.0045, z * 0.0045, 4) * 24 + 23 * Math.exp(-((x - 270) ** 2 + (z + 120) ** 2) / 42000)
        + n.ridge(x * 0.0017 + 5, z * 0.0017, 5) * 110 * smooth(430, 1000, Math.hypot(x, z));
      h = Math.max(h, 9 + n(x * 0.03, z * 0.03) * 1.5);
      h = lerp(ry + (h - ry) * 0.75, h, smooth(20, 130, d));
      return lerp(h, 4.9 + n.fbm(x * 0.021, z * 0.021, 3) * 4.2, wet); // black pools between tussocks
    },
    ground: `
      float s = nz(p.xz*.09).g, m = nz(p.xz*.012).r;
      vec3 heath = mix(vec3(.10,.085,.045), vec3(.27,.25,.12), m*.7+s*.45);
      heath = mix(heath, vec3(.17,.085,.12), smoothstep(.56,.72,nz(p.xz*.027+.2).a)*.7);
      vec3 peat = mix(vec3(.030,.022,.016), vec3(.085,.060,.040), s);
      heath = mix(heath, peat, smoothstep(.58,.70,nz(p.xz*.045+.7).r)*.8);
      vec3 rock = mix(vec3(.12,.125,.13), vec3(.33,.33,.32), nz(vec2(p.x+p.z,p.y*2.)*.035).r);
      vec3 c = mix(rock, heath, smoothstep(.60,.80,n.y+(s-.5)*.16));
      c = mix(peat, c, smoothstep(5.2,7.6,p.y+s));
      rough = mix(.55,.95,smoothstep(5.4,8.,p.y));`,
  },
];
export const courseById = id => ALL_COURSES.find(c => c.id === id);
