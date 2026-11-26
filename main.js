import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const CONFIG = {
  name: '亲爱的你',
  age: null,
  message: [
    '愿你被这个世界温柔以待',
    '愿你喜欢的事，都能慢慢做成',
    '愿平凡的日子也有小小的惊喜',
    '往后的每一岁，都更自在',
    '生日快乐，今天的星光都送给你',
  ],
  sender: '',
};

const $ = (id) => document.getElementById(id);
const TAU = Math.PI * 2;
const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
const rand = (min, max) => min + Math.random() * (max - min);
const pick = (array) => array[Math.floor(Math.random() * array.length)];
const ease = (n) => n * n * (3 - 2 * n);
const unit = (n) => clamp(n, 0, 1);

// Decode exactly once. Strip controls, bidi overrides and markup delimiters before
// inserting the resulting plain text. Array.from avoids cutting surrogate pairs.
function queryValue(key) {
  for (const piece of location.search.slice(1).split('&')) {
    const split = piece.indexOf('=');
    if (split < 0 || piece.slice(0, split) !== key) continue;
    try {
      return decodeURIComponent(piece.slice(split + 1).replace(/\+/g, ' '));
    } catch {
      return '';
    }
  }
  return '';
}

function clean(value) {
  const stripped = String(value || '').replace(/[\x00-\x1f\x7f-\x9f\u200e\u200f\u202a-\u202e\u2066-\u2069<>]/g, '');
  return Array.from(stripped.replace(/\s+/g, ' ').trim()).slice(0, 32).join('');
}

const name = clean(queryValue('name')) || clean(CONFIG.name) || '亲爱的你';
const sender = clean(queryValue('from')) || clean(CONFIG.sender);
const age = queryValue('age') || String(CONFIG.age || '');
const candleCount = /^[1-9]\d*$/.test(age) ? Math.min(9, Number(age)) : 5;
const compact = matchMedia('(pointer: coarse)').matches || devicePixelRatio < 1.15
  || (navigator.deviceMemory > 0 && navigator.deviceMemory <= 4);
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const stage = $('stage');
const sceneSlot = $('scene');

$('recipient').textContent = name;
$('card-name').textContent = name + '!';
$('signature').textContent = sender ? '—— ' + sender : '';

const TIERS = [
  { r: 1.93, b: -1.27, h: .77, side: [0xcf6597, 0xf092b0, 0x8f4479], top: [0xffbed3, 0xff96b9] },
  { r: 1.42, b: -.50, h: .71, side: [0xe59d91, 0xfbbaaf, 0xbc737d], top: [0xffdcba, 0xffb7c0] },
  { r: .92, b: .21, h: .68, side: [0xcb608e, 0xf094b3, 0xa34c80], top: [0xffc5d7, 0xffa3c4] },
];

const colors = new Map();
const color = (hex) => {
  if (!colors.has(hex)) colors.set(hex, new THREE.Color(hex));
  return colors.get(hex);
};

function sphere(radius) {
  const y = rand(-1, 1);
  const a = rand(0, TAU);
  const ring = Math.sqrt(1 - y * y);
  return [radius * ring * Math.cos(a), radius * y, radius * ring * Math.sin(a)];
}

// All point systems use the same soft, perspective-correct point shader. A
// system can supply a small vertex-motion rule without streaming new positions.
function pointBuilder() {
  const positions = [], inks = [], info = [], extra = [];
  return {
    add(x, y, z, hex, size, energy = 1, glow = 0, motionData = null) {
      positions.push(x, y, z);
      const ink = color(hex);
      inks.push(ink.r, ink.g, ink.b);
      info.push(size, rand(0, TAU), energy, glow);
      if (motionData) extra.push(...motionData);
      else extra.push(0, 0, 0, 0);
    },
    build(shared, options = {}) {
      const geometry = new THREE.BufferGeometry();
      const put = (key, data, width) => geometry.setAttribute(key, new THREE.Float32BufferAttribute(data, width));
      put('position', positions, 3);
      put('aInk', inks, 3);
      put('aInfo', info, 4);
      put('aExtra', extra, 4);
      if (options.assemble) {
        const scatter = new Float32Array(positions.length);
        for (let i = 0; i < scatter.length; i += 3) {
          scatter.set(sphere(Math.cbrt(Math.random()) * 6.1), i);
        }
        put('aScatter', scatter, 3);
      }
      const uniforms = {
        ...shared,
        uOpacity: { value: 1 },
        uEvent: { value: -1 },
      };
      const material = new THREE.ShaderMaterial({
        uniforms,
        transparent: true,
        depthWrite: false,
        depthTest: options.depth !== false,
        blending: THREE.AdditiveBlending,
        vertexShader: `
          uniform float uTime, uScale, uPixelRatio, uProgress, uExplode, uOpacity, uEvent, uFlame;
          attribute vec3 aInk;
          attribute vec4 aInfo, aExtra;
          varying vec3 vInk;
          varying float vAlpha, vGlow;
          ` + (options.assemble ? 'attribute vec3 aScatter;' : '') + `
          void main() {
            vec3 p = position;
            float size = aInfo.x;
            float phase = aInfo.y;
            float opacity = uOpacity;
            float sparkle = 0.84 + 0.16 * sin(uTime * (1.6 + 0.23 * phase) + phase);
            float energy = aInfo.z * sparkle;
            ` + (options.vertex || '') + `
            ` + (options.assemble ? `
              float gather = smoothstep(0.0, 1.0, clamp(uProgress * 1.22 - phase * 0.035, 0.0, 1.0));
              p = mix(aScatter, p, gather);
              p += (aScatter * 0.39 + p * 0.45) * uExplode;
              opacity *= mix(0.62, 1.0, gather);
            ` : '') + `
            ` + (options.screenSpace ? `
              float pixels = size * uPixelRatio;
              gl_Position = vec4(p.xy, 0.999, 1.0);
            ` : `
              vec4 view = modelViewMatrix * vec4(p, 1.0);
              float pixels = size * uScale / max(1.0, -view.z);
              gl_Position = projectionMatrix * view;
            `) + `
            vAlpha = opacity * min(1.0, pixels * pixels / 1.44);
            vInk = aInk * energy;
            vGlow = aInfo.w;
            gl_PointSize = clamp(pixels, 1.2, 108.0);
            if (opacity <= 0.001) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          }
        `,
        fragmentShader: `
          varying vec3 vInk;
          varying float vAlpha, vGlow;
          void main() {
            vec2 q = (gl_PointCoord - 0.5) * 2.0;
            float d2 = dot(q, q);
            if (d2 >= 1.0) discard;
            float core = (1.0 - smoothstep(0.035, 1.0, d2)) * exp(-1.6 * d2);
            float haze = exp(-4.7 * d2) * (1.0 - smoothstep(0.55, 1.0, d2));
            gl_FragColor = vec4(vInk, vAlpha * mix(core, haze, vGlow));
            #include <colorspace_fragment>
          }
        `,
      });
      const points = new THREE.Points(geometry, material);
      points.frustumCulled = false;
      return points;
    },
  };
}

