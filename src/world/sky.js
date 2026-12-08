import * as THREE from 'three';
import { setViewLight } from '../weapon/viewmodel.js';

/**
 * Time of day and weather, on every map.
 *
 * The clock (0..24 h) moves the sun and the moon across a painted sky dome (a gradient with a sun
 * disc and glow, the moon, stars at night and drifting clouds) and sets the lights and the fog
 * from a few keyframes (night, dawn, day, dusk). Each map's own look is kept at its usual time:
 * the sandbox maps at midday, the Dead Field at midnight.
 *
 * Weather goes on top: rain, a thunderstorm (heavier rain, wind, lightning bolts and thunder),
 * fog, or snow. Clouds close in, the light drops, the fog thickens, and the rain or snow falls
 * around you (it stops under a roof, where it sounds muffled).
 *
 * When it gets dark a flashlight comes on by itself (VS Undead has its own).
 * In a room the host's sky is everyone's sky (see net.js: 't: sky').
 */

export const TIMES = { dawn: 6.4, day: 12, dusk: 18.3, night: 0 };
export const WEATHERS = ['clear', 'rain', 'storm', 'fog', 'snow'];
const CYCLE_MINUTES = 16;           // a whole day and night with "Day and night cycle" on

const C = (hex) => new THREE.Color(hex);
/** Keyframes of a clear sky. core: the part of the day a map's own look is made for. */
const KEYS = [
  { h: 0, core: 'night', zen: 0x03050b, hor: 0x0e1321, light: 0.42, lightC: 0x8ea4d6, hemi: 0.3, hemiS: 0x34405e, hemiG: 0x111310, env: 0.07, fog: 0.55, stars: 1 },
  { h: 4.4, core: 'night', zen: 0x03050b, hor: 0x0e1321, light: 0.42, lightC: 0x8ea4d6, hemi: 0.3, hemiS: 0x34405e, hemiG: 0x111310, env: 0.07, fog: 0.55, stars: 1 },
  { h: 5.4, zen: 0x0c1530, hor: 0x3a3449, light: 0.3, lightC: 0x9a92c4, hemi: 0.36, hemiS: 0x4a4e6a, hemiG: 0x18181a, env: 0.1, fog: 0.6, stars: 0.5 },
  { h: 6.4, zen: 0x31507e, hor: 0xe09e72, light: 0.8, lightC: 0xffa565, hemi: 0.52, hemiS: 0x9296b0, hemiG: 0x3e3630, env: 0.18, fog: 0.75, stars: 0.04 },
  { h: 7.7, zen: 0x4f7fbc, hor: 0xc6c2b8, light: 1.55, lightC: 0xffe0b8, hemi: 0.75, hemiS: 0xcdd5df, hemiG: 0x55585b, env: 0.32, fog: 0.95, stars: 0 },
  { h: 12, core: 'day', zen: 0x5d8cc6, hor: 0x9ea4aa, light: 1.9, lightC: 0xffffff, hemi: 0.85, hemiS: 0xdfe6ee, hemiG: 0x55585b, env: 0.4, fog: 1, stars: 0 },
  { h: 16.2, zen: 0x5884bd, hor: 0xaaa9a6, light: 1.8, lightC: 0xfff0dc, hemi: 0.8, hemiS: 0xdcdfe6, hemiG: 0x57565a, env: 0.38, fog: 1, stars: 0 },
  { h: 17.5, zen: 0x3f5a8e, hor: 0xd6a07c, light: 1.05, lightC: 0xffa462, hemi: 0.6, hemiS: 0xa89cab, hemiG: 0x40342a, env: 0.24, fog: 0.85, stars: 0 },
  { h: 18.3, zen: 0x232c52, hor: 0xc56c4c, light: 0.5, lightC: 0xff7444, hemi: 0.46, hemiS: 0x6c5f7a, hemiG: 0x26201c, env: 0.15, fog: 0.72, stars: 0.12 },
  { h: 19.4, zen: 0x0a1126, hor: 0x252a40, light: 0.34, lightC: 0x8597cc, hemi: 0.35, hemiS: 0x3c4664, hemiG: 0x141412, env: 0.09, fog: 0.62, stars: 0.6 },
  { h: 20.8, core: 'night', zen: 0x03050b, hor: 0x0e1321, light: 0.42, lightC: 0x8ea4d6, hemi: 0.3, hemiS: 0x34405e, hemiG: 0x111310, env: 0.07, fog: 0.55, stars: 1 },
];
for (const k of KEYS) for (const n of ['zen', 'hor', 'lightC', 'hemiS', 'hemiG']) k[n] = C(k[n]);

