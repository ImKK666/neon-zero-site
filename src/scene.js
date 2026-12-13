/**
 * NEON ZERO — Hero 3D scene
 * Möbius ring (GLB) + procedural studio environment + bloom
 */

import * as THREE from 'three'
import { createPartGeometry, samplePartPoints, normalizeParameters, DEFAULT_PARAMETERS } from './modeling-geometry.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { createTextMask } from './text-mask.js'

/* ── shared GLSL: brand spectrum ramp + text-avoidance mask ── */
const SPECTRUM_GLSL = /* glsl */ `
  vec3 spectrum(float t) {
    // violet -> electric blue -> cyan -> pearl -> pink -> orange
    vec3 c0 = vec3(0.48, 0.38, 1.00);
    vec3 c1 = vec3(0.30, 0.55, 1.00);
    vec3 c2 = vec3(0.55, 0.92, 1.00);
    vec3 c3 = vec3(1.00, 0.92, 0.96);
    vec3 c4 = vec3(1.00, 0.48, 0.70);
    vec3 c5 = vec3(1.00, 0.56, 0.30);
    t = fract(t) * 5.0;
    if (t < 1.0) return mix(c0, c1, t);
    if (t < 2.0) return mix(c1, c2, t - 1.0);
    if (t < 3.0) return mix(c2, c3, t - 2.0);
    if (t < 4.0) return mix(c3, c4, t - 3.0);
    return mix(c4, c5, t - 4.0);
  }
`

/* Uniform objects shared by every material that must yield to page text.
   uMaskMap = (1/bufferW, 1/bufferH, scrollY, viewportH); uMaskDoc = document height. */
const sharedUniforms = {
  uMask: { value: null },
  uMaskMap: { value: new THREE.Vector4(0.5, 0.5, 0, 1) },
  uMaskDoc: { value: 1 },
  uProtect: { value: 0 },
  uPointer: { value: new THREE.Vector3(0.5, 0.5, 0) }, // xy = pointer uv (y up), z = energy
  uPulse: { value: new THREE.Vector3(0.5, 0.5, -1) },  // xy = origin uv, z = age in seconds (< 0 idle)
  uAspect: { value: new THREE.Vector2(1, 1) },
}

const MASK_GLSL = /* glsl */ `
  uniform sampler2D uMask;
  uniform vec4 uMaskMap;
  uniform float uMaskDoc;
  uniform float uProtect;
  float nzProtect() {
    vec2 suv = gl_FragCoord.xy * uMaskMap.xy;
    float docY = uMaskMap.z + (1.0 - suv.y) * uMaskMap.w;
    return 1.0 - 0.96 * uProtect * texture2D(uMask, vec2(suv.x, 1.0 - docY / uMaskDoc)).r;
  }
`

/* ── spectral rim: view-dependent edge light that echoes the brand board ── */
function makeRimMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
    uniforms: {
      uTime: { value: 0 },
      uStrength: { value: TUNE.rim },
      uFullSurface: { value: 0 },
      uHueShift: { value: 0 }, // rotates the spectrum per section
      uFlow: { value: 1 },     // light running along the loop
      uIgnite: { value: 1 },   // intro ignition swept along the loop, 0..1 (1 = fully lit)
      uLoop: { value: new THREE.Matrix3() }, // object space -> (loop plane xy, axis z)
      ...sharedUniforms,
    },
    vertexShader: /* glsl */ `
      varying vec3 vN;
      varying vec3 vV;
      varying vec3 vW;
      varying vec3 vO;
      void main() {
        vO = position;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vW = wp.xyz;
        vN = normalize(mat3(modelMatrix) * normal);
        vV = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uStrength;
      uniform float uFullSurface; // 0 = hero rim only, 1 = backdrop spectral wash
      uniform float uHueShift;
      uniform float uFlow;
      uniform float uIgnite;
      uniform mat3 uLoop;
      uniform vec3 uPointer;
      uniform vec3 uPulse;
      uniform vec2 uAspect;
      varying vec3 vN;
      varying vec3 vV;
      varying vec3 vW;
      varying vec3 vO;
      ${SPECTRUM_GLSL}
      ${MASK_GLSL}
      void main() {
        vec3 n = normalize(vN);
        if (!gl_FrontFacing) n = -n;
        float ndv = clamp(dot(n, normalize(vV)), 0.0, 1.0);
        float fres = pow(1.0 - ndv, 3.2);
        // hue drifts with viewing angle + position on the band => optical dispersion
        float hue = 0.55 * ndv + 0.018 * (vW.x - vW.y) + uTime * 0.03 + uHueShift;
        vec3 col = spectrum(hue);
        float edge = smoothstep(0.08, 0.95, fres);
        // backdrop: wash the whole band in spectrum, not just the grazing rim.
        // The band is too far from the lights for PBR iridescence to carry colour.
        float wash = mix(edge, 0.62 + 0.38 * edge, uFullSurface);

        // light running the loop: three comets, each with a tail that fades behind its head
        vec3 q = uLoop * vO;
        float a = atan(q.y, q.x) / 6.2831853 + 0.5;
        vec3 flow = vec3(0.0);
        for (int i = 0; i < 3; i++) {
          float fi = float(i);
          float head = fract(uTime * (0.085 + 0.027 * fi) + fi * 0.37);
          float d = fract(a - head);
          float tail = exp(-(1.0 - d) * (4.5 + 2.0 * fi)) * smoothstep(0.0, 0.02, 1.0 - d);
          flow += spectrum(a * 1.5 + fi * 0.31 + uHueShift) * tail;
        }
        // intro ignition: the spectrum lights up along the loop, one stretch at a time,
        // behind a bright front that travels once around the band
        float lit = uIgnite >= 1.0 ? 1.0 : smoothstep(0.0, 0.22, uIgnite * 1.22 - a);
        float front = uIgnite >= 1.0 ? 0.0
          : exp(-pow((a - uIgnite * 1.1) * 7.0, 2.0)) * smoothstep(0.0, 0.08, uIgnite) * smoothstep(1.0, 0.85, uIgnite);
        col = (col * wash * uStrength + flow * uFlow * (0.22 + 0.78 * edge) * 0.85) * lit
          + spectrum(a * 2.0 + uHueShift) * front * (0.6 + 0.4 * edge) * 1.2;

        // the band answers the pointer, and a click sends one wave across it
        vec2 suv = gl_FragCoord.xy * uMaskMap.xy;
        vec2 dp = (suv - uPointer.xy) * uAspect;
        col += spectrum(hue + 0.3) * exp(-dot(dp, dp) * 34.0) * uPointer.z;
        if (uPulse.z >= 0.0) {
          vec2 dq = (suv - uPulse.xy) * uAspect;
          float wave = exp(-pow((length(dq) - uPulse.z * 1.05) * 20.0, 2.0)) * exp(-uPulse.z * 3.2);
          col += spectrum(hue + 0.15) * wave * 0.9;
        }

        gl_FragColor = vec4(col * nzProtect(), 1.0);
      }
    `,
  })
}

/* ── the point of light the ring flies in from ── */
function makeGlowTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const g = canvas.getContext('2d')
  const glow = g.createRadialGradient(64, 64, 0, 64, 64, 64)
  glow.addColorStop(0, 'rgba(255, 255, 255, 1)')
  glow.addColorStop(0.1, 'rgba(236, 241, 255, 0.92)')
  glow.addColorStop(0.32, 'rgba(170, 190, 255, 0.26)')
  glow.addColorStop(1, 'rgba(120, 140, 255, 0)')
  g.fillStyle = glow
  g.fillRect(0, 0, 128, 128)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

/* ── dust motes ── */
function makeDust(scene) {
  const COUNT = 520
  const pos = new Float32Array(COUNT * 3)
  const seed = new Float32Array(COUNT)
  for (let i = 0; i < COUNT; i++) {
    const r = 26 + Math.random() * 70
    const th = Math.random() * Math.PI * 2
    const ph = Math.acos(2 * Math.random() - 1)
    pos[i * 3] = r * Math.sin(ph) * Math.cos(th)
    pos[i * 3 + 1] = r * Math.cos(ph) * 0.75
    pos[i * 3 + 2] = r * Math.sin(ph) * Math.sin(th) - 20
    seed[i] = Math.random()
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1))

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0.55 },
      uPixelRatio: { value: 1 },
    },
    vertexShader: /* glsl */ `
      attribute float aSeed;
      uniform float uTime;
      uniform float uPixelRatio;
      varying float vAlpha;
      void main() {
        vec3 p = position;
        p.y += sin(uTime * 0.24 + aSeed * 6.2831) * 2.2;
        p.x += cos(uTime * 0.18 + aSeed * 12.0) * 1.6;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = (1.0 + aSeed * 2.4) * uPixelRatio * (46.0 / -mv.z);
        vAlpha = 0.18 + aSeed * 0.55;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      varying float vAlpha;
      void main() {
        vec2 d = gl_PointCoord - 0.5;
        float m = smoothstep(0.5, 0.0, length(d));
        vec3 col = mix(vec3(0.62,0.68,1.0), vec3(1.0,0.72,0.60), vAlpha);
        gl_FragColor = vec4(col, m * vAlpha * uOpacity);
      }
    `,
  })

  const points = new THREE.Points(geo, mat)
  points.frustumCulled = false
  scene.add(points)
  return points
}