function cakeGeometry(shared) {
  const cake = pointBuilder();
  const pearls = [0xffdfbd, 0xffd4d9, 0xffabc6];
  const detail = compact ? .47 : 1;
  for (let index = 0; index < TIERS.length; index++) {
    const { r, b, h, side, top } = TIERS[index];
    const upper = b + h;
    const count = [8400, 6500, 5000][index] * detail;
    for (let i = 0; i < count; i++) {
      const a = rand(0, TAU), t = Math.random();
      const radius = r + rand(-.008, .019);
      const layer = Math.sin(t * 34 + .27 * Math.sin(a * 12));
      const stripe = t < .095 || Math.abs(t - .48) < .025 || t > .88;
      const ink = stripe ? pick(top) : pick(side);
      cake.add(radius * Math.cos(a), b + t * h, radius * Math.sin(a), ink,
        rand(.012, .031), rand(.27, .64) * (stripe ? 1.28 : .83 + .17 * layer));
    }
    for (let i = 0; i < [3100, 2300, 1700][index] * detail; i++) {
      const a = rand(0, TAU);
      const inner = TIERS[index + 1] ? TIERS[index + 1].r - .045 : 0;
      const radius = Math.sqrt(rand(inner * inner, r * r));
      cake.add(radius * Math.cos(a), upper + rand(-.003, .018), radius * Math.sin(a),
        pick(top), rand(.014, .031), rand(.46, .92));
    }
    // Scalloped icing hugs the edge; the glowing lip is a narrower second band.
    const scallops = [17, 13, 9][index];
    for (let i = 0; i < [2060, 1560, 1160][index] * detail; i++) {
      const a = rand(0, TAU);
      const scoop = Math.pow(.5 + .5 * Math.cos(a * scallops), 2.3);
      const radius = r + rand(.012, .038);
      const y = upper - (.028 + .155 * scoop) * Math.random();
      cake.add(radius * Math.cos(a), y, radius * Math.sin(a),
        pick([0xffb4cb, 0xffdcbb, 0xffefdc]), rand(.017, .040), rand(.62, 1.35));
    }
    for (let i = 0; i < 390 * detail; i++) {
      const a = TAU * i / Math.ceil(390 * detail);
      cake.add((r + .012) * Math.cos(a), upper + rand(.006, .025), (r + .012) * Math.sin(a),
        0xffdfc0, rand(.017, .035), rand(.65, 1.4));
    }
    for (let j = 0; j < scallops * 2; j++) {
      const a = TAU * j / (scallops * 2);
      const x = (r + .028) * Math.cos(a), z = (r + .028) * Math.sin(a);
      cake.add(x, b + .075, z, 0xffe5bd, .058, 2.2);
      for (let i = 0; i < (compact ? 7 : 12); i++) {
        const [dx, dy, dz] = sphere(rand(0, .032));
        cake.add(x + dx, b + .075 + dy, z + dz, pick(pearls), .028, rand(.6, 1.34));
      }
    }
  }
  return cake.build(shared, { assemble: true });
}