/** What each kind of weather does to the light, the fog and the sky. */
const WX = {
  clear: { over: 0, light: 1, hemi: 1, fog: 1, dark: 0, rain: 0, snow: 0, wind: 0, grey: 0 },
  rain: { over: 0.85, light: 0.28, hemi: 0.82, fog: 0.6, dark: 0.3, rain: 1, snow: 0, wind: 0.25, grey: 0.75 },
  storm: { over: 1, light: 0.14, hemi: 0.7, fog: 0.5, dark: 0.45, rain: 1.6, snow: 0, wind: 0.9, grey: 0.85 },
  fog: { over: 0.6, light: 0.45, hemi: 0.95, fog: 0.3, dark: 0.12, rain: 0, snow: 0, wind: 0, grey: 0.7 },
  snow: { over: 0.8, light: 0.42, hemi: 0.95, fog: 0.5, dark: -0.1, rain: 0, snow: 1, wind: 0.4, grey: 0.85 },
};

// ---------------------------------------------------------------- the sky dome
const DOME_VERT = `
  varying vec3 vDir;
  void main() {
    vDir = position;
    vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    gl_Position = p.xyww;
  }`;
const DOME_FRAG = `
  uniform vec3 uZen, uHor, uFog, uSunDir, uMoonDir, uSunCol, uCloud;
  uniform float uSunVis, uMoonVis, uStars, uHaze, uOver, uFlash, uTime, uDay, uBlood;
  varying vec3 vDir;
  float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float noise(vec3 x) {
    vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
               mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
  }
  float fbm(vec3 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * noise(p); p *= 2.03; a *= 0.5; } return s; }
  void main() {
    vec3 d = normalize(vDir);
    float y = d.y;
    vec3 col = mix(uHor, uZen, pow(clamp(y, 0.0, 1.0), 0.5));
    float sd = max(dot(d, uSunDir), 0.0);
    float clear = 1.0 - uOver;
    // stars (fixed to the sky, a slow twinkle)
    if (uStars > 0.001 && y > 0.0) {
      vec3 p = d * 170.0, c = floor(p);
      float h = hash(c);
      float s = step(0.993, h) * smoothstep(0.32, 0.05, length(fract(p) - 0.5));
      s *= 0.55 + 0.45 * sin(uTime * (1.5 + h * 3.0) + h * 80.0);
      col += vec3(0.85, 0.9, 1.0) * s * uStars * clear * clamp(y * 4.0, 0.0, 1.0) * (0.6 + 0.8 * fract(h * 37.0));
    }
    // the sun: a glow around it and a bright disc
    col += uSunCol * (pow(sd, 5.0) * 0.32 + pow(sd, 48.0) * 0.55) * uSunVis * (1.0 - uOver * 0.75);
    col += uSunCol * smoothstep(0.99925, 0.9997, sd) * 4.0 * uSunVis * clear;
    // the moon
    float md = dot(d, uMoonDir);
    col += vec3(0.3, 0.36, 0.5) * pow(max(md, 0.0), 30.0) * 0.4 * uMoonVis * (1.0 - uOver * 0.7);
    // a blood moon: bigger, red, with a red glow round it and a red cast over the whole sky
    col += vec3(0.75, 0.08, 0.04) * (pow(max(md, 0.0), 6.0) * 0.55 + pow(max(md, 0.0), 60.0) * 0.6) * uBlood * uMoonVis;
    float disc = smoothstep(mix(0.99935, 0.9985, uBlood), mix(0.99965, 0.99895, uBlood), md);
    float shade = 0.82 + 0.18 * noise(d * 900.0);
    vec3 moonCol = mix(vec3(0.85, 0.89, 1.0) * 1.25, vec3(1.25, 0.32, 0.18), uBlood);
    col = mix(col, moonCol * shade, disc * uMoonVis * (1.0 - uOver * 0.92));
    // clouds: drifting patches on a clear day, a low grey ceiling in bad weather
    if (y > -0.05) {
      vec2 uv = d.xz / (max(y, 0.0) + 0.14);
      float n = fbm(vec3(uv * 0.9 + vec2(uTime * 0.006, uTime * 0.002), uTime * 0.003));
      float cover = smoothstep(0.62 - uOver * 0.45, 0.9 - uOver * 0.4, n) * smoothstep(-0.05, 0.12, y);
      vec3 cl = uCloud * (0.8 + 0.35 * n) + uSunCol * pow(sd, 6.0) * 0.25 * uSunVis * uDay;
      col = mix(col, cl, clamp(cover * (0.55 + uOver * 0.4) + uOver * 0.6, 0.0, 1.0) * (1.0 - uHaze * 0.5));
    }
    // fog: the horizon melts into it; thick fog hides most of the sky
    float band = 1.0 - smoothstep(0.0, 0.22 + uHaze * 0.6, y);
    col = mix(col, uFog, clamp(max(band, uHaze * (1.0 - 0.35 * clamp(y, 0.0, 1.0))), 0.0, 1.0));
    col += uFlash * vec3(0.72, 0.78, 1.0);
    col = mix(col, col * vec3(1.5, 0.42, 0.36) + vec3(0.035, 0.0, 0.0), uBlood * 0.85);
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

// ---------------------------------------------------------------- rain and snow
/** Raindrops: short streaks in a box that follows the camera, falling and wrapping (all on the GPU). */
function makeRain() {
  const uniforms = {
    uTime: { value: 0 }, uCenter: { value: new THREE.Vector3() }, uBox: { value: new THREE.Vector3(36, 20, 36) },
    uWind: { value: new THREE.Vector2() }, uOpacity: { value: 0 }, uTint: { value: new THREE.Color(1, 1, 1) }, uFar: { value: 18 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, fog: false,
    vertexShader: `
      uniform float uTime, uFar; uniform vec3 uCenter, uBox; uniform vec2 uWind;
      attribute float aEnd, aRand;
      varying float vA;
      void main() {
        float sp = 13.0 + aRand * 4.0;
        vec3 p = position * uBox;
        p.y -= uTime * sp;
        p.xz += uWind * uTime;
        vec3 lo = uCenter - uBox * vec3(0.5, 0.4, 0.5);
        p = lo + mod(p - lo, uBox);
        vec3 v = normalize(vec3(uWind.x, -sp, uWind.y));
        p -= v * aEnd * (0.45 + aRand * 0.35);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        float dist = length(p - uCenter);
        vA = clamp(1.0 - (dist - uFar * 0.55) / (uFar * 0.45), 0.0, 1.0) * clamp((-mv.z - 0.6) * 1.5, 0.0, 1.0) * mix(0.9, 0.12, aEnd);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform float uOpacity; uniform vec3 uTint;
      varying float vA;
      void main() {
        gl_FragColor = vec4(uTint, vA * uOpacity);
        if (gl_FragColor.a < 0.01) discard;
      }`,
  });
  return { uniforms, mat };
}

function flakeTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 32;
  const g = c.getContext('2d'), grd = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.45, 'rgba(255,255,255,.7)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(c);
}
/** Snowflakes: like the rain, but slow, drifting and blown along by the wind. */
function makeSnow() {
  const uniforms = {
    uTime: { value: 0 }, uCenter: { value: new THREE.Vector3() }, uBox: { value: new THREE.Vector3(40, 20, 40) },
    uWind: { value: new THREE.Vector2() }, uOpacity: { value: 0 }, uTint: { value: new THREE.Color(1, 1, 1) }, uFar: { value: 20 },
    uScale: { value: 400 }, uMap: { value: flakeTexture() },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, fog: false,
    vertexShader: `
      uniform float uTime, uScale, uFar; uniform vec3 uCenter, uBox; uniform vec2 uWind;
      attribute float aRand;
      varying float vA;
      void main() {
        vec3 p = position * uBox;
        p.y -= uTime * (0.9 + aRand * 0.7);
        p.x += sin(uTime * 0.6 + aRand * 23.0) * 0.7;
        p.z += cos(uTime * 0.47 + aRand * 17.0) * 0.7;
        p.xz += uWind * uTime;
        vec3 lo = uCenter - uBox * vec3(0.5, 0.35, 0.5);
        p = lo + mod(p - lo, uBox);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        float d = -mv.z;
        vA = clamp(1.0 - (length(p - uCenter) - uFar * 0.6) / (uFar * 0.4), 0.0, 1.0) * clamp((d - 0.8) * 1.2, 0.0, 1.0);
        gl_PointSize = 0.1 * (0.7 + aRand * 0.6) * uScale / max(d, 0.1);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform sampler2D uMap; uniform float uOpacity; uniform vec3 uTint;
      varying float vA;
      void main() {
        float a = texture2D(uMap, gl_PointCoord).a * uOpacity * vA;
        if (a < 0.02) discard;
        gl_FragColor = vec4(uTint, a);
      }`,
  });
  return { uniforms, mat };
}

const DROPS = { minimum: 0, verylow: 1500, low: 3000, medium: 6000, high: 9000, ultra: 12000 };

// ---------------------------------------------------------------- lightning
/** A jagged bolt from the clouds to the ground (with a couple of forks), as one thin glowing tube. */
function boltGeometry(top, bottom, rnd) {
  const path = new THREE.CurvePath();
  const pts = [top.clone()];
  const n = 14;
  for (let i = 1; i < n; i++) {
    const p = top.clone().lerp(bottom, i / n);
    p.x += (rnd() - 0.5) * 7; p.z += (rnd() - 0.5) * 7;
    pts.push(p);
  }
  pts.push(bottom.clone());
  for (let i = 0; i < pts.length - 1; i++) path.add(new THREE.LineCurve3(pts[i], pts[i + 1]));
  const geos = [new THREE.TubeGeometry(path, n * 3, 0.32, 4, false)];
  for (let f = 0; f < 2; f++) {
    const at = 3 + Math.floor(rnd() * 6);
    const fork = new THREE.CurvePath();
    let a = pts[at].clone();
    for (let i = 0; i < 4; i++) {
      const b = a.clone().add(new THREE.Vector3((rnd() - 0.5) * 9, -4 - rnd() * 5, (rnd() - 0.5) * 9));
      fork.add(new THREE.LineCurve3(a, b)); a = b;
    }
    geos.push(new THREE.TubeGeometry(fork, 12, 0.18, 4, false));
  }
  return geos;
}

const _c = new THREE.Color(), _c2 = new THREE.Color(), _v = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const grey = (c, k) => { const l = c.r * 0.3 + c.g * 0.55 + c.b * 0.15; return c.lerp(_c2.setRGB(l, l, l * 1.04), k); };

export class Atmosphere {
  /** { scene, camera, map, audio, settings } */
  constructor({ scene, camera, map, audio, settings }) {
    this.scene = scene; this.camera = camera; this.map = map; this.audio = audio; this.settings = settings;
    this.hour = 12;               // now (0..24)
    this.hourTo = 12;             // where the clock is going (a change eases over a few seconds)
    this.hourRate = 0;            // hours per second while easing
    this.cycle = false;           // the clock keeps running
    this.weather = 'clear';
    this.wx = { ...WX.clear };    // the weather as it is now (eases between kinds)
    this.wxFrom = null; this.wxT = 1; this.wxDur = 1;
    this.time = 0;
    this.flash = 0;               // lightning: 0..1
    this.boltT = 8 + Math.random() * 8;
    this.indoors = false; this.indoorT = 0; this.precipAlpha = 0;
    this.darkness = 0;            // 0 bright day .. 1 night (the flashlight comes on)
    this.blood = 0; this.bloodTo = 0; this.bloodRate = 1;   // VS Undead's blood moon (0..1)
    this.ray = new THREE.Raycaster(); this.ray.far = 40;
    this.isHost = () => true;     // set by main.js: only the host (or alone) starts lightning
    this.onBolt = null;           // set by main.js: tell the room about a strike
    this.state = this.newState();

    // the sky dome (drawn behind everything, follows the camera)
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, depthTest: true, fog: false,
      uniforms: {
        uZen: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uFog: { value: new THREE.Color() }, uCloud: { value: new THREE.Color() },
        uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uMoonDir: { value: new THREE.Vector3(0, -1, 0) }, uSunCol: { value: new THREE.Color() },
        uSunVis: { value: 0 }, uMoonVis: { value: 0 }, uStars: { value: 0 }, uHaze: { value: 0 }, uOver: { value: 0 }, uFlash: { value: 0 }, uTime: { value: 0 }, uDay: { value: 1 }, uBlood: { value: 0 },
      },
      vertexShader: DOME_VERT, fragmentShader: DOME_FRAG,
    }));
    this.dome.renderOrder = -100;
    this.dome.frustumCulled = false;
    this.dome.name = 'sky';
    scene.add(this.dome);

    // rain and snow
    this.rain = makeRain(); this.snow = makeSnow();
    this.rainObj = null; this.snowObj = null;
    this.setQuality(settings.get('graphics'));
    settings.onChange((k, v) => { if (k === 'graphics') this.setQuality(v); });

    // lightning bolt (rebuilt for each strike)
    this.boltMat = new THREE.MeshBasicMaterial({ color: 0xe4ecff, transparent: true, opacity: 0, fog: false, toneMapped: false, depthWrite: false, blending: THREE.AdditiveBlending });
    this.bolt = new THREE.Group(); this.bolt.visible = false; this.bolt.renderOrder = -50;
    scene.add(this.bolt);

    // a flashlight that comes on by itself in the dark (sandbox; VS Undead has its own)
    this.lamp = new THREE.SpotLight(0xe6edff, 0, 36, 0.62, 0.55, 1.3);
    this.lampTarget = new THREE.Object3D();
    this.lamp.target = this.lampTarget;
    scene.add(this.lamp, this.lampTarget);
    this.lampOn = 0;
    this.viewLevel = 1; this.viewTint = new THREE.Color(1, 1, 1);
  }

  newState() {
    return { zen: new THREE.Color(), hor: new THREE.Color(), lightC: new THREE.Color(), hemiS: new THREE.Color(), hemiG: new THREE.Color(), light: 1, hemi: 1, env: 0.4, near: 30, far: 150, stars: 0 };
  }

  setQuality(level) {
    const n = DROPS[level] ?? 6000;
    this.lowSky = level === 'minimum' || level === 'verylow';
    if (this.dropCount === n) return;
    this.dropCount = n;
    for (const o of [this.rainObj, this.snowObj]) if (o) { this.scene.remove(o); o.geometry.dispose(); }
    this.rainObj = this.snowObj = null;
    if (!n) return;
    // rain: two vertices per drop (head and tail), same random spot
    const pos = new Float32Array(n * 6), end = new Float32Array(n * 2), rr = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      const x = Math.random(), y = Math.random(), z = Math.random(), q = Math.random();
      pos.set([x, y, z, x, y, z], i * 6); end[i * 2 + 1] = 1; rr[i * 2] = rr[i * 2 + 1] = q;
    }
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    rg.setAttribute('aEnd', new THREE.BufferAttribute(end, 1));
    rg.setAttribute('aRand', new THREE.BufferAttribute(rr, 1));
    this.rainObj = new THREE.LineSegments(rg, this.rain.mat);
    const sn = Math.round(n * 0.6), sp = new Float32Array(sn * 3), sr = new Float32Array(sn);
    for (let i = 0; i < sn; i++) { sp[i * 3] = Math.random(); sp[i * 3 + 1] = Math.random(); sp[i * 3 + 2] = Math.random(); sr[i] = Math.random(); }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    sg.setAttribute('aRand', new THREE.BufferAttribute(sr, 1));
    this.snowObj = new THREE.Points(sg, this.snow.mat);
    for (const o of [this.rainObj, this.snowObj]) { o.frustumCulled = false; o.renderOrder = 6; o.visible = false; this.scene.add(o); }
  }

  // ------------------------------------------------------------ changing it
  /**
   * Set the time and/or the weather. blend: seconds to ease into it (0 = at once).
   * { hour, weather, cycle }: leave one out to keep it.
   */
  set({ hour, weather, cycle, blood } = {}, blend = 0) {
    if (cycle !== undefined) this.cycle = !!cycle;
    if (blood !== undefined) { this.bloodTo = blood ? 1 : 0; this.bloodRate = 1 / Math.max(blend, 0.001); }
    if (hour !== undefined && hour !== null) {
      const h = ((hour % 24) + 24) % 24;
      if (blend > 0) {
        // always forwards: the clock never runs back
        let diff = h - this.hour; if (diff < 0) diff += 24;
        this.hourTo = this.hour + diff; this.hourRate = Math.max(diff / blend, 0.0001);
      } else { this.hour = this.hourTo = h; this.hourRate = 0; }
    }
    if (weather && WX[weather] && weather !== this.weather) {
      this.weather = weather;
      this.wxFrom = { ...this.wx }; this.wxT = 0; this.wxDur = Math.max(blend, 0.001);
      if (weather === 'storm') this.boltT = Math.min(this.boltT, 3 + Math.random() * 4);
    }
  }

  /** What friends need to see the same sky. */
  record() { return { h: Math.round(this.hourTo * 1000) / 1000 % 24, w: this.weather, c: this.cycle ? 1 : 0, bm: this.bloodTo }; }
  /** A friend: the host's sky. */
  apply(e, blend = 0) {
    if (e.bolt) { this.strike(e.bolt); return; }
    // the cycle drifts a little between updates: jump only when it's far off
    let h = e.h;
    if (e.c && this.cycle) { let d = ((h - this.hour) % 24 + 36) % 24 - 12; if (Math.abs(d) < 0.15) h = undefined; }
    this.set({ hour: h, weather: e.w, cycle: !!e.c, blood: e.bm || 0 }, e.b ?? blend);
  }

  // ------------------------------------------------------------ the look
  /** Sun or moon direction for a clock time: overhead at noon (sun) or midnight (moon), set by the map. */
  bodyDir(hour, out) {
    const a = ((hour - 12) / 24) * Math.PI * 2;
    const el = Math.asin(Math.sin(this.el0) * Math.cos(a));
    const az = this.az0 + a * 0.9;
    return out.set(Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az));
  }

  /** The clear sky at this hour on this map (keyframes, with the map's own look at its usual time). */
  clearSky(hour, def, out) {
    const h = ((hour % 24) + 24) % 24;
    let i = KEYS.length - 1;
    while (i > 0 && KEYS[i].h > h) i--;
    const a = KEYS[i], b = KEYS[(i + 1) % KEYS.length];
    const span = ((b.h - a.h) + 24) % 24 || 24;
    const t = (((h - a.h) + 24) % 24) / span;
    const fa = this.keyFor(a, def, _ka), fb = this.keyFor(b, def, _kb);
    out.zen.copy(fa.zen).lerp(fb.zen, t); out.hor.copy(fa.hor).lerp(fb.hor, t);
    out.lightC.copy(fa.lightC).lerp(fb.lightC, t);
    out.hemiS.copy(fa.hemiS).lerp(fb.hemiS, t); out.hemiG.copy(fa.hemiG).lerp(fb.hemiG, t);
    for (const k of ['light', 'hemi', 'env', 'near', 'far', 'stars']) out[k] = fa[k] + (fb[k] - fa[k]) * t;
    return out;
  }

  keyFor(k, def, out) {
    const own = !!def && k.core === (def.timeCore || 'day');
    const fog = own ? (def.fog || [35, 170]) : (def?.fogDay || def?.fog || [35, 170]);
    const mul = own ? 1 : k.fog;
    const pick = (name, val) => (own && val !== undefined ? out[name].set(val) : out[name].copy(k[name]));
    pick('zen', undefined); pick('hor', def?.sky); pick('lightC', def?.sunColor);
    pick('hemiS', def?.hemiSky); pick('hemiG', def?.hemiGround);
    out.light = own && def.sun !== undefined ? def.sun : k.light;
    out.hemi = own && def.hemi !== undefined ? def.hemi : k.hemi;
    out.env = own && def.env !== undefined ? def.env : k.env;
    out.near = fog[0] * mul; out.far = fog[1] * mul;
    out.stars = k.stars;
    return out;
  }

  /** The map changed: its sun direction and usual time. */
  onMapLoaded(def) {
    const sd = def?.sunDir ? _v.set(...def.sunDir) : _v.set(14, 26, 10);
    sd.normalize();
    this.el0 = Math.max(0.5, Math.asin(sd.y));
    this.az0 = Math.atan2(sd.x, sd.z);
  }

  // ------------------------------------------------------------ lightning
  /** A lightning strike: [direction (radians), distance (m), seed]. */
  strike(b) {
    const [ang, dist, seed] = b;
    let s = seed * 9301 + 49297;
    const rnd = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
    const cam = this.camera.getWorldPosition(_v);
    const far = Math.min(dist, (this.camera.far || 300) * 0.75);
    const x = cam.x + Math.sin(ang) * far, z = cam.z + Math.cos(ang) * far;
    for (const c of [...this.bolt.children]) { c.geometry.dispose(); this.bolt.remove(c); }
    for (const g of boltGeometry(new THREE.Vector3(x, 70, z), new THREE.Vector3(x + (rnd() - 0.5) * 6, 0, z + (rnd() - 0.5) * 6), rnd)) this.bolt.add(new THREE.Mesh(g, this.boltMat));
    this.bolt.visible = true;
    this.boltAge = 0;
    this.flash = 1;
    const delay = Math.min(2.6, 0.15 + dist / 340);
    const vol = Math.max(0.35, 1.1 - dist / 220) * (this.indoors ? 0.6 : 1);
    setTimeout(() => this.audio.play(dist < 70 ? 'thunder' : 'thunderFar', vol), delay * 1000);
  }

  // ------------------------------------------------------------ every frame
  /** ctx: { title, lamp (the flashlight may come on), dt } */
  update(dt, { title = false, lamp = true } = {}) {
    this.time += dt;
    const map = this.map, def = map.def, scene = this.scene;
    if (this.el0 === undefined) this.onMapLoaded(def);
    // the clock
    if (this.hourRate > 0) {
      const step = Math.min(this.hourTo - this.hour, this.hourRate * dt);
      this.hour += step;
      if (this.hour >= this.hourTo - 1e-6) { this.hour = this.hourTo = this.hourTo % 24; this.hourRate = 0; }
    } else if (this.cycle) {
      this.hour = (this.hour + dt * 24 / (CYCLE_MINUTES * 60)) % 24;
      this.hourTo = this.hour;
    }
    // the weather easing in
    if (this.wxT < 1) {
      this.wxT = Math.min(1, this.wxT + dt / this.wxDur);
      const k = smooth(0, 1, this.wxT), to = WX[this.weather];
      for (const n in to) this.wx[n] = this.wxFrom[n] + (to[n] - this.wxFrom[n]) * k;
    }
    const W = this.wx;
    if (this.blood !== this.bloodTo) this.blood = this.bloodTo > this.blood ? Math.min(this.bloodTo, this.blood + dt * this.bloodRate) : Math.max(this.bloodTo, this.blood - dt * this.bloodRate);
    const cam = this.camera.getWorldPosition(_cam);

    if (title) {
      // the title screen keeps its own daylight look (map.setTitleMode sets its fog)
      this.dome.visible = false; this.bolt.visible = false;
      if (this.rainObj) this.rainObj.visible = this.snowObj.visible = false;
      const S = this.clearSky(12, null, this.state);
      map.sun.intensity = S.light; map.sun.color.copy(S.lightC);
      map.hemi.intensity = S.hemi; map.hemi.color.copy(S.hemiS); map.hemi.groundColor.copy(S.hemiG);
      scene.environmentIntensity = S.env;
      map.sunOffset.set(14, 26, 10).multiplyScalar(2.2);
      this.lamp.intensity = 0;
      this.audio.weather(0, 0, 0);
      if (this.viewLevel !== 1) { this.viewLevel = 1; this.viewTint.setRGB(1, 1, 1); setViewLight(1, this.viewTint); }
      return;
    }

    const S = this.clearSky(this.hour, def, this.state);
    // the sun and the moon
    const sun = this.bodyDir(this.hour, _sun), moon = this.bodyDir(this.hour + 12, _moon);
    const sunUp = smooth(-0.05, 0.1, sun.y), moonUp = smooth(-0.04, 0.12, moon.y) * (1 - sunUp);
    const useSun = sunUp >= moonUp;
    const body = useSun ? sun : moon;
    const lightK = Math.max(sunUp, moonUp);
    map.sunOffset.copy(body).multiplyScalar(70);
    // weather on top: less direct light, greyer and closer fog
    const over = W.over;
    const fogC = grey(_fog.copy(S.hor), W.grey * over).multiplyScalar(1 - W.dark * over * 0.6);
    if (W.snow > 0) fogC.lerp(_c.setRGB(0.62, 0.65, 0.7).multiplyScalar(0.25 + 0.75 * (1 - this.darknessOf(S))), W.snow * 0.5);
    // the blood moon: red moonlight and a dark red haze
    const bl = this.blood;
    if (bl > 0) {
      S.lightC.lerp(_c.setRGB(1, 0.32, 0.24), bl * 0.85);
      S.hemiS.lerp(_c.setRGB(0.42, 0.1, 0.08), bl * 0.7);
      fogC.lerp(_c.setRGB(0.16, 0.025, 0.02), bl * 0.75);
    }
    map.sun.intensity = S.light * lightK * W.light * (1 + bl * 0.7);
    map.sun.color.copy(S.lightC);
    map.hemi.intensity = S.hemi * W.hemi + this.flash * 2.2;
    map.hemi.color.copy(grey(_c.copy(S.hemiS), W.grey * over * 0.6));
    if (this.flash > 0) map.hemi.color.lerp(_c.setRGB(0.8, 0.86, 1), Math.min(1, this.flash));
    map.hemi.groundColor.copy(S.hemiG);
    scene.environmentIntensity = S.env * (1 - over * 0.3);
    const near = Math.max(0.8, S.near * W.fog), far = Math.max(16, S.far * W.fog);
    if (!map.titleMode) {
      map.sky.copy(fogC);
      scene.fog.color.copy(fogC);
      scene.fog.near = near; scene.fog.far = far;
    }
    // the dome
    const U = this.dome.material.uniforms;
    const R = (this.camera.far || 300) * 0.92;
    this.dome.visible = true;
    this.dome.position.copy(cam); this.dome.scale.setScalar(R);
    U.uZen.value.copy(S.zen); grey(U.uZen.value, W.grey * over).multiplyScalar(1 - W.dark * over * 0.5);
    U.uHor.value.copy(fogC); U.uFog.value.copy(fogC);
    U.uCloud.value.copy(fogC).lerp(_c.copy(S.zen), 0.25).multiplyScalar(0.92 + (1 - over) * 0.25);
    U.uSunDir.value.copy(sun); U.uMoonDir.value.copy(moon);
    U.uSunCol.value.copy(S.lightC).multiplyScalar(0.9);
    U.uSunVis.value = smooth(-0.12, 0.05, sun.y);
    U.uMoonVis.value = smooth(-0.03, 0.08, moon.y) * (1 - smooth(-0.1, 0.15, sun.y) * 0.85);
    U.uStars.value = S.stars;
    U.uHaze.value = Math.min(0.94, Math.max(0, (140 - far) / 105));
    U.uOver.value = over;
    U.uFlash.value = this.flash * 0.45 * (1 - U.uHaze.value * 0.5);
    U.uTime.value = this.time;
    U.uDay.value = sunUp;
    U.uBlood.value = bl;

    // lightning: the host (or you alone) decides when; friends get the same strike
    if (W.rain > 1.2 && this.weather === 'storm' && this.isHost()) {
      this.boltT -= dt;
      if (this.boltT <= 0) {
        this.boltT = 5 + Math.random() * 12;
        const b = [Math.random() * Math.PI * 2, 45 + Math.random() * 150, Math.floor(Math.random() * 100000)];
        this.strike(b);
        this.onBolt?.(b);
      }
    }
    if (this.bolt.visible) {
      this.boltAge += dt;
      const a = this.boltAge;
      this.boltMat.opacity = (a < 0.06 ? 1 : a < 0.11 ? 0.2 : a < 0.2 ? 0.9 : Math.max(0, 0.9 - (a - 0.2) * 4)) * (1 - U.uHaze.value * 0.75);
      if (a > 0.45) this.bolt.visible = false;
    }
    if (this.flash > 0) {
      const a = this.boltAge ?? 1;
      this.flash = a < 0.06 ? 1 : a < 0.11 ? 0.25 : a < 0.2 ? 0.85 : Math.max(0, this.flash - dt * 2.6);
    }

    // rain and snow around you, stopping under a roof
    this.indoorT -= dt;
    if (this.indoorT <= 0 && (W.rain > 0.01 || W.snow > 0.01)) {
      this.indoorT = 0.25;
      this.ray.set(cam, UP);
      this.indoors = this.ray.intersectObjects(map.solidMeshes, false).length > 0;
    }
    this.precipAlpha += ((this.indoors ? 0 : 1) - this.precipAlpha) * Math.min(1, dt * 3);
    const wind = W.wind;
    const windV = _w2.set(Math.sin(this.time * 0.07) * 0.3 + 1, Math.cos(this.time * 0.05) * 0.3 + 0.4).normalize().multiplyScalar(wind * 5);
    const lightLevel = Math.min(1, 0.18 + S.hemi * W.hemi * 0.7 + this.flash);
    if (this.rainObj) {
      const ru = this.rain.uniforms;
      ru.uTime.value = this.time; ru.uCenter.value.copy(cam); ru.uWind.value.copy(windV);
      ru.uOpacity.value = Math.min(1, W.rain) * 0.42 * this.precipAlpha;
      ru.uTint.value.setRGB(0.62, 0.68, 0.78).multiplyScalar(lightLevel);
      ru.uBox.value.set(36, 20, 36);
      this.rainObj.visible = ru.uOpacity.value > 0.005;
      this.rainObj.geometry.setDrawRange(0, Math.round(this.dropCount * 2 * Math.min(1, W.rain / 1.6 + 0.35)));
      const su = this.snow.uniforms;
      su.uTime.value = this.time; su.uCenter.value.copy(cam); su.uWind.value.copy(windV).multiplyScalar(0.5);
      su.uOpacity.value = W.snow * 0.9 * this.precipAlpha;
      su.uTint.value.setRGB(0.95, 0.97, 1).multiplyScalar(Math.min(1, 0.3 + lightLevel));
      su.uScale.value = innerHeight * 0.55;
      this.snowObj.visible = su.uOpacity.value > 0.005;
    }
    this.audio.weather(Math.min(1, W.rain), wind, this.indoors ? 1 : 0);

    // how dark it is (the flashlight, and VS Undead's)
    this.darkness = this.darknessOf(S, W, lightK);
    this.lampOn += ((lamp ? smooth(0.35, 0.8, this.darkness) : 0) - this.lampOn) * Math.min(1, dt * 2.5);
    this.lamp.intensity = this.lampOn * 26;
    // the item in your hands: dimmer in the dark (the flashlight still lights it a little), tinted by the light
    const vl = Math.min(1, Math.max(0.3, 1 - this.darkness * 0.72) + this.flash * 0.6);
    _tint.copy(S.lightC).lerp(_c.setRGB(1, 1, 1), 0.55 + 0.45 * this.darkness);
    if (Math.abs(vl - this.viewLevel) > 0.004 || !_tint.equals(this.viewTint)) { this.viewLevel = vl; this.viewTint.copy(_tint); setViewLight(vl, _tint); }
    if (this.lampOn > 0.01) {
      const q = this.camera.getWorldQuaternion(_q);
      this.lamp.position.copy(cam).add(_v.set(0.15, -0.12, 0).applyQuaternion(q));
      this.lampTarget.position.copy(cam).add(_v.set(0, 0, -10).applyQuaternion(q));
    }
  }

  darknessOf(S, W = this.wx, lightK = 1) {
    const lit = S.hemi * W.hemi + S.light * lightK * W.light * 0.3;
    return 1 - smooth(0.42, 0.95, lit);
  }
}
const keyOut = () => ({ zen: new THREE.Color(), hor: new THREE.Color(), lightC: new THREE.Color(), hemiS: new THREE.Color(), hemiG: new THREE.Color() });
const _ka = keyOut(), _kb = keyOut();
const _tint = new THREE.Color(), _cam = new THREE.Vector3(), _sun = new THREE.Vector3(), _moon = new THREE.Vector3(), _fog = new THREE.Color(), _w2 = new THREE.Vector2(), _q = new THREE.Quaternion();