/* ── background layer ①: zero-point grid floor ──
   Perspective grid receding to the horizon, lines drift slowly toward the viewer.
   Additive + distance fade keeps it a faint spatial anchor, never a pattern. */
function makeGridFloor() {
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uFade: { value: 1 } },
    vertexShader: /* glsl */ `
      varying vec3 vW;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vW = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uFade;
      varying vec3 vW;
      float gridLine(vec2 p, float s) {
        vec2 q = abs(fract(p / s - 0.5) - 0.5) * s;
        vec2 w = max(fwidth(p) * 1.4, vec2(1e-4));
        vec2 a = q / w;
        return 1.0 - min(min(a.x, a.y), 1.0);
      }
      void main() {
        vec2 p = vec2(vW.x, vW.z + uTime * 2.4);
        float g = gridLine(p, 9.0) * 0.42 + gridLine(p, 45.0) * 0.85;
        float dist = length(vW.xz - vec2(0.0, -30.0));
        float fade = smoothstep(300.0, 50.0, dist);
        float horizon = smoothstep(140.0, 280.0, dist);
        vec3 col = mix(vec3(0.42, 0.50, 0.72), vec3(0.62, 0.48, 0.86), horizon);
        float a = g * fade * 0.095 * uFade;
        gl_FragColor = vec4(col * a, a);
      }
    `,
  })
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(760, 760), mat)
  mesh.rotation.x = -Math.PI / 2
  mesh.position.set(0, -19.5, -80)
  mesh.frustumCulled = false
  return mesh
}

/* ── background layer ①: horizon arc ──
   The brand-board limb: a thin coral→violet arc with a wide soft glow,
   sitting where the grid floor meets the far distance. */
function makeHorizonArc() {
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uIntensity: { value: 1 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uIntensity;
      varying vec2 vUv;
      void main() {
        vec2 p = (vUv - vec2(0.5, -1.42)) * vec2(3.27, 1.0);
        float d = length(p);
        float band = exp(-pow((d - 1.92) * 26.0, 2.0));
        float glow = exp(-pow((d - 1.92) * 6.0, 2.0)) * 0.30;
        vec3 warm = vec3(1.0, 0.52, 0.42);
        vec3 cool = vec3(0.52, 0.42, 1.0);
        vec3 col = mix(warm, cool, smoothstep(0.18, 0.82, vUv.x));
        col = mix(col, vec3(1.0, 0.86, 0.9), band * 0.35);
        float a = (band * 0.75 + glow) * 0.55 * uIntensity;
        gl_FragColor = vec4(col * a, a);
      }
    `,
  })
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(980, 300), mat)
  mesh.position.set(0, -13, -330)
  mesh.frustumCulled = false
  return mesh
}

/* ── background layer ③: volumetric spectral streaks ──
   Two FBM-noise light bands drifting like softbox spill. Intensity is kept
   near subliminal and masked toward the frame edges — light, not color fields. */
function makeAurora() {
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 1 },
      uPointer: { value: new THREE.Vector2() },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uIntensity;
      uniform vec2 uPointer;
      varying vec2 vUv;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
                   mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
      }
      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 3; i++) { v += a * noise(p); p *= 2.1; a *= 0.5; }
        return v;
      }
      void main() {
        float t = uTime * 0.03;
        float n = fbm(vec2(vUv.x * 3.2 + t + uPointer.x * 0.08, vUv.y * 2.4 - t * 0.6));
        float y1 = 0.70 + 0.09 * sin(uTime * 0.05) + (n - 0.5) * 0.34;
        float y2 = 0.20 + 0.07 * cos(uTime * 0.04) + (n - 0.5) * 0.28;
        float b1 = exp(-pow((vUv.y - y1) * 6.5, 2.0));
        float b2 = exp(-pow((vUv.y - y2) * 7.5, 2.0));
        float edge = smoothstep(0.18, 0.52, abs(vUv.x - 0.5));
        vec3 col = vec3(0.50, 0.38, 1.0) * b1 + vec3(1.0, 0.50, 0.42) * b2;
        float a = (b1 * 0.55 + b2 * 0.45) * (0.30 + 0.70 * edge) * 0.12 * uIntensity;
        gl_FragColor = vec4(col * a, a);
      }
    `,
  })
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1100, 560), mat)
  mesh.position.set(0, 14, -380)
  mesh.frustumCulled = false
  return mesh
}

/* ── background layer ③b: spectral threads ──
   Hairlines of light drifting across the far field, broken into travelling
   segments so they read as light rather than as a pattern. The phase is
   integrated on the CPU, so scroll speed can drive it without phase jumps. */