function ribbonGeometry(shared) {
  const ribbon = pointBuilder();
  const palette = [0xffb166, 0xffd28c, 0xffe2c0, 0xffa0b9];
  const count = compact ? 780 : 1650;
  // Two filaments share the helix, with separate wavefronts and a broken gold edge.
  for (let i = 0; i < count; i++) {
    const t = i / count, a = t * TAU * 2.15 + 2.2;
    const secondary = i % 3 === 0;
    const y = -1.42 + 2.82 * t + rand(-.035, .035) - (secondary ? .073 : 0);
    const profile = 2.20 - .30 * t - .40 * ease(unit((y + .54) / .18))
      - .42 * ease(unit((y - .16) / .19)) - .36 * ease(unit((y - .86) / .49));
    const radius = profile + rand(-.04, .04) + (secondary ? .075 : 0);
    const taper = Math.sin(Math.PI * t) * .64 + .33;
    ribbon.add(radius * Math.cos(a), y, radius * Math.sin(a),
      pick(palette), rand(.019, .057), rand(.62, 1.84) * taper, 0, [t, 0, 0, 0]);
  }
  return ribbon.build(shared, {
    assemble: true,
    vertex: `
      float wave = pow(0.5 + 0.5 * cos(aExtra.x * 28.0 - uTime * 3.9), 6.0);
      energy *= 0.72 + 1.65 * wave;
      size *= 1.0 + 0.26 * wave;
    `,
  });
}

function plateGeometry(shared) {
  const plate = pointBuilder();
  for (let i = 0; i < (compact ? 940 : 1900); i++) {
    const a = rand(0, TAU);
    const edge = i % 5 !== 0;
    const r = edge ? pick([2.05, 2.13, 2.23]) + rand(-.011, .011) : rand(1.8, 2.18);
    plate.add(r * Math.cos(a), -1.33 + rand(-.021, .023), r * Math.sin(a),
      pick([0xf7ad84, 0xf58eac, 0xffd3aa]), rand(.013, .047), rand(.28, 1.28));
  }
  const halo = pointBuilder();
  for (let i = 0; i < (compact ? 310 : 620); i++) {
    const a = rand(0, TAU), r = pick([2.46, 2.61]) + rand(-.022, .022);
    halo.add(r * Math.cos(a), -1.52 + rand(-.015, .015), r * Math.sin(a),
      pick([0xde739e, 0xde8b9c, 0xecad87]), rand(.017, .047), rand(.14, .59));
  }
  return [plate.build(shared, { assemble: true }), halo.build(shared, { assemble: true })];
}

function candleGeometry(shared) {
  const wax = pointBuilder(), flame = pointBuilder(), smoke = pointBuilder();
  const palette = [0xffc1dc, 0xffe2c8, 0xfbbadb];
  for (let n = 0; n < candleCount; n++) {
    const a = TAU * n / candleCount + .55;
    const r = candleCount === 1 ? 0 : candleCount <= 3 ? .43 : .62;
    const x = r * Math.cos(a), z = r * Math.sin(a);
    const base = .89, h = .42 + .13 * (.5 + .5 * Math.sin(a * 2 + .5));
    const wick = base + h;
    for (let i = 0; i < (compact ? 106 : 160); i++) {
      const angle = rand(0, TAU), t = Math.random(), radius = rand(.038, .054);
      const bright = Math.sin(angle + t * TAU * 2.8) > .3;
      wax.add(x + radius * Math.cos(angle), base + t * h, z + radius * Math.sin(angle),
        bright ? pick(palette) : 0xe780ac, rand(.021, .039), bright ? 1.18 : .62);
    }
    for (let j = 0; j < 7; j++) {
      wax.add(x, wick + .008 * j, z, 0xffac79, .025, .9);
    }
    // Flame geometry is expressed relative to its wick so it can collapse in place.
    flame.add(x, wick + .16, z, 0xffa046, .77, .21, 1, [.16, 0, n, 0]);
    flame.add(x, wick + .14, z, 0xffb160, .38, .6, 1, [.14, 0, n, 0]);
    for (let j = 0; j < (compact ? 65 : 108); j++) {
      const t = Math.random(), angle = rand(0, TAU);
      const radius = Math.pow(Math.sin(Math.PI * t), .78) * rand(0, .086);
      const dy = .054 + t * .29;
      flame.add(x + radius * Math.cos(angle), wick + dy, z + radius * Math.sin(angle),
        t < .31 ? 0xfff3c0 : pick([0xffd17d, 0xffae59, 0xffdf94]),
        rand(.014, .047), rand(.85, 2.0), 0, [dy, 0, n, 0]);
    }
    for (let j = 0; j < 72; j++) {
      const [dx, dy, dz] = sphere(rand(0, .062));
      smoke.add(x + dx, wick + .08 + dy, z + dz, pick([0xc9a6bc, 0xc5a5d1, 0xfac4d2]),
        rand(.048, .145), rand(.075, .3), 1, [rand(0, .75), rand(.75, 1.35), dx, dz]);
    }
  }
  return [
    wax.build(shared, { assemble: true }),
    flame.build(shared, {
      assemble: true,
      vertex: `
        float flicker = sin(uTime * 12.0 + aExtra.z * 3.7) + 0.45 * sin(uTime * 23.0 + aExtra.z);
        p.y -= aExtra.x * (1.0 - uFlame);
        p.y += aExtra.x * flicker * 0.12 * uFlame;
        p.x += sin(uTime * 8.0 + aExtra.z) * aExtra.x * 0.19 * uFlame;
        energy *= 0.87 + 0.13 * flicker;
        size *= mix(0.18, 1.0, uFlame);
        opacity *= uFlame;
      `,
    }),
    smoke.build(shared, {
      vertex: `
        float t = max(0.0, uEvent - aExtra.x);
        opacity *= step(aExtra.x, uEvent) * smoothstep(0.0, 0.12, t) * (1.0 - smoothstep(0.35, 1.55, t));
        p.y += t * aExtra.y * 0.64;
        p.x += sin(t * 4.7 + p.z) * t * 0.22 + aExtra.z * t;
        p.z += cos(t * 3.9 + p.x) * t * 0.19 + aExtra.w * t;
        size *= 1.0 + t * 1.25;
      `,
    }),
  ];
}

function heartPoint(a) {
  const s = Math.sin(a);
  return [s * s * s, (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) / 16 + .18];
}

function skyGeometry(shared) {
  const distant = pointBuilder(), drifting = pointBuilder();
  const palette = [0xffc499, 0xffadd0, 0xc5abd9, 0xffdfba];
  // Distant stars span the viewport independently of the cake's off-axis
  // projection. The nearer dust still has depth and parallax when you orbit.
  for (let i = 0; i < (compact ? 340 : 570); i++) {
    const bright = i % 13 === 0;
    distant.add(rand(-1, 1), rand(-1, 1), 0, pick(palette),
      bright ? rand(2.2, 3.5) : rand(.85, 1.8), bright ? rand(.28, .62) : rand(.12, .38));
  }
  for (let i = 0; i < (compact ? 96 : 168); i++) {
    const [x, y, z] = sphere(rand(3.2, 8.1));
    drifting.add(x, y, z, pick(palette), rand(.052, .145), rand(.28, .69), 1);
  }
  const littleHearts = pointBuilder();
  for (let j = 0; j < 5; j++) {
    const [cx, , cz] = sphere(3.5 + j * .45);
    for (let i = 0; i < 53; i++) {
      const [x, y] = heartPoint(TAU * i / 53);
      const scale = .119 + j * .018;
      littleHearts.add(cx + x * scale, y * scale, cz, pick([0xffa5ba, 0xffb797]), .034,
        rand(.55, 1.0), 0, [j * .176, 0, 0, 0]);
    }
  }
  return [
    distant.build(shared, { screenSpace: true }),
    drifting.build(shared, {
      vertex: `
        p.y += sin(uTime * 0.35 + phase) * 0.37;
        p.x += cos(uTime * 0.27 + phase) * 0.33;
      `,
    }),
    littleHearts.build(shared, {
      vertex: `
        float rise = fract(uTime / 12.0 + aExtra.x);
        p.y += rise * 5.4 - 2.7;
        p.x += sin(rise * 5.0 + aExtra.x * 23.0) * 0.38;
        opacity *= 0.68 * smoothstep(0.08, 0.27, rise) * (1.0 - smoothstep(0.63, 0.95, rise));
      `,
    }),
  ];
}

function celebrationGeometry(shared) {
  const sparks = pointBuilder();
  const bursts = [
    [-1.29, .78, -.65, .39, 0xffb563],
    [1.28, 1.00, -.32, .67, 0xff73ab],
    [.1, .85, .36, .91, 0xfce09b],
    [-1.50, -.08, .46, 1.16, 0xc4a9ff],
    [1.39, -.23, .13, 1.32, 0x8de5fa],
    [.52, 1.30, -.55, 1.56, 0xff9baf],
  ];
  for (const [x, y, z, birth, hex] of bursts) {
    for (let i = 0; i < (compact ? 104 : 172); i++) {
      const [vx, vy, vz] = sphere(rand(.65, 2.1));
      const white = i % 5 === 0;
      sparks.add(x, y, z, white ? 0xffecd9 : hex,
        rand(.024, .064), rand(1.05, 2.45), 0, [vx, vy, vz, birth]);
    }
  }
  const heart = pointBuilder();
  const count = compact ? 940 : 1720;
  for (let i = 0; i < count; i++) {
    const [x, y] = heartPoint(rand(0, TAU));
    const rim = i % 4 !== 0;
    const r = rim ? rand(.94, 1.035) : Math.sqrt(Math.random());
    heart.add(x * r * 1.21, y * r * 1.21, rand(-.074, .074),
      pick([0xff89bc, 0xffb2cc, 0xffcfb1, 0xff8ba9]), rand(.022, .057),
      rand(.56, 1.62) * (rim ? 1 : .8));
  }
  const fireworks = sparks.build(shared, {
    depth: false,
    vertex: `
      float life = max(0.0, uEvent - aExtra.w);
      float travel = (1.0 - exp(-1.07 * life)) / 1.07;
      p += aExtra.xyz * travel;
      p.y -= 0.53 * life * life;
      opacity *= step(aExtra.w, uEvent) * (1.0 - smoothstep(0.30, 1.42, life));
      energy *= 1.0 + 0.27 * sin(34.0 * life + phase);
      size *= 1.0 - 0.54 * smoothstep(0.2, 1.4, life);
    `,
  });
  const bigHeart = heart.build(shared, {
    depth: false,
    vertex: `
      float t = smoothstep(1.55, 2.38, uEvent);
      float halo = 1.0 + (1.0 - t) * (2.35 + 0.4 * sin(phase));
      p.xy *= halo * (1.0 + 0.018 * sin(uTime * 4.0));
      p.z += sin(phase) * (1.0 - t) * 2.3;
      opacity *= smoothstep(1.56, 2.03, uEvent) * (1.0 - smoothstep(2.83, 3.48, uEvent));
    `,
  });
  return [fireworks, bigHeart];
}