function makeRibbons() {
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uPhase: { value: 0 },
      uIntensity: { value: 1 },
      uPointer: { value: new THREE.Vector2() },
      uVelocity: { value: 0 },
      ...sharedUniforms,
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uPhase;
      uniform float uIntensity;
      uniform vec2 uPointer;
      uniform float uVelocity;
      varying vec2 vUv;
      ${SPECTRUM_GLSL}
      ${MASK_GLSL}
      void main() {
        vec3 col = vec3(0.0);
        for (int i = 0; i < 6; i++) {
          float fi = float(i);
          float y = 0.15 + fi * 0.14
            + (0.034 + 0.018 * sin(fi * 2.1)) * sin(vUv.x * (2.2 + fi * 0.7) + uPhase * (0.10 + 0.02 * fi) + fi * 1.7)
            + 0.011 * sin(vUv.x * 9.0 - uPhase * 0.22 + fi)
            + uPointer.y * 0.012 * (1.0 + fi * 0.2);
          float d = abs(vUv.y - y);
          float core = smoothstep(0.0024, 0.0, d);
          float halo = exp(-d * 60.0) * 0.20;
          float seg = smoothstep(0.0, 0.3, sin(vUv.x * (3.0 + fi) - uPhase * (0.25 + 0.05 * fi) + fi * 2.3) * 0.5 + 0.5);
          col += spectrum(vUv.x * 0.9 + fi * 0.14 + uPhase * 0.012) * (core * (0.2 + 0.8 * seg) + halo * seg);
        }
        float edge = smoothstep(0.0, 0.2, vUv.x) * smoothstep(1.0, 0.8, vUv.x);
        gl_FragColor = vec4(col * 0.15 * uIntensity * edge * (1.0 + abs(uVelocity) * 0.9) * nzProtect(), 1.0);
      }
    `,
  })
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(640, 380), mat)
  mesh.position.set(0, 8, -330)
  mesh.frustumCulled = false
  return mesh
}

/* ── background layer ④: foreground bokeh ──
   A handful of large defocused discs between camera and ring. They parallax
   harder than the ring, giving the frame a photographic near-field. */
function makeBokeh(count) {
  const pos = new Float32Array(count * 3)
  const seed = new Float32Array(count)
  const size = new Float32Array(count)
  const col = new Float32Array(count * 3)
  const palette = [[0.55, 0.45, 1], [0.42, 0.78, 1], [1, 0.56, 0.46], [1, 0.9, 0.95]]
  for (let i = 0; i < count; i++) {
    pos[i * 3] = (Math.random() - 0.5) * 130
    pos[i * 3 + 1] = (Math.random() - 0.5) * 70
    pos[i * 3 + 2] = 26 + Math.random() * 42
    seed[i] = Math.random()
    size[i] = 9 + Math.random() * 15
    col.set(palette[i % palette.length], i * 3)
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1))
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1))
  geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3))
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: 1 },
      uPointer: { value: new THREE.Vector2() },
      uFade: { value: 1 },
    },
    vertexShader: /* glsl */ `
      attribute float aSeed;
      attribute float aSize;
      attribute vec3 aColor;
      uniform float uTime;
      uniform float uPixelRatio;
      uniform vec2 uPointer;
      varying vec3 vColor;
      varying float vSeed;
      void main() {
        vec3 p = position;
        p.x += sin(uTime * 0.10 + aSeed * 6.2831) * 4.0 + uPointer.x * (7.0 + aSeed * 8.0);
        p.y += cos(uTime * 0.08 + aSeed * 4.0) * 3.0 - uPointer.y * (5.0 + aSeed * 6.0);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = min(aSize * uPixelRatio * (120.0 / max(-mv.z, 4.0)), 170.0 * uPixelRatio);
        vColor = aColor;
        vSeed = aSeed;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uFade;
      varying vec3 vColor;
      varying float vSeed;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float disc = smoothstep(0.5, 0.10, d);
        float rim = smoothstep(0.5, 0.44, d) * smoothstep(0.30, 0.44, d);
        float a = (disc * 0.045 + rim * 0.10) * (0.5 + vSeed * 0.5) * uFade;
        gl_FragColor = vec4(vColor * a, a);
      }
    `,
  })
  const points = new THREE.Points(geo, mat)
  points.frustumCulled = false
  points.renderOrder = 10
  return points
}

/* ── keyframes over scroll progress ── */
// five evenly spaced keys: p = 0 / .25 / .5 / .75 / 1
const K = {
  camZ:       [92,    85,    75,    66,    60],
  camY:       [1.5,   1.2,   0.8,   0.4,   0],
  camX:       [0,     0,     0,     0,     0],
  ringX:      [18,    14,    8,     3,     0],
  ringY:      [0,     0,     0,     0,     0],
  ringZ:      [0,     0,     0,     0,     0],
  ringRotY:   [-0.42, -0.22, 0.08,  0.38,  0.62],
  ringRotX:   [0.22,  0.32,  0.46,  0.62,  0.78],
  ringScale:  [1,     1.03,  1.06,  1.09,  1.12],
  dust:       [0.60,  0.66,  0.74,  0.82,  0.9],
}

function sample(arr, p) {
  const n = arr.length - 1
  const x = Math.min(Math.max(p, 0), 1) * n
  const i = Math.floor(x)
  const f = x - i
  const a = arr[Math.min(i, n)]
  const b = arr[Math.min(i + 1, n)]
  // smoothstep between keys
  const t = f * f * (3 - 2 * f)
  return a + (b - a) * t
}

const TUNE = (() => {
  const q = new URLSearchParams(location.search)
  const n = (k, d) => (q.has(k) ? parseFloat(q.get(k)) : d)
  return {
    exp: n('exp', 1.35), hemi: n('hemi', 0.95), dir: n('dir', 0.45), env: n('env', 2.4),
    rim: n('rim', 0.30), irid: n('irid', 1.0), rough: n('rough', 0.10), metal: n('metal', 0.62),
    bloom: n('bloom', 0.26), aug: n('aug', 1), pose: q.get('pose'),
    // q=0 pins full quality (deterministic screenshots / A-B against older builds)
    quality: n('q', 1),
    // intro=<seconds> holds the cinematic intro at one moment (deterministic screenshots)
    intro: q.has('intro') ? parseFloat(q.get('intro')) : null,
    // background depth layers (master switch + per-layer intensity, URL-tunable)
    bg: n('bg', 1), grid: n('grid', 1), aurora: n('aurora', 1), bokeh: n('bokeh', 1), ribbons: n('ribbons', 1),
  }
})()

export function createHeroScene(canvas, opts = {}) {
  let disposed = false
  let resolveReady
  const ready = new Promise(resolve => { resolveReady = resolve })
  const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
  let reduced = motionQuery.matches
  const isSmall = window.matchMedia('(max-width: 780px)').matches
  const lowPower = isSmall || (navigator.hardwareConcurrency || 8) <= 4

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: !lowPower,
    alpha: true,
    powerPreference: 'high-performance',
  })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, lowPower ? 1.5 : 2))
  renderer.setClearAlpha(0)
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = TUNE.exp
  renderer.outputColorSpace = THREE.SRGBColorSpace

  const scene = new THREE.Scene()
  // far must clear the aurora plane (z=-380) plus the closest camera stop (z=52)
  const camera = new THREE.PerspectiveCamera(38, 1, 0.5, 700)
  camera.position.set(0, 2, 92)

  // spectrum studio — the reflection map embedded in the brand 3D package
  // + long softbox strips so highlights read as streaks, as on the brand board
  const envCanvas = document.createElement('canvas')
  envCanvas.width = 1024
  envCanvas.height = 512
  const envTex = new THREE.CanvasTexture(envCanvas)
  envTex.mapping = THREE.EquirectangularReflectionMapping
  envTex.colorSpace = THREE.SRGBColorSpace
  const envImg = new Image()
  const drawEnvironment = (image) => {
    if (disposed) return
    const g = envCanvas.getContext('2d')
    g.fillStyle = '#697080'
    g.fillRect(0, 0, 1024, 512)
    if (image) g.drawImage(image, 0, 0, 1024, 512)
    if (TUNE.aug > 0) {
      const strip = (y, h, x0, x1, stops, a = 1) => {
        const lg = g.createLinearGradient(x0, 0, x1, 0)
        stops.forEach(([o, c]) => lg.addColorStop(o, c))
        g.save()
        g.globalAlpha = a * TUNE.aug
        g.globalCompositeOperation = 'lighter'
        g.filter = `blur(${Math.max(2, h * 0.35)}px)`
        g.fillStyle = lg
        g.beginPath()
        g.ellipse((x0 + x1) / 2, y, (x1 - x0) / 2, h / 2, 0, 0, Math.PI * 2)
        g.fill()
        g.restore()
      }
      const T = 'rgba(0,0,0,0)'
      // a long softbox drawn along an arbitrary line — this is what makes the
      // highlight read as ONE continuous streak following the band, instead of
      // a scatter of specular dots coming off the directional lights
      const beam = (x0, y0, x1, y1, thickness, stops, a = 1) => {
        const lg = g.createLinearGradient(x0, y0, x1, y1)
        stops.forEach(([o, c]) => lg.addColorStop(o, c))
        const len = Math.hypot(x1 - x0, y1 - y0)
        const ang = Math.atan2(y1 - y0, x1 - x0)
        g.save()
        g.globalAlpha = a * TUNE.aug
        g.globalCompositeOperation = 'lighter'
        g.filter = `blur(${Math.max(3, thickness * 0.45)}px)`
        g.translate((x0 + x1) / 2, (y0 + y1) / 2)
        g.rotate(ang)
        g.fillStyle = lg
        g.beginPath()
        g.ellipse(0, 0, len / 2, thickness / 2, 0, 0, Math.PI * 2)
        g.fill()
        g.restore()
      }

      // warm coral → pink key strip, sweeping up across the lower hemisphere
      beam(60, 392, 640, 300, 30, [[0, T], [0.18, 'rgba(255,126,84,0.98)'], [0.55, 'rgba(255,96,150,0.95)'], [1, T]])
      // violet → electric blue strip, the counter-light from upper right
      beam(470, 168, 1012, 96, 24, [[0, T], [0.22, 'rgba(120,96,255,0.98)'], [0.68, 'rgba(80,150,255,0.92)'], [1, T]])
      // crisp white edge light: the thin continuous rim the brand board is built on
      beam(110, 246, 930, 182, 9, [[0, T], [0.16, 'rgba(255,255,255,0.98)'], [0.84, 'rgba(236,241,255,0.98)'], [1, T]])
      // narrow cool fill, opposite side, keeps the dark side from going flat
      beam(700, 352, 1010, 300, 12, [[0, T], [0.5, 'rgba(190,214,255,0.55)'], [1, T]], 0.8)
      // pearl kicker, small and hot
      strip(214, 8, 120, 900, [[0, T], [0.2, 'rgba(255,255,255,0.9)'], [0.8, 'rgba(235,240,255,0.9)'], [1, T]])
    }
    envTex.needsUpdate = true
  }
  drawEnvironment()
  envImg.onload = () => drawEnvironment(envImg)
  envImg.onerror = () => { if (!disposed) drawEnvironment() }
  envImg.src = `${import.meta.env.BASE_URL}assets/spectrum-studio.png`

  // lighting rig from the official preview (scaled to scene units)
  scene.add(new THREE.HemisphereLight(0xf3efff, 0xc5cdff, TUNE.hemi))
  const key = new THREE.DirectionalLight(0xffefe7, 2.05 * TUNE.dir)
  key.position.set(-3.8, 4.4, 6.1)
  scene.add(key)
  const back = new THREE.DirectionalLight(0x8cbeff, 1.35 * TUNE.dir)
  back.position.set(4.8, -0.2, -2.4)
  scene.add(back)
  const under = new THREE.DirectionalLight(0xffdcd9, 1.55 * TUNE.dir)
  under.position.set(-2.5, -5, 4)
  scene.add(under)
  // brand accents: violet from upper-right, coral from lower-left
  const violet = new THREE.DirectionalLight(0x7b61ff, 1.2 * TUNE.dir)
  violet.position.set(6, 5, 2)
  scene.add(violet)
  const coral = new THREE.DirectionalLight(0xff7a5c, 0.9 * TUNE.dir)
  coral.position.set(-6, -3, 3)
  scene.add(coral)

  const dust = makeDust(scene)
  dust.material.uniforms.uPixelRatio.value = renderer.getPixelRatio()

  // alive for the first 1.3s of the intro only
  const spark = new THREE.Sprite(new THREE.SpriteMaterial({
    map: makeGlowTexture(),
    color: 0xffffff,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: false,
    transparent: true,
    opacity: 0,
  }))
  spark.renderOrder = 20
  spark.visible = false
  scene.add(spark)

  // depth stack: aurora (far) → horizon arc → grid floor → ring → bokeh (near)
  const bgLayers = { grid: null, arc: null, aurora: null, ribbons: null, bokeh: null }
  if (TUNE.bg > 0) {
    if (TUNE.grid > 0) {
      bgLayers.grid = makeGridFloor()
      bgLayers.arc = makeHorizonArc()
      scene.add(bgLayers.grid, bgLayers.arc)
    }
    // FBM is the only genuinely expensive background layer — keep it off lowPower
    if (TUNE.aurora > 0 && !lowPower) {
      bgLayers.aurora = makeAurora()
      scene.add(bgLayers.aurora)
    }
    if (TUNE.ribbons > 0) {
      bgLayers.ribbons = makeRibbons()
      scene.add(bgLayers.ribbons)
    }
    if (TUNE.bokeh > 0) {
      bgLayers.bokeh = makeBokeh(lowPower ? 8 : 14)
      bgLayers.bokeh.material.uniforms.uPixelRatio.value = renderer.getPixelRatio()
      scene.add(bgLayers.bokeh)
    }
  }

  // post
  let composer = null
  let bloomPass = null
  if (!lowPower) {
    composer = new EffectComposer(renderer)
    composer.setPixelRatio(renderer.getPixelRatio())
    composer.addPass(new RenderPass(scene, camera))
    bloomPass = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      TUNE.bloom, 0.6, 0.95
    )
    composer.addPass(bloomPass)
    composer.addPass(new OutputPass())
  }

  const group = new THREE.Group()
  scene.add(group)

  // One scalar owns the ring -> sampled points -> edges -> solid timeline.
  // Changing its target never restarts a tween, so every direction is interruptible.
  let mode = 'ring'
  let explicitMode = false
  let phase = 0
  let analysisMix = 0
  let parameters = { ...DEFAULT_PARAMETERS }
  let kind = 'flange'
  let intent = ''
  const ringMaterials = new Set()
  const partGroup = new THREE.Group()
  group.add(partGroup)
  // The generated part is drawn as a hologram, not as a grey solid: a fresnel
  // glass body with CAD grid lines, one scanning plane and glowing edges.
  const hologramMaterial = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uOpacity: { value: 0 }, uHue: { value: 0 }, uScanY: { value: 0 }, uGrid: { value: 1.6 } },
    vertexShader: /* glsl */ `
      varying vec3 vN;
      varying vec3 vV;
      varying vec3 vW;
      varying vec3 vO;
      void main() {
        vO = position;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vW = wp.xyz;
        vN = normalize(mat3(modelMatrix) * normal);
        vV = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uOpacity;
      uniform float uHue;
      uniform float uScanY;
      uniform float uGrid;
      varying vec3 vN;
      varying vec3 vV;
      varying vec3 vW;
      varying vec3 vO;
      ${SPECTRUM_GLSL}
      void main() {
        vec3 n = normalize(vN);
        if (!gl_FrontFacing) n = -n;
        float ndv = clamp(dot(n, normalize(vV)), 0.0, 1.0);
        float fres = pow(1.0 - ndv, 2.2);
        vec3 col = spectrum(0.5 * ndv + 0.03 * (vW.x - vW.y) + uHue);
        vec2 g = abs(fract(vO.xy * uGrid) - 0.5) / max(fwidth(vO.xy * uGrid), vec2(1e-4));
        float grid = (1.0 - min(min(g.x, g.y), 1.0)) * (1.0 - fres);
        float scan = exp(-pow((vO.y - uScanY) * 1.1, 2.0));
        float a = 0.022 + 0.5 * fres + 0.11 * grid + 0.2 * scan;
        gl_FragColor = vec4((col * a + vec3(0.86, 0.92, 1.0) * scan * 0.1) * uOpacity, 1.0);
      }
    `,
  })
  const edgeMaterial = new THREE.LineBasicMaterial({ color: 0xcfe0ff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending })
  const featureMaterial = new THREE.LineBasicMaterial({ color: 0xffb68e, transparent: true, opacity: 0, depthTest: false })
  const solidGroup = new THREE.Group()
  const edgeGroup = new THREE.Group()
  const featureGroup = new THREE.Group()
  partGroup.add(solidGroup, edgeGroup, featureGroup)
  const pointCount = lowPower ? 650 : 1200
  let partExtent = 12 // half height of the generated part, for the hologram's scan plane
  let lastMorph = -1 // re-upload point positions only while the morph actually moves
  const ringPoints = new Float32Array(pointCount * 3)
  for (let i = 0; i < pointCount; i++) {
    const a = i / pointCount * Math.PI * 2
    const b = i * 2.399963
    ringPoints[i * 3] = (12 + 2 * Math.cos(b)) * Math.cos(a)
    ringPoints[i * 3 + 1] = (12 + 2 * Math.cos(b)) * Math.sin(a)
    ringPoints[i * 3 + 2] = 2 * Math.sin(b)
  }
  const pointGeometry = new THREE.BufferGeometry()
  pointGeometry.setAttribute('position', new THREE.BufferAttribute(ringPoints.slice(), 3).setUsage(THREE.DynamicDrawUsage))
  const pointMaterial = new THREE.PointsMaterial({ color: 0xb3caff, size: 0.19, transparent: true, opacity: 0, depthWrite: false })
  const morphPoints = new THREE.Points(pointGeometry, pointMaterial)
  morphPoints.frustumCulled = false
  group.add(morphPoints)
  let partPoints
  function clearGeometry(root) {
    root.traverse(o => o.geometry?.dispose())
    root.clear()
  }
  function rebuildPart() {
    clearGeometry(solidGroup)
    clearGeometry(edgeGroup)
    clearGeometry(featureGroup)
    const generated = createPartGeometry(kind, parameters)
    partPoints = samplePartPoints(generated.parts, pointCount)
    lastMorph = -1
    const bounds = new THREE.Box3()
    for (const part of generated.parts) {
      // ExtrudeGeometry is flat-shaded: smooth across the 7.5° steps of a round
      // wall, keep every real corner (30°+) crisp. Indexed geometry comes back
      // as a new object, so take the return value.
      const geometry = toCreasedNormals(part.geometry, Math.PI / 6)
      if (geometry !== part.geometry) part.geometry.dispose()
      geometry.computeBoundingBox()
      bounds.union(geometry.boundingBox)
      const mesh = new THREE.Mesh(geometry, hologramMaterial)
      mesh.name = part.name
      solidGroup.add(mesh)
      edgeGroup.add(new THREE.LineSegments(new THREE.EdgesGeometry(geometry, 24), edgeMaterial))
    }
    partExtent = Math.max(2, (bounds.max.y - bounds.min.y) / 2 + 1)
    for (const feature of generated.features) {
      const vertices = []
      for (let i = 0; i <= 64; i++) {
        const a = i / 64 * Math.PI * 2
        vertices.push(feature.x + Math.cos(a) * feature.radius, feature.y + Math.sin(a) * feature.radius, feature.z)
      }
      const geometry = new THREE.BufferGeometry()
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
      const line = new THREE.Line(geometry, featureMaterial)
      line.name = feature.name
      line.renderOrder = 5
      featureGroup.add(line)
    }
  }
  rebuildPart()

  // Dispose shared resources once, including glTF texture image bitmaps.
  function releaseObject(root) {
    const geometries = new Set(), materials = new Set(), textures = new Set()
    root.traverse(o => {
      if (o.geometry) geometries.add(o.geometry)
      for (const material of o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : []) {
        materials.add(material)
        for (const value of Object.values(material)) if (value?.isTexture && value !== envTex) textures.add(value)
      }
    })
    geometries.forEach(g => g.dispose())
    materials.forEach(m => m.dispose())
    textures.forEach(t => { t.dispose(); t.source?.data?.close?.() })
  }

  /* ── model ── */
  let model = null
  let modelReady = false
  const rimMaterial = makeRimMaterial()
  const loader = new GLTFLoader()
  loader.load(`${import.meta.env.BASE_URL}assets/neon-zero.glb`, (gltf) => {
    if (disposed) { releaseObject(gltf.scene); return }
    model = gltf.scene
    const shells = []
    model.traverse((o) => {
      if (!o.isMesh) return
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      ringMaterials.add(m)
      m.transparent = true
      m.envMap = envTex
      m.envMapIntensity = TUNE.env
      m.color = new THREE.Color(0xffffff)
      m.vertexColors = true
      m.metalness = TUNE.metal
      m.roughness = TUNE.rough
      m.clearcoat = 0.9
      m.clearcoatRoughness = 0.08
      m.iridescence = TUNE.irid
      m.iridescenceIOR = 1.45
      m.iridescenceThicknessMinimum = 100
      m.iridescenceThicknessMaximum = 420
      m.specularIntensity = 1
      // the backdrop ring must yield to page text: fade alpha through the text mask
      m.onBeforeCompile = (shader) => {
        shader.uniforms.uMask = sharedUniforms.uMask
        shader.uniforms.uMaskMap = sharedUniforms.uMaskMap
        shader.uniforms.uMaskDoc = sharedUniforms.uMaskDoc
        shader.uniforms.uProtect = sharedUniforms.uProtect
        shader.fragmentShader = MASK_GLSL + shader.fragmentShader.replace(
          '#include <dithering_fragment>',
          '#include <dithering_fragment>\n\tgl_FragColor.a *= nzProtect();'
        )
      }
      m.customProgramCacheKey = () => 'nz-protect'
      m.needsUpdate = true
      }
      shells.push(o)
    })
    for (const o of shells) {
      const rimMesh = new THREE.Mesh(o.geometry, rimMaterial)
      rimMesh.renderOrder = 2
      o.add(rimMesh)
    }

    const box = new THREE.Box3().setFromObject(model)
    const size = box.getSize(new THREE.Vector3())
    const center = box.getCenter(new THREE.Vector3())
    model.position.sub(center)
    const maxDim = Math.max(size.x, size.y, size.z)
    model.scale.setScalar(35.5 / maxDim)
    // re-center after scaling
    box.setFromObject(model)
    box.getCenter(center)
    model.position.sub(center)

    // Loop plane for the running light: the thinnest bounding-box axis is the
    // ring's axis. The GLB carries no node transforms, so object space is model space.
    const axis = size.x <= size.y && size.x <= size.z ? new THREE.Vector3(1, 0, 0) : (size.y <= size.z ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(0, 0, 1))
    const e1 = new THREE.Vector3().crossVectors(axis, new THREE.Vector3(0, 0, 1))
    if (e1.lengthSq() < 0.5) e1.crossVectors(axis, new THREE.Vector3(0, 1, 0))
    e1.normalize()
    const e2 = new THREE.Vector3().crossVectors(axis, e1).normalize()
    rimMaterial.uniforms.uLoop.value.set(e1.x, e1.y, e1.z, e2.x, e2.y, e2.z, axis.x, axis.y, axis.z)

    group.add(model)
    model.updateMatrixWorld(true)
    // Sample the retained GLB itself for a visually continuous dissolve.
    const sourceMeshes = shells.filter(o => o.geometry.getAttribute('position'))
    const sampleVector = new THREE.Vector3()
    const inverseGroup = group.matrixWorld.clone().invert()
    for (let i = 0; i < pointCount; i++) {
      const mesh = sourceMeshes[i % sourceMeshes.length]
      if (!mesh) break
      const attribute = mesh.geometry.getAttribute('position')
      sampleVector.fromBufferAttribute(attribute, Math.floor(i * 0.61803398875 * attribute.count) % attribute.count)
      sampleVector.applyMatrix4(mesh.matrixWorld).applyMatrix4(inverseGroup)
      sampleVector.toArray(ringPoints, i * 3)
    }
    modelReady = true
    canvas.classList.add('is-ready')
    document.documentElement.classList.add('gl-ready')
    if (typeof opts.onProgress === 'function') opts.onProgress(1)
    resolveReady({ status: 'ready', modelReady: true })
    // start the cinematic intro NOW — the loader curtain lifts on the first
    // frames of the ring flying in, not on an arbitrary timer
    introTime = 0
    if (typeof opts.onReady === 'function') opts.onReady()
  }, (event) => {
    if (disposed) return
    if (!event?.total) return
    const ratio = event.loaded / event.total
    if (typeof opts.onProgress === 'function') opts.onProgress(ratio)
  }, (err) => {
    if (disposed) return
    resolveReady({ status: 'fallback', modelReady: false, error: err })
    console.error('[neon-zero] GLB failed', err)
    document.documentElement.classList.add('gl-failed')
    if (typeof opts.onFail === 'function') opts.onFail()
  })

  /* ── interaction state ── */
  let progress = 0
  let targetProgress = 0
  // ambient = life after the hero. 0 keeps the hero pose, 1 is the receded backdrop.
  let ambient = 0
  let targetAmbient = 0
  // backdrop reading, set per section from main.js (never from guessed depth ranges)
  const backdropTarget = { glow: 0.5, form: 0, hue: 0, depth: 1 }
  let backdropGlow = 0.5
  let backdropForm = 0
  let backdropHue = 0
  let backdropDepth = 1 // 1 = hero distance, 0 = pushed back for a section that owns its own ring
  // scroll velocity (px per frame, from Lenis) tilts the ring and speeds the light
  let velocity = 0
  let targetVelocity = 0
  let ribbonPhase = 0
  const pointer = { x: 0, y: 0, tx: 0, ty: 0, uvx: 0.5, uvy: 0.5, energy: 0 }
  const pulse = { x: 0.5, y: 0.5, age: -1 }
  const ringHit = { x: 0, y: 0, r: 0.3 } // ring centre + radius in NDC-y units, refreshed every frame
  const tmpV = new THREE.Vector3()
  const textMask = createTextMask()
  sharedUniforms.uMask.value = textMask.texture
  const maskObserver = new ResizeObserver(() => textMask.schedule())
  maskObserver.observe(document.getElementById('main') || document.body)
  // drag-to-spin: the backdrop canvas is pointer-events:none, so listen on the
  // document and only engage when the pointer is over the ring's screen area
  const drag = { active: false, lastX: 0, velocity: 0, spin: 0 }
  let pointerOverRing = false
  let time = 0
  // cinematic intro: the ring flies in from deep space, ignites its spectrum,
  // then punches through the camera into the hero. One scene, no second canvas.
  let introTime = -1 // <0 means not started; starts when the GLB lands
  let introHold = Number.isFinite(TUNE.intro) ? TUNE.intro : null
  const INTRO_DURATION = 3.2 // seconds; the hero path takes over at this mark
  const SETTLE_DURATION = 0.7 // the punch eases out after the hand-off, on the hero path
  const HERO_FOV = 38
  let running = false
  let visible = true
  let intersecting = true
  let manualStop = false // public stop() must survive visibility-driven restarts
  let raf = 0
  let last = performance.now()
  const clock = { start() { last = performance.now() }, getDelta() { const n = performance.now(); const d = (n - last) / 1000; last = n; return d } }

  let cursorMode = ''
  function setCursor(mode) {
    if (mode === cursorMode) return
    cursorMode = mode
    document.documentElement.style.cursor = mode
  }

  function trackPointer(e) {
    const bounds = canvas.getBoundingClientRect()
    pointer.tx = THREE.MathUtils.clamp((e.clientX - bounds.left) / Math.max(bounds.width, 1) * 2 - 1, -1, 1)
    pointer.ty = THREE.MathUtils.clamp((e.clientY - bounds.top) / Math.max(bounds.height, 1) * 2 - 1, -1, 1)
    pointer.uvx = pointer.tx * 0.5 + 0.5
    pointer.uvy = pointer.ty * 0.5 + 0.5
  }

  function onPointerMove(e) {
    if (disposed) return
    trackPointer(e)
    if (e.pointerType !== 'touch') pointer.energy = 1

    if (drag.active) {
      const dx = e.clientX - drag.lastX
      drag.velocity = dx * 0.005
      drag.spin += drag.velocity
      drag.lastX = e.clientX
    }

    // hit-test against the ring's projected circle — in the hero as much as in the backdrop
    const aspect = sharedUniforms.uAspect.value.x
    pointerOverRing = Math.hypot((pointer.tx - ringHit.x) * aspect, pointer.ty - ringHit.y) < ringHit.r * 1.12
    setCursor(drag.active ? 'grabbing' : pointerOverRing && ambient < 0.3 ? 'grab' : '')
  }

  function onPointerDown(e) {
    if (disposed) return
    trackPointer(e)
    pulse.x = pointer.uvx
    pulse.y = pointer.uvy
    pulse.age = 0
    // a drag inside a form field belongs to the field: selecting its text, not spinning the ring
    if (e.target?.closest?.('input, textarea, select, [contenteditable="true"]')) return
    if (!pointerOverRing || e.pointerType === 'touch') return
    drag.active = true
    drag.lastX = e.clientX
    drag.velocity = 0
    setCursor('grabbing')
  }
  function onPointerUp() {
    drag.active = false
    setCursor(pointerOverRing && ambient < 0.3 ? 'grab' : '')
  }
  window.addEventListener('pointerdown', onPointerDown, { passive: true })
  window.addEventListener('pointerup', onPointerUp, { passive: true })
  window.addEventListener('pointermove', onPointerMove, { passive: true })

  function resize() {
    if (disposed) return
    const w = canvas.clientWidth || window.innerWidth
    const h = canvas.clientHeight || window.innerHeight
    renderer.setSize(w, h, false)
    if (composer) composer.setSize(w, h)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    dust.material.uniforms.uPixelRatio.value = renderer.getPixelRatio()
    if (bgLayers.bokeh) bgLayers.bokeh.material.uniforms.uPixelRatio.value = renderer.getPixelRatio()
    // gl_FragCoord is in drawing-buffer pixels: the mask lookup needs that size, not CSS px
    sharedUniforms.uMaskMap.value.set(1 / Math.max(canvas.width, 1), 1 / Math.max(canvas.height, 1), window.scrollY, h)
    sharedUniforms.uAspect.value.set(w / h, 1)
  }
  window.addEventListener('resize', resize)
  resize()

  /* ── GPU context loss: hand the hero back to the CSS ring, restore when possible ── */
  function onContextLost(event) {
    event.preventDefault() // allows the browser to attempt a restore
    document.documentElement.classList.add('no-3d')
    suspend()
  }
  function onContextRestored() {
    document.documentElement.classList.remove('no-3d')
    resize()
    onVisibilityChange()
  }
  canvas.addEventListener('webglcontextlost', onContextLost)
  canvas.addEventListener('webglcontextrestored', onContextRestored)

  /* FOV and ring distance share one apparent-size curve: the band swells toward
     the lens as the FOV opens, and returns to the hero framing without a pop.
     amount 0 = hero framing, 1 = peak of the punch (68°, band 1.6x its hero size). */
  function applyPunch(amount) {
    if (amount <= 0) {
      if (camera.fov !== HERO_FOV) {
        camera.fov = HERO_FOV
        camera.updateProjectionMatrix()
      }
      return
    }
    const fov = HERO_FOV + 30 * amount
    const size = 1 + 0.6 * amount
    const heroDistance = camera.position.z - sample(K.ringZ, progress)
    camera.fov = fov
    camera.updateProjectionMatrix()
    group.position.z = camera.position.z - (heroDistance * Math.tan(THREE.MathUtils.degToRad(HERO_FOV / 2))) / (size * Math.tan(THREE.MathUtils.degToRad(fov / 2)))
  }

  /* ── per-frame ── */
  /* ── adaptive quality: degrade DPR before touching the look, recover slowly ── */
  const dprCaps = lowPower ? [Math.min(window.devicePixelRatio || 1, 1.5)] : [2, 1.5, 1.15]
  let qualityTier = 0
  let frameCost = 16.7
  let qualityClock = 0
  let calmClock = 0
  function applyQuality() {
    // the backdrop is decoration: once past the hero it never needs retina DPR
    const cap = ambient > 0.5 ? Math.min(dprCaps[qualityTier], 1.25) : dprCaps[qualityTier]
    const dpr = Math.min(window.devicePixelRatio || 1, cap)
    renderer.setPixelRatio(dpr)
    if (composer) composer.setPixelRatio(dpr)
    // the backdrop is meant to glow; only the pixel ratio needs to be frugal
    if (bloomPass) bloomPass.strength = TUNE.bloom * [1, 0.85, 0.6][qualityTier] * (1 + ambient * 0.3 * backdropGlow)
    resize()
  }
  function tuneQuality(rawDt) {
    if (!TUNE.quality || lowPower || reduced || dprCaps.length < 2) return
    frameCost += (rawDt * 1000 - frameCost) * 0.06
    qualityClock += rawDt
    if (qualityClock < 1) return
    qualityClock = 0
    if (frameCost > 27 && qualityTier < dprCaps.length - 1) {
      qualityTier++
      calmClock = 0
      applyQuality()
      return
    }
    // only climb back after several calm seconds, and never oscillate per second
    calmClock = frameCost < 17.5 ? calmClock + 1 : 0
    if (calmClock >= 5 && qualityTier > 0) {
      qualityTier--
      calmClock = 0
      applyQuality()
    }
  }

  /* ── per-frame ── */
  function frame() {
    if (!running || disposed) return
    raf = requestAnimationFrame(frame)

    const rawDt = clock.getDelta()
    tuneQuality(rawDt)
    const dt = Math.min(rawDt, 0.05)
    time += dt
    // the clock keeps running through the settle, so the punch can ease out on the hero path
    if (introTime >= 0 && introTime < INTRO_DURATION + SETTLE_DURATION) introTime += dt
    if (introHold !== null && model) introTime = THREE.MathUtils.clamp(introHold, 0, INTRO_DURATION + SETTLE_DURATION)

    const follow = (rate) => (reduced ? 1 : 1 - Math.exp(-dt * rate))
    progress += (targetProgress - progress) * follow(5.5)
    ambient += (targetAmbient - ambient) * follow(3.4)
    backdropGlow += (backdropTarget.glow - backdropGlow) * follow(2.6)
    backdropForm += (backdropTarget.form - backdropForm) * follow(2.6)
    backdropHue += (backdropTarget.hue - backdropHue) * follow(2.2)
    backdropDepth += (backdropTarget.depth - backdropDepth) * follow(2.6)
    velocity += (targetVelocity - velocity) * follow(7)
    targetVelocity *= Math.exp(-dt * 9)
    const vn = THREE.MathUtils.clamp(velocity / 80, -1, 1)
    ribbonPhase += dt * (1 + Math.abs(vn) * 2.5)
    const p = progress
    // Once past the hero the section picks the form. The spectrum section holds
    // the part at its resolved, edge-lit state (phase ~1), NOT mid-morph — the
    // dissolve midpoint is a point cloud, which reads as noise behind text.
    const ambientForm = backdropForm
    const targetPhase = explicitMode
      ? (mode === 'ring' ? 0 : 1)
      : Math.max(
          THREE.MathUtils.smoothstep(p, 0.18, 0.68) * (1 - THREE.MathUtils.smoothstep(p, 0.86, 1)),
          ambientForm * ambient
        )
    phase += (targetPhase - phase) * follow(3.2)
    if (Math.abs(phase - targetPhase) < 0.0005) phase = targetPhase
    analysisMix += ((mode === 'understand' ? 1 : 0) - analysisMix) * follow(6)
    // The ring is the brand mark and the reason the backdrop exists at all.
    // Let the part dissolve IN alongside it, but never dissolve the ring away
    // behind content — a fully dissolved ring is an empty backdrop.
    // In backdrop mode it turns to dark glass with running light: a thin body,
    // so studio reflections never wash it grey, and a section-driven glow set
    // from real section triggers rather than guessed depth ranges.
    const ringAlpha = (1 - (1 - ambient * 0.85) * THREE.MathUtils.smoothstep(phase, 0.02, 0.35)) * (1 - ambient * 0.30)
    const bodyAlpha = ringAlpha * (1 - ambient * 0.5)
    const envScale = 1 - ambient * 0.72 // studio reflections dim as the ring recedes
    const solidAlpha = THREE.MathUtils.smoothstep(phase, 0.65, 0.98)
    ringMaterials.forEach(m => { m.opacity = bodyAlpha; m.depthWrite = bodyAlpha > 0.98; m.envMapIntensity = TUNE.env * envScale })
    hologramMaterial.uniforms.uOpacity.value = solidAlpha * (1 - analysisMix * 0.78) * (1 - ambient * 0.45)
    edgeMaterial.opacity = THREE.MathUtils.smoothstep(phase, 0.3, 0.68) * (0.9 + analysisMix * 0.1) * (1 - ambient * 0.5)
    featureMaterial.opacity = solidAlpha * (analysisMix + (mode === 'edit' ? 0.7 : 0)) * (1 - ambient * 0.7)
    // never show the dissolve cloud as a backdrop: it is a transition effect,
    // and behind body copy it reads as visual noise rather than as an object
    pointMaterial.opacity = Math.sin(phase * Math.PI) * 0.9 * (1 - ambient)
    const morph = THREE.MathUtils.smoothstep(phase, 0.15, 0.78)
    if (morph !== lastMorph) {
      lastMorph = morph
      const positions = pointGeometry.attributes.position.array
      for (let i = 0; i < positions.length; i++) positions[i] = ringPoints[i] + (partPoints[i] - ringPoints[i]) * morph
      pointGeometry.attributes.position.needsUpdate = true
    }
    solidGroup.visible = solidAlpha > 0.001
    edgeGroup.visible = edgeMaterial.opacity > 0.001
    featureGroup.visible = featureMaterial.opacity > 0.001
    morphPoints.visible = pointMaterial.opacity > 0.001
    // In backdrop mode the ring tumbles continuously on two axes, so the spectral
    // rim keeps sweeping and the band reads as a moving object, not a static prop.
    const spin = reduced ? 0 : time * 0.16
    // Keep a modest tilt around X: a full tumble turns the band edge-on, where it
    // stops reading as a ring at all. Most of the motion belongs on Y and Z.
    // Hold the band near the hero's best-lit orientation and roll about Z only.
    // Tumbling on X/Y turns the face away from the studio lights, which is why
    // earlier attempts looked grey no matter how much emissive we added.
    // scrolling pushes the ring like a body in fluid: it tilts into the motion and settles back
    const rotationX = sample(K.ringRotX, p) * (1 - ambient) + ambient * 0.30 + (reduced ? 0 : pointer.y * 0.14) + vn * 0.2
    const rotationY = sample(K.ringRotY, p) * (1 - ambient) + ambient * -0.28 + (reduced ? 0 : Math.sin(time * 0.16) * 0.4)
    const rotationZ = ambient * spin * 0.8 + drag.spin + vn * 0.08
    // drag inertia: the ring keeps spinning after release, decaying smoothly
    if (!drag.active && Math.abs(drag.velocity) > 0.0001) {
      drag.spin += drag.velocity
      drag.velocity *= 0.96
    }
    partGroup.rotation.set(rotationX, rotationY, rotationZ)
    morphPoints.rotation.copy(partGroup.rotation)

    pointer.x += (pointer.tx - pointer.x) * Math.min(1, dt * 3.4)
    pointer.y += (pointer.ty - pointer.y) * Math.min(1, dt * 3.4)
    pointer.energy = Math.max(0, pointer.energy - dt * 0.45)
    if (pulse.age >= 0) {
      pulse.age += dt
      if (pulse.age > 1.8) pulse.age = -1
    }

    const parallax = reduced ? 0 : 1 - p * 0.55
    const narrow = camera.aspect < 0.9

    /* ── backdrop pose: the ring recedes to the edge and keeps breathing ──
       a = how far we are past the hero, d = where we are in the document.
       The ring never disappears; it changes reading instead of covering text. */
    const a = ambient
    const breathe = reduced ? 0 : Math.sin(time * 0.21)
    const ambientScale = (1.30 + 0.06 * breathe) * (0.85 + 0.15 * backdropDepth)
    const ambientZ = -46 - 26 * (1 - backdropDepth)
    const ringDepth = sample(K.camZ, p) + a * 26 - ambientZ
    // Derive the pose from screen space instead of guessing world units: the ring
    // sits at the BOTTOM CENTRE of the viewport, slightly larger than before.
    const halfWidth = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * ringDepth * camera.aspect
    const halfHeight = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * ringDepth
    const ambientX = pointer.x * halfWidth * 0.22
    // Centre the band on the page's vertical axis, sitting just below the middle
    // of the viewport — fully inside the frame, not clipped by the bottom edge.
    // With a ~0.45 NDC radius this keeps the whole ring visible with air below it.
    const ambientY = -halfHeight * 0.40 + breathe * 1.2 + pointer.y * halfHeight * 0.08

    camera.position.set(
      sample(K.camX, p) + pointer.x * 3.4 * parallax,
      sample(K.camY, p) - pointer.y * 2.2 * parallax,
      sample(K.camZ, p) + a * 26
    )
    // in backdrop mode the camera stops tracking the ring, otherwise the yaw
    // cancels the lateral offset we just computed and the ring drifts back centre
    camera.lookAt(camera.aspect < 0.9 ? 0 : sample(K.ringX, p) * 0.55 * (1 - a), 0, 0)

    group.position.set(
      (narrow ? 0 : sample(K.ringX, p)) * (1 - a) + a * (narrow ? 0 : ambientX),
      sample(K.ringY, p) + (narrow ? 11 * (1 - p) : 0) * (1 - a) + a * ambientY,
      sample(K.ringZ, p) + a * ambientZ
    )
    group.scale.setScalar(
      (sample(K.ringScale, p) * (narrow ? 0.62 : 1)) * (1 - a) + a * ambientScale
    )

    if (model) {
      model.rotation.copy(partGroup.rotation)
      model.visible = ringAlpha > 0.001
    }

    group.visible = true

    /* ── cinematic intro: the ring flies in from deep space and punches through ──
       Beats in seconds; the hero path takes over at INTRO_DURATION:
         0.0-1.4  a point of light grows into the tumbling band, far away
         0.6-1.7  the spectrum ignites along the loop: rim from zero to full, hue racing
         1.5-2.4  the band decelerates onto its display angle while the camera pushes in
         2.3-3.2  FOV punch 38° → 68° while the band rushes at the lens
       Every value arrives at the hero's own value with zero velocity, so nothing
       pops at the hand-off; the punch then eases out on the hero path. */
    // before the model lands the scene is "unlit": the background idles at a
    // fraction of its strength instead of leaving the hero pure black on slow loads
    let ignite = model && introTime >= 0 ? 1 : 0
    let blend = 1
    let igniteSweep = 1
    let introBoost = 0 // 1 while the ignition boost is still burning, 0 once it is spent
    const bgIgnite = 0.3 + 0.7 * ignite
    const smooth = (x) => x * x * (3 - 2 * x)
    if (introTime >= 0 && introTime < INTRO_DURATION && model) {
      const t = introTime
      const seg = (a, b) => Math.min(1, Math.max(0, (t - a) / (b - a)))

      // beat 1: approach from deep space, decelerating onto the hero spot
      const arrive = 1 - Math.pow(1 - seg(0, 1.4), 2)
      group.position.set(
        sample(K.ringX, p) - (1 - arrive) * 60,
        sample(K.ringY, p) + (1 - arrive) * 30,
        sample(K.ringZ, p) - (1 - arrive) * 220,
      )
      group.scale.setScalar(0.3 + arrive * 0.7)

      // fast tumble that lands exactly on the display angle at 2.4s:
      // two full turns, angular velocity falling to zero
      const u = seg(0, 2.4)
      const tumble = Math.PI * 4 * (1 - Math.pow(1 - u, 3))
      const wobble = 1 - smooth(u)
      partGroup.rotation.set(
        rotationX + Math.sin(t * 2.2) * 0.9 * wobble,
        rotationY + tumble,
        rotationZ + Math.sin(t * 1.8 + 1) * 0.6 * wobble,
      )
      morphPoints.rotation.copy(partGroup.rotation)
      model.rotation.copy(partGroup.rotation)

      // beat 2: spectrum ignition — sweeps along the loop, rim from zero to full
      igniteSweep = seg(0.6, 1.7)
      ignite = smooth(igniteSweep)
      introBoost = smooth(seg(1.7, 2.4))
      // in the last beat, intro values blend back to the hero's own parameters
      blend = smooth(seg(2.3, 3.2))
      const fadeIn = smooth(seg(0.3, 1.0))
      ringMaterials.forEach((m) => { m.opacity = fadeIn * (1 - blend) + bodyAlpha * blend })
      model.visible = fadeIn > 0.01

      // the point of light the band comes from
      spark.visible = t < 1.3
      spark.position.copy(group.position)
      spark.scale.setScalar(10 + 16 * arrive)
      spark.material.opacity = smooth(seg(0, 0.2)) * (1 - smooth(seg(0.55, 1.2)))

      // beat 3: the camera pushes in, and its aim settles onto the hero's own target
      const push = smooth(seg(1.5, 2.4))
      camera.position.set(
        sample(K.camX, p) * push,
        sample(K.camY, p) * push,
        106 + (sample(K.camZ, p) - 106) * push,
      )
      camera.lookAt((camera.aspect < 0.9 ? 0 : sample(K.ringX, p) * 0.55) * push, 0, group.position.z * 0.3 * (1 - push))

      // beat 4: FOV punch — the band rushes at the lens
      applyPunch(smooth(seg(2.3, 3.2)))
    } else {
      spark.visible = false
      // hand-off: the punch eases out on the hero path, from the same peak value
      if (introTime >= INTRO_DURATION && introTime < INTRO_DURATION + SETTLE_DURATION) {
        applyPunch(1 - smooth((introTime - INTRO_DURATION) / SETTLE_DURATION))
      } else if (introTime >= INTRO_DURATION + SETTLE_DURATION) {
        applyPunch(0) // settle finished: snap the last fraction of a degree back to the hero FOV
      }
    }

    // projected ring circle: drag hit-testing and the debug readout
    camera.updateMatrixWorld()
    tmpV.copy(group.position).project(camera)
    ringHit.x = tmpV.x
    ringHit.y = tmpV.y
    ringHit.r = (17.75 * group.scale.x) / (Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * Math.max(camera.position.distanceTo(group.position), 1))

    /* ── one assignment per uniform: intro values blend into the live ones ── */
    const bgTime = reduced ? 0 : time
    const px = reduced ? 0 : pointer.x
    const py = reduced ? 0 : pointer.y
    const ringGlow = 1 + ambient * 4.2 * backdropGlow
    const fullSurface = ambient * (0.5 + 0.5 * backdropGlow)

    // bloom follows the same dip: it is what turns the band into a white blob
    if (bloomPass) {
      bloomPass.strength = TUNE.bloom * [1, 0.85, 0.6][qualityTier] * (1 + ambient * 0.1 * backdropGlow) * (1 - solidAlpha * 0.45)
    }
    // ignition adds a modest boost and keeps the rim on the edges: a full-surface
    // wash here turns the band into milky plastic. The boost is spent by 2.4s, when
    // the band has landed on its display angle, so the punch runs on the hero's look.
    const spent = 1 - introBoost
    rimMaterial.uniforms.uStrength.value = (TUNE.rim * ignite * (1 + 0.6 * spent)) * (1 - blend) + (TUNE.rim * ringAlpha * ringGlow) * blend
    rimMaterial.uniforms.uFullSurface.value = ignite * 0.2 * spent * (1 - blend) + fullSurface * blend
    // each section tints the band differently: violet at the manifesto, cyan at
    // the spectrum, warm coral at the contact form.
    rimMaterial.uniforms.uHueShift.value = time * 0.8 * (1 - blend) + backdropHue * blend
    rimMaterial.uniforms.uFlow.value = reduced ? 0 : ignite * (0.6 + 0.4 * ambient)
    rimMaterial.uniforms.uIgnite.value = igniteSweep
    rimMaterial.uniforms.uTime.value = bgTime
    // A receded PBR band loses the light angles that made it iridescent up close.
    // Give it an emissive floor in backdrop mode so the spectrum reads even where
    // the studio environment no longer reflects off the surface.
    ringMaterials.forEach((m) => {
      if (m.emissiveIntensity === undefined) return
      // Hue rotates slowly so the backdrop band cycles through the brand spectrum
      // instead of sitting on one flat colour — the PBR iridescence alone cannot
      // do this once the ring is too far from the studio lights.
      m.emissive.setHSL(0.70 + Math.sin(time * 0.12) * 0.12, 0.75, 0.62)
      m.emissiveIntensity = (ignite * 0.22 * (1 - introBoost)) * (1 - blend) + (ambient * 0.22 * backdropGlow) * blend
    })

    hologramMaterial.uniforms.uTime.value = bgTime
    hologramMaterial.uniforms.uHue.value = backdropHue * ambient
    hologramMaterial.uniforms.uScanY.value = (((time * 0.22) % 1) * 2 - 1) * partExtent

    dust.material.uniforms.uTime.value = bgTime
    dust.material.uniforms.uOpacity.value = 0.075 * sample(K.dust, p) * (1 - phase) * bgIgnite * (1 + Math.abs(vn) * 0.7)

    /* ── background depth stack: drive the uniforms the shaders already declare ── */
    if (bgLayers.grid) {
      const u = bgLayers.grid.material.uniforms
      u.uTime.value = bgTime
      u.uFade.value = TUNE.grid * (1 - phase * 0.7) * (1 - ambient * 0.5) * bgIgnite
    }
    if (bgLayers.arc) {
      // the limb brightens as the camera pushes in, anchoring the push
      bgLayers.arc.material.uniforms.uIntensity.value = TUNE.bg * (0.7 + 0.5 * p) * (1 - phase * 0.6) * (1 - ambient * 0.75) * bgIgnite
    }
    if (bgLayers.aurora) {
      const u = bgLayers.aurora.material.uniforms
      u.uTime.value = bgTime
      u.uPointer.value.set(px, py)
      u.uIntensity.value = TUNE.aurora * (1 - phase * 0.5) * (1 - ambient * 0.45) * bgIgnite
    }
    if (bgLayers.ribbons) {
      const u = bgLayers.ribbons.material.uniforms
      u.uPhase.value = ribbonPhase
      u.uPointer.value.set(px, py)
      u.uVelocity.value = vn
      u.uIntensity.value = TUNE.ribbons * (1 - phase * 0.45) * (0.6 + 0.4 * ambient) * bgIgnite
    }
    if (bgLayers.bokeh) {
      const u = bgLayers.bokeh.material.uniforms
      u.uTime.value = bgTime
      u.uPointer.value.set(px * 0.6, py * 0.6)
      u.uFade.value = TUNE.bokeh * (1 - phase * 0.6) * (1 - ambient * 0.85) * bgIgnite
    }

    /* ── text avoidance + pointer: only the backdrop ring yields to copy ── */
    const protect = THREE.MathUtils.smoothstep(ambient, 0.2, 0.8)
    sharedUniforms.uProtect.value = protect
    if (protect > 0) {
      const m = textMask.sync(window.scrollY)
      sharedUniforms.uMaskMap.value.z = m.scrollY
      sharedUniforms.uMaskDoc.value = m.docH
    }
    sharedUniforms.uPointer.value.set(pointer.uvx, pointer.uvy, reduced ? 0 : pointer.energy * 0.6)
    sharedUniforms.uPulse.value.set(pulse.x, pulse.y, reduced ? -1 : pulse.age)

    if (composer) composer.render(dt)
    else renderer.render(scene, camera)
  }

  function start() {
    if (running || disposed) return
    running = true
    manualStop = false
    clock.start()
    frame()
  }
  function stop() {
    manualStop = true
    running = false
    cancelAnimationFrame(raf)
    raf = 0
  }
  // visibility only suspends; it never overrides an explicit stop()
  function suspend() { running = false; cancelAnimationFrame(raf); raf = 0 }
  function resume() {
    if (running || disposed || manualStop) return
    running = true
    clock.start()
    frameCost = 16.7 // don't judge the quality governor on a backgrounded tab
    qualityClock = 0
    frame()
  }
  function onVisibilityChange() {
    visible = intersecting && !document.hidden
    if (visible) resume()
    else suspend()
  }
  function onMotionChange(event) { reduced = event.matches }
  document.addEventListener('visibilitychange', onVisibilityChange)
  motionQuery.addEventListener('change', onMotionChange)
  const intersectionObserver = new IntersectionObserver(([entry]) => {
    intersecting = entry.isIntersecting
    onVisibilityChange()
  }, { threshold: 0 })
  intersectionObserver.observe(canvas)
  const resizeObserver = new ResizeObserver(resize)
  resizeObserver.observe(canvas)

  function setParameters(value = {}) {
    if (disposed) return { ...parameters }
    const next = normalizeParameters(value, parameters)
    if (next.size !== parameters.size || next.holes !== parameters.holes) {
      parameters = next
      rebuildPart()
    }
    return { ...parameters }
  }
  function setMode(value) {
    if (!['ring', 'generate', 'understand', 'edit'].includes(value)) return false
    if (disposed) return false
    mode = value
    explicitMode = true
    return true
  }
  function setIntent(text = '') {
    if (disposed) return
    intent = String(text).slice(0, 500)
    const nextKind = /bracket|支架|角码/i.test(intent) ? 'bracket' : 'flange'
    const holes = intent.match(/(\d+)\s*(?:个)?\s*(?:孔|holes?)/i)
    const size = intent.match(/(?:直径|尺寸|diameter|size|ø|φ)\s*[:：=]?\s*(\d+(?:\.\d+)?)/i) || intent.match(/(\d+(?:\.\d+)?)\s*(?:mm|毫米)/i)
    const next = normalizeParameters({ size: size?.[1], holes: holes?.[1] }, parameters)
    const changed = nextKind !== kind || next.size !== parameters.size || next.holes !== parameters.holes
    kind = nextKind
    parameters = next
    if (changed) rebuildPart()
    let hash = 0
    for (const char of intent) hash = (hash * 31 + char.codePointAt(0)) >>> 0
    pointMaterial.color.setHSL(0.57 + (hash % 18) / 100, 0.75, 0.78)
    edgeMaterial.color.copy(pointMaterial.color)
    return { kind, parameters: { ...parameters }, demo: true }
  }
  function reset() {
    if (disposed) return
    intent = ''
    kind = 'flange'
    parameters = { ...DEFAULT_PARAMETERS }
    mode = 'ring'
    explicitMode = true
    pointMaterial.color.set(0xb3caff)
    edgeMaterial.color.set(0x95bfff)
    pointer.tx = pointer.ty = 0
    rebuildPart()
  }

  start()

  return {
    ready,
    setMode,
    setParameters,
    setIntent,
    reset,
    get mode() { return mode },
    get parameters() { return { ...parameters } },
    get intent() { return intent },
    get kind() { return kind },
    get state() { return { mode, kind, parameters: { ...parameters }, phase, demo: true, disposed } },
    get debug() {
      return {
        progress, ambient, targetAmbient, phase,
        intro: +introTime.toFixed(3),
        fov: +camera.fov.toFixed(2),
        ringZ: +group.position.z.toFixed(2),
        rotation: partGroup.rotation.toArray().slice(0, 3).map((n) => +n.toFixed(3)),
        backdrop: { glow: +backdropGlow.toFixed(3), form: +backdropForm.toFixed(3), hue: +backdropHue.toFixed(3), depth: +backdropDepth.toFixed(3) },
        protect: +sharedUniforms.uProtect.value.toFixed(3),
        maskLines: textMask.lines,
        velocity: +velocity.toFixed(2),
        camera: camera.position.toArray().map((n) => +n.toFixed(2)),
        group: group.position.toArray().map((n) => +n.toFixed(2)),
        scale: +group.scale.x.toFixed(3),
        modelVisible: model?.visible,
        ringAlpha: [...ringMaterials][0]?.opacity,
        running, visible,
        ndc: group.position.clone().project(camera).toArray().map((n) => +n.toFixed(3)),
        // apparent size: where a point one ring-radius to the right projects to.
        // This is the number that actually tells us if the ring reads on screen.
        ndcRadius: (() => {
          const r = 17.75 * group.scale.x // GLB is normalised to 35.5 across
          const right = group.position.clone().add(new THREE.Vector3(r, 0, 0)).project(camera)
          const c = group.position.clone().project(camera)
          return +Math.abs(right.x - c.x).toFixed(3)
        })(),
      }
    },
    setProgress(v) { if (!disposed && Number.isFinite(v)) targetProgress = THREE.MathUtils.clamp(v, 0, 1) },
    /* v: 0 = hero pose, 1 = fully receded backdrop. */
    setAmbient(v) {
      if (disposed || !Number.isFinite(v)) return
      const next = THREE.MathUtils.clamp(v, 0, 1)
      if (next === targetAmbient) return
      const wasAmbient = targetAmbient > 0.5
      targetAmbient = next
      if (wasAmbient !== (next > 0.5)) applyQuality()
    },
    /* Backdrop reading for the section currently in view. glow 0..1 scales the
       spectral light, form 0 = ring / 1 = generated part, hue rotates the spectrum. */
    setBackdrop(next = {}) {
      if (disposed) return
      if (Number.isFinite(next.glow)) backdropTarget.glow = THREE.MathUtils.clamp(next.glow, 0, 1)
      if (Number.isFinite(next.form)) backdropTarget.form = THREE.MathUtils.clamp(next.form, 0, 1)
      if (Number.isFinite(next.hue)) backdropTarget.hue = next.hue
      if (Number.isFinite(next.depth)) backdropTarget.depth = THREE.MathUtils.clamp(next.depth, 0, 1)
    },
    /* Lenis scroll velocity in px per frame. */
    setVelocity(v) {
      if (!disposed && Number.isFinite(v)) targetVelocity = THREE.MathUtils.clamp(v, -80, 80)
    },
    /* Debug: freeze the intro at one moment (seconds), or pass null to let it run. */
    holdIntro(seconds) {
      introHold = Number.isFinite(seconds) ? seconds : null
    },
    /* Build the text mask after the intro, so its layout read never lands on the scroll path. */
    warmMask(delay = 3400) {
      if (!disposed) textMask.schedule(delay)
    },
    get progress() { return targetProgress },
    resize,
    start,
    stop,
    get modelReady() { return modelReady },
    dispose() {
      if (disposed) return
      disposed = true
      stop()
      resolveReady({ status: 'disposed', modelReady })
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('resize', resize)
      canvas.removeEventListener('webglcontextlost', onContextLost)
      canvas.removeEventListener('webglcontextrestored', onContextRestored)
      document.removeEventListener('visibilitychange', onVisibilityChange)
      motionQuery.removeEventListener('change', onMotionChange)
      intersectionObserver.disconnect()
      resizeObserver.disconnect()
      maskObserver.disconnect()
      textMask.dispose()
      setCursor('')
      envImg.onload = envImg.onerror = null
      releaseObject(scene)
      // Materials can be unattached while the asset is still loading.
      if (!model) rimMaterial.dispose()
      envTex.dispose()
      if (composer) {
        composer.passes.forEach(pass => pass.dispose?.())
        composer.dispose()
      }
      renderer.dispose()
      canvas.classList.remove('is-ready')
    },
  }
}