// Music-box synthesis. Each bell has a soft fundamental and two faster-decaying
// overtones; no files, network requests or audio playback before a gesture.
function musicBox() {
  const phrase = [
    [67, 0], [67, .5], [69, 1], [67, 2], [72, 3], [71, 4],
    [67, 6], [67, 6.5], [69, 7], [67, 8], [74, 9], [72, 10],
    [67, 12], [67, 12.5], [79, 13], [76, 14], [72, 15], [71, 16], [69, 17],
    [77, 18.5], [77, 19], [76, 19.5], [72, 20.5], [74, 21.5], [72, 22.5],
  ];
  const beat = .46;
  let context, master, index = 0, offset = 0, enabled = true;

  function ensure() {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return null;
    try {
      if (!context) {
        context = new Audio();
        master = context.createGain();
        master.gain.value = enabled ? .72 : 0;
        master.connect(context.destination);
        offset = context.currentTime + .12;
      }
      if (context.state !== 'running') context.resume().catch(() => {});
      return context;
    } catch {
      return null;
    }
  }

  function bell(note, at, volume = 1) {
    const hz = 440 * Math.pow(2, (note - 69) / 12);
    for (const [ratio, peak, decay] of [[1, .095, .85], [2, .027, .40], [3.01, .012, .23]]) {
      const osc = context.createOscillator();
      const env = context.createGain();
      osc.frequency.value = hz * ratio;
      env.gain.setValueAtTime(.0001, at);
      env.gain.exponentialRampToValueAtTime(peak * volume, at + .014);
      env.gain.exponentialRampToValueAtTime(.0001, at + decay);
      osc.connect(env);
      env.connect(master);
      osc.start(at);
      osc.stop(at + decay + .01);
      osc.onended = () => { osc.disconnect(); env.disconnect(); };
    }
  }

  return {
    ensure,
    get enabled() { return enabled; },
    toggle() {
      enabled = !enabled;
      if (enabled) ensure();
      if (context) master.gain.setTargetAtTime(enabled ? .72 : 0, context.currentTime, .025);
    },
    update() {
      if (!context || context.state !== 'running') return;
      const now = context.currentTime;
      // Skip stale beats after an interruption rather than stacking them.
      if (offset + phrase[index][1] * beat < now - .5) offset = now + .1 - phrase[index][1] * beat;
      while (offset + phrase[index][1] * beat < now + .12) {
        const [note, start] = phrase[index];
        if (enabled) bell(note, Math.max(now, offset + start * beat));
        if (++index === phrase.length) {
          offset += 28 * beat;
          index = 0;
        }
      }
    },
    celebrate() {
      if (!context || context.state !== 'running' || !enabled) return;
      [72, 79, 84].forEach((note, i) => bell(note, context.currentTime + .1 + i * .085, .72));
    },
    suspend() { if (context?.state === 'running') context.suspend().catch(() => {}); },
    resume() { if (context && enabled) context.resume().catch(() => {}); },
    close() { if (context) context.close().catch(() => {}); },
  };
}

function init() {
  const canvas = document.createElement('canvas');
  const attributes = { alpha: false, antialias: false, powerPreference: 'high-performance' };
  const context = canvas.getContext('webgl2', attributes) || canvas.getContext('webgl', attributes);
  if (!context) {
    window.birthdayBoot.fail('这个浏览器暂时点不亮 3D 星光。试试在 Safari 或 Chrome 中打开。');
    return;
  }

  const renderer = new THREE.WebGLRenderer({ canvas, context, ...attributes });
  const ink = new THREE.Color(getComputedStyle(document.body).getPropertyValue('--ink').trim());
  renderer.setClearColor(ink, 1);
  const scene = new THREE.Scene();
  // A Color background clears in the active framebuffer's color space:
  // linear for the bloom target, sRGB when rendering straight to the canvas.
  scene.background = ink;
  const camera = new THREE.PerspectiveCamera(35, 1, .1, 58);
  camera.position.set(.1, 2.60, 8.6);

  const controls = new OrbitControls(camera, canvas);
  controls.target.set(0, .11, 0);
  controls.enablePan = false;
  controls.enableDamping = true;
  controls.dampingFactor = .075;
  controls.autoRotateSpeed = .5;
  controls.minPolarAngle = .72;
  controls.maxPolarAngle = 1.52;
  controls.touches.TWO = THREE.TOUCH.DOLLY_ROTATE;
  controls.enabled = false;

  // Without a float target, render directly so an 8-bit linear intermediate
  // cannot round the dark clear color before it is converted to sRGB.
  const canBloom = renderer.extensions.has(renderer.capabilities.isWebGL2
    ? 'EXT_color_buffer_float' : 'EXT_color_buffer_half_float');
  const composer = canBloom ? new EffectComposer(renderer) : null;
  const bloom = canBloom ? new UnrealBloomPass(new THREE.Vector2(1, 1), compact ? .47 : .62, .38, .53) : null;
  const output = canBloom ? new OutputPass() : null;
  if (composer) {
    const renderPass = new RenderPass(scene, camera);
    renderPass.clear = false; // scene.background clears after the target is bound.
    composer.addPass(renderPass);
    composer.addPass(bloom);
    composer.addPass(output);
  }

  function render(dt) {
    if (composer) composer.render(dt);
    else renderer.render(scene, camera);
    // Do not cover the loading glow until the first frame is ready.
    if (!canvas.parentNode) stage.prepend(canvas);
  }

  const shared = {
    uTime: { value: 0 }, uScale: { value: 1 }, uPixelRatio: { value: 1 }, uProgress: { value: 1 },
    uExplode: { value: 0 }, uFlame: { value: 1 },
  };

  const cake = cakeGeometry(shared);
  const ribbon = ribbonGeometry(shared);
  const [plate, halo] = plateGeometry(shared);
  const [wax, flames, smoke] = candleGeometry(shared);
  const sky = skyGeometry(shared);
  const [fireworks, heart] = celebrationGeometry(shared);
  heart.position.set(0, .15, 0);
  heart.renderOrder = 4;
  scene.add(...sky, halo, plate, cake, ribbon, wax, flames, smoke, fireworks, heart);

  // A depth-only insert stops rear surface points leaking through the cake.
  // The silhouette, icing and lighting remain made entirely of particles.
  const depthInk = new THREE.MeshBasicMaterial({ colorWrite: false });
  const depthCores = TIERS.map(({ r, b, h }) => {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r - .023, r - .023, h - .035, 64), depthInk);
    mesh.position.y = b + h * .5;
    scene.add(mesh);
    return mesh;
  });
  const candleHit = new THREE.Mesh(new THREE.CylinderGeometry(.73, .73, .77, 16), depthInk);
  candleHit.position.y = 1.27;
  candleHit.updateMatrixWorld();
  const hits = [...depthCores, candleHit];
  const cakeSystems = [cake, ribbon, wax, flames, plate, halo];

  const music = musicBox();
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const direction = new THREE.Vector3();
  const resetHeading = new THREE.Vector3(.1, 2.49, 8.6).normalize();
  const touch = { id: null, x: 0, y: 0 };
  const defaultHint = $('wish-hint').textContent;
  const motionReduced = () => motion.matches;
  let phase = 'opening', time = 0, phaseAt = 0, last = 0, frameId = 0;
  let fit = 0, disposed = false, lost = false, suspended = false;
  let renderWidth = 0, renderHeight = 0, renderRatio = 0;
  let microphone = null, micRequest = 0, requesting = false;
  let typedLines = [], typedIndex = -1, typedCount = 0;

  function resize() {
    if (lost || disposed) return;
    const box = stage.getBoundingClientRect();
    const slot = sceneSlot.getBoundingClientRect();
    const width = Math.max(1, box.width), height = Math.max(1, box.height);
    const slotWidth = Math.max(1, slot.width), slotHeight = Math.max(1, slot.height);
    const x = slot.left - box.left + slot.width * .5;
    const y = slot.top - box.top + slot.height * .5;
    stage.style.setProperty('--cake-x', x + 'px');
    stage.style.setProperty('--cake-y', y + 'px');

    const ratio = Math.min(devicePixelRatio || 1, compact ? 1.5 : 2, Math.sqrt(1700000 / (width * height)));
    if (width !== renderWidth || height !== renderHeight || ratio !== renderRatio) {
      renderer.setPixelRatio(ratio);
      renderer.setSize(width, height, false);
      composer?.setPixelRatio(ratio);
      composer?.setSize(width, height);
      renderWidth = width;
      renderHeight = height;
      renderRatio = ratio;
    }

    // Widen the original slot frustum to the full canvas without changing
    // the cake's pixel scale. Sample a full-size view shifted so the old
    // optical center lands at (x, y), measured from the stage's top left.
    camera.zoom = slotHeight / height;
    camera.setViewOffset(width, height, width * .5 - x, height * .5 - y, width, height);
    const tangent = Math.tan(THREE.MathUtils.degToRad(camera.fov) * .5);
    const nextFit = Math.max(2.16, (compact ? 2.48 : 2.52) / (slotWidth / slotHeight)) / tangent;
    direction.copy(camera.position).sub(controls.target);
    const zoom = fit ? direction.length() / fit : 1;
    fit = nextFit;
    controls.minDistance = fit * .72;
    controls.maxDistance = fit * 1.58;
    camera.position.copy(direction.setLength(fit * zoom)).add(controls.target);
    controls.update(0);
    shared.uScale.value = canvas.height * camera.projectionMatrix.elements[5] * .5;
    shared.uPixelRatio.value = ratio;
  }

  function setPhase(next) {
    phase = next;
    phaseAt = time;
    document.body.dataset.phase = next;
    const step = next === 'opening' || next === 'assembling' ? 1 : next === 'wish' ? 2 : 3;
    $('chapter').textContent = '0' + step;
    $('chapters').dataset.step = step;
    $('chapters').setAttribute('aria-label', '第 ' + step + ' 步，共 3 步');
    $('opening').hidden = next !== 'opening';
    $('wishing').hidden = next !== 'wish';
    $('activity').hidden = next !== 'assembling' && next !== 'celebrating';
    $('activity').textContent = next === 'assembling' ? '星光正慢慢聚拢…' : '愿望已送往星空 ✦';
    $('gesture').textContent = next === 'wish' ? '拖动旋转 · 双指缩放' : '一份星光礼物';
    $('sound').disabled = next === 'opening';
    if (next === 'card') $('experience').setAttribute('aria-hidden', 'true');
    else $('experience').removeAttribute('aria-hidden');
    controls.enabled = next === 'wish';
  }

  function stopMic(hint = defaultHint) {
    micRequest++;
    requesting = false;
    if (microphone) {
      microphone.source.disconnect();
      microphone.analyser.disconnect();
      microphone.stream.getTracks().forEach((track) => track.stop());
      microphone = null;
    }
    $('mic').textContent = '🎤 用吹的';
    $('mic').setAttribute('aria-pressed', 'false');
    $('wish-hint').textContent = hint;
  }

  async function startMic() {
    if (phase !== 'wish') return;
    if (microphone || requesting) {
      stopMic();
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      stopMic('这里无法使用麦克风，点击「吹蜡烛」也能许愿。');
      return;
    }
    const context = music.ensure();
    if (!context) {
      stopMic('麦克风暂不可用，试试点击「吹蜡烛」。');
      return;
    }
    const request = ++micRequest;
    requesting = true;
    $('mic').textContent = '取消等待';
    $('mic').setAttribute('aria-pressed', 'true');
    $('wish-hint').textContent = '等待麦克风授权，也可以点击「吹蜡烛」。';
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: false },
      });
      if (request !== micRequest || phase !== 'wish' || document.hidden) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      const source = context.createMediaStreamSource(stream);
      const analyser = context.createAnalyser();
      analyser.fftSize = 1024;
      source.connect(analyser);
      microphone = { stream, source, analyser, data: new Float32Array(analyser.fftSize), hot: 0, since: time };
      requesting = false;
      $('mic').textContent = '停止聆听';
      $('wish-hint').textContent = '靠近麦克风，轻轻吹一口气 🕯️';
    } catch {
      if (stream) stream.getTracks().forEach((track) => track.stop());
      if (request === micRequest) stopMic('未能开启麦克风，点「吹蜡烛」继续许愿。');
    }
  }

  function sampleMic(dt) {
    if (!microphone) return;
    if (time - microphone.since > 16 || !microphone.stream.active) {
      stopMic('麦克风已关闭。可以重试，也可以点「吹蜡烛」。');
      return;
    }
    const { analyser, data } = microphone;
    analyser.getFloatTimeDomainData(data);
    let sum = 0;
    for (let i = 0; i < data.length; i += 4) sum += data[i] * data[i];
    microphone.hot = sum / (data.length / 4) >= .0042 ? microphone.hot + Math.min(.06, dt) : 0;
    if (microphone.hot >= .30) blow();
  }

  function fillCard() {
    typedIndex = -1;
    typedCount = 0;
    $('message').replaceChildren();
    typedLines = CONFIG.message.map((line) => {
      const row = document.createElement('p');
      const spacer = document.createElement('span');
      spacer.className = 'line-space';
      spacer.setAttribute('aria-hidden', 'true');
      spacer.textContent = line;
      const visible = document.createElement('span');
      visible.className = 'typed';
      visible.setAttribute('aria-hidden', 'true');
      const accessible = document.createElement('span');
      accessible.className = 'visually-hidden';
      accessible.textContent = line;
      row.append(spacer, visible, accessible);
      $('message').appendChild(row);
      return { visible, letters: Array.from(line), duration: Array.from(line).length * .062 + .24 };
    });
    $('signature').hidden = true;
  }

  function typeCard(elapsed) {
    let remaining = elapsed - .47;
    for (let i = 0; i < typedLines.length; i++) {
      const line = typedLines[i];
      if (remaining < 0 && !motionReduced()) return;
      if (remaining < line.duration && !motionReduced()) {
        const length = clamp(Math.floor(remaining / .062) + 1, 0, line.letters.length);
        if (typedIndex !== i || typedCount !== length) {
          line.visible.textContent = line.letters.slice(0, length).join('');
          typedLines[typedIndex]?.visible.classList.remove('typing');
          line.visible.classList.add('typing');
          typedIndex = i;
          typedCount = length;
        }
        return;
      }
      if (!line.done) {
        line.visible.textContent = line.letters.join('');
        line.visible.classList.remove('typing');
        line.done = true;
      }
      remaining -= line.duration;
    }
    $('signature').hidden = !sender;
  }

  function showCard() {
    fillCard();
    setPhase('card');
    $('card').hidden = false;
    $('greeting').tabIndex = -1;
    $('greeting').focus({ preventScroll: true });
  }

  function wish(replaying = false) {
    stopMic();
    shared.uProgress.value = 1;
    shared.uExplode.value = 0;
    if (motionReduced()) shared.uFlame.value = 1;
    for (const system of cakeSystems) system.material.uniforms.uOpacity.value = 1;
    for (const mesh of depthCores) mesh.visible = true;
    smoke.visible = fireworks.visible = heart.visible = false;
    $('card').hidden = true;
    if (replaying && !motionReduced()) shared.uFlame.value = 0;
    setPhase('wish');
    $('blow').focus({ preventScroll: true });
  }

  function blow() {
    if (phase !== 'wish') return;
    stopMic();
    music.celebrate();
    smoke.visible = true;
    if (!motionReduced()) {
      fireworks.visible = heart.visible = true;
    }
    setPhase('celebrating');
  }

  function start() {
    if (phase !== 'opening' || lost) return;
    if (music.enabled) {
      if (!music.ensure()) $('sound').hidden = true;
    }
    setPhase('assembling');
    if (motionReduced()) wish();
  }

  canvas.addEventListener('pointerdown', (event) => {
    if (phase !== 'wish' || !event.isPrimary || event.button !== 0) {
      touch.id = null;
      return;
    }
    touch.id = event.pointerId;
    touch.x = event.clientX;
    touch.y = event.clientY;
  });
  canvas.addEventListener('pointermove', (event) => {
    if (touch.id === event.pointerId && Math.hypot(event.clientX - touch.x, event.clientY - touch.y) > 8) touch.id = null;
  });
  canvas.addEventListener('pointercancel', () => { touch.id = null; });
  canvas.addEventListener('pointerup', (event) => {
    if (phase !== 'wish' || touch.id !== event.pointerId) return;
    touch.id = null;
    const box = canvas.getBoundingClientRect();
    ndc.set((event.clientX - box.left) / box.width * 2 - 1, 1 - (event.clientY - box.top) / box.height * 2);
    ray.setFromCamera(ndc, camera);
    if (ray.intersectObjects(hits, false).length) blow();
  });

  function tick(stamp) {
    frameId = 0;
    if (document.hidden || suspended || lost || disposed) return;
    const dt = last ? Math.min(.15, (stamp - last) / 1000) : 0;
    last = stamp;
    time += dt;
    const elapsed = time - phaseAt;
    const reduced = motionReduced();
    shared.uTime.value = reduced ? 0 : time;
    controls.autoRotate = !reduced && phase !== 'celebrating' && phase !== 'card';
    controls.update(dt);
    if (!reduced) {
      plate.rotation.y = time * .13;
      halo.rotation.y = -time * .075;
    }

    if (phase === 'assembling') {
      // The invitation previews the silhouette. On opening it scatters once,
      // then each vertex travels back from its random sphere coordinate.
      const progress = elapsed < .37 ? 1 - ease(elapsed / .37) : unit((elapsed - .37) / 3.5);
      shared.uProgress.value = progress;
      for (const mesh of depthCores) mesh.visible = progress >= .993;
      flames.material.uniforms.uOpacity.value = .25 + .75 * ease(unit((progress - .55) / .45));
      if (elapsed >= 3.87) wish();
    } else if (phase === 'wish') {
      shared.uFlame.value = reduced ? 1 : ease(unit(elapsed / .48));
      sampleMic(dt);
    } else if (phase === 'celebrating') {
      shared.uFlame.value = 1 - ease(unit(elapsed / .24));
      smoke.material.uniforms.uEvent.value = elapsed;
      fireworks.material.uniforms.uEvent.value = elapsed;
      heart.material.uniforms.uEvent.value = elapsed;
      heart.quaternion.copy(camera.quaternion);
      const explosion = unit((elapsed - .37) / 1.40);
      shared.uExplode.value = reduced ? 0 : Math.pow(Math.sin(explosion * Math.PI), 1.6) * .94;
      const fade = reduced ? 1 : 1 - ease(unit((elapsed - 1.63) / .59)) * (1 - ease(unit((elapsed - 2.8) / .86)));
      for (const system of cakeSystems) system.material.uniforms.uOpacity.value = fade;
      for (const mesh of depthCores) mesh.visible = shared.uExplode.value < .009 && fade > .96;
      if (elapsed >= (reduced ? .7 : 3.67)) {
        smoke.visible = fireworks.visible = heart.visible = false;
        for (const mesh of depthCores) mesh.visible = true;
        showCard();
      }
    } else if (phase === 'card') {
      typeCard(elapsed);
    }

    if (phase !== 'opening') music.update();
    render(dt);
    frameId = requestAnimationFrame(tick);
  }

  function pause() {
    if (frameId) cancelAnimationFrame(frameId);
    frameId = 0;
    last = 0;
    stopMic();
    music.suspend();
  }

  function resume() {
    if (!document.hidden && !suspended && !lost && !disposed) {
      if (!frameId) frameId = requestAnimationFrame(tick);
      if (phase !== 'opening') music.resume();
    }
  }

  $('start').addEventListener('click', start);
  $('blow').addEventListener('click', blow);
  $('mic').addEventListener('click', startMic);
  $('replay').addEventListener('click', () => {
    // Bring the relit cake back to the original framing for the next wish.
    camera.position.copy(direction.copy(resetHeading).multiplyScalar(fit).add(controls.target));
    controls.update(0);
    wish(true);
  });
  $('sound').addEventListener('click', () => {
    music.toggle();
    $('sound').setAttribute('aria-pressed', String(music.enabled));
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); else resume(); });
  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    lost = true;
    canvas.remove();
    pause();
    $('card').hidden = true;
    setPhase('opening');
    window.birthdayBoot.fail('星光暂时熄灭了，重新加载就能继续。');
  });

  const observer = new ResizeObserver(resize);
  observer.observe(stage);
  observer.observe(sceneSlot);
  window.addEventListener('resize', resize);
  window.addEventListener('pagehide', (event) => {
    suspended = true;
    pause();
    if (!event.persisted) {
      disposed = true;
      observer.disconnect();
      window.removeEventListener('resize', resize);
      music.close();
      controls.dispose();
      scene.traverse((object) => {
        object.geometry?.dispose();
        if (object.material !== depthInk) object.material?.dispose();
      });
      depthInk.dispose();
      candleHit.geometry.dispose();
      bloom?.dispose();
      output?.dispose();
      composer?.dispose();
      renderer.dispose();
    }
  });
  window.addEventListener('pageshow', () => { suspended = false; resume(); });

  smoke.visible = fireworks.visible = heart.visible = false;
  resize();
  if (!document.hidden) render(0);
  window.birthdayBoot.ready();
  resume();
}

try {
  init();
} catch {
  window.birthdayBoot.fail('星光暂时没能点亮。请重新加载，或换个浏览器试试。');
}
