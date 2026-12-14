/* =========================================================
   NEON ZERO — persistent world
   machined Möbius band · planetary teardown · generative part
   ========================================================= */

import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js'
import { createGearbox } from './gearbox.js'
import { createPartGeometry, samplePartPoints, normalizeParameters, DEFAULT_PARAMETERS } from './modeling-geometry.js'

/* ── film grade: chromatic aberration + grain (alpha-preserving) ── */
const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uAberration: { value: 1 },
    uGrain: { value: 0.02 },
    uExposure: { value: 1.05 },
    uResolution: { value: new THREE.Vector2(1, 1) },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uAberration;
    uniform float uGrain;
    uniform float uExposure;
    uniform vec2 uResolution;
    varying vec2 vUv;

    float hash(vec2 p) {
      p = fract(p * vec2(443.897, 441.423));
      p += dot(p, p.yx + 19.19);
      return fract((p.x + p.y) * p.x);
    }

    // ACES filmic fit
    vec3 aces(vec3 x) {
      x *= uExposure / 0.6;
      return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
    }
    vec3 toSRGB(vec3 c) {
      return mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c));
    }

    void main() {
      vec2 uv = vUv;
      vec2 c = uv - 0.5;
      float r2 = dot(c, c);

      // radial chromatic split, strongest at frame edges
      float amt = (0.0008 + 0.0017 * r2) * uAberration;
      vec4 base = texture2D(tDiffuse, uv);
      vec3 col;
      col.r = texture2D(tDiffuse, uv + c * amt).r;
      col.g = base.g;
      col.b = texture2D(tDiffuse, uv - c * amt).b;

      // 画布是预乘 alpha 的透明层：先还原成直通色，再做色调映射与 sRGB，最后重新预乘。
      // 否则半透明像素（粒子、网格线、淡入中的环体）会被当成暗色整体提亮，在白底上发青。
      float a = base.a;
      col /= max(a, 1e-4);
      col = toSRGB(aces(col));

      // 白底主题只留极轻的颗粒；暗角与扫描线属于深色主题
      float g = hash(uv * uResolution + fract(uTime) * 137.0) - 0.5;
      col += g * uGrain;

      gl_FragColor = vec4(clamp(col, 0.0, 1.0) * a, a);
    }
  `,
}

const lerp = THREE.MathUtils.lerp
const smooth = THREE.MathUtils.smoothstep

/* ── env map: white studio, one neon strip, one cold strip ── */
function buildEnvironment(renderer) {
  const size = 1024
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size / 2
  const g = canvas.getContext('2d')

  g.fillStyle = '#eef2f1'
  g.fillRect(0, 0, size, size / 2)

  // 顶部柔光箱 → 地平线压暗一条给金属勾边 → 地面反光
  const grad = g.createLinearGradient(0, 0, 0, size / 2)
  grad.addColorStop(0, 'rgba(255, 255, 255, 1)')
  grad.addColorStop(0.4, 'rgba(236, 241, 240, 1)')
  grad.addColorStop(0.5, 'rgba(128, 142, 138, 1)')
  grad.addColorStop(0.6, 'rgba(214, 223, 220, 1)')
  grad.addColorStop(1, 'rgba(246, 248, 247, 1)')
  g.fillStyle = grad
  g.fillRect(0, 0, size, size / 2)

  const strip = (x, y, w, h, color, alpha = 1, mode = 'source-over') => {
    const lg = g.createLinearGradient(x, y, x + w, y)
    lg.addColorStop(0, 'rgba(0,0,0,0)')
    lg.addColorStop(0.5, color)
    lg.addColorStop(1, 'rgba(0,0,0,0)')
    g.save()
    g.globalCompositeOperation = mode
    g.globalAlpha = alpha
    g.filter = 'blur(10px)'
    g.fillStyle = lg
    g.fillRect(x, y, w, h)
    g.restore()
  }

  // long crisp white key light, upper hemisphere
  strip(40, 112, 940, 22, 'rgba(255, 255, 255, 0.98)', 1, 'lighter')
  // sharp dark studio flags — critical on a light page so chrome/crystal surfaces carve out crisp dark ridges
  const sharpStrip = (x, y, w, h, color) => {
    const lg = g.createLinearGradient(x, y, x + w, y)
    lg.addColorStop(0, 'rgba(0,0,0,0)')
    lg.addColorStop(0.2, color)
    lg.addColorStop(0.8, color)
    lg.addColorStop(1, 'rgba(0,0,0,0)')
    g.save()
    g.filter = 'blur(3px)'
    g.fillStyle = lg
    g.fillRect(x, y, w, h)
    g.restore()
  }
  sharpStrip(80, 188, 860, 34, 'rgba(14, 30, 26, 0.88)')
  sharpStrip(180, 380, 680, 26, 'rgba(18, 36, 31, 0.72)')
  sharpStrip(40, 68, 420, 18, 'rgba(22, 42, 36, 0.58)')
  // neon strip, lower left — crisp emerald reflection on the metal
  strip(0, 296, 660, 34, 'rgba(0, 214, 150, 0.98)', 1)
  // cyan-blue fill from the right
  strip(520, 340, 520, 22, 'rgba(56, 178, 255, 0.95)', 1)
  // crisp specular hot spot
  sharpStrip(660, 62, 260, 12, 'rgba(255, 255, 255, 1)')

  const tex = new THREE.CanvasTexture(canvas)
  tex.mapping = THREE.EquirectangularReflectionMapping
  tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true
  return tex
}

/* ── dust field ── */
function makeDust(count) {
  const pos = new Float32Array(count * 3)
  const seed = new Float32Array(count)
  for (let i = 0; i < count; i++) {
    const r = 18 + Math.random() * 90
    const th = Math.random() * Math.PI * 2
    const ph = Math.acos(2 * Math.random() - 1)
    pos[i * 3] = r * Math.sin(ph) * Math.cos(th)
    pos[i * 3 + 1] = r * Math.cos(ph) * 0.7
    pos[i * 3 + 2] = r * Math.sin(ph) * Math.sin(th) - 26
    seed[i] = Math.random()
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1))

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    uniforms: { uTime: { value: 0 }, uOpacity: { value: 0.3 }, uPixelRatio: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute float aSeed;
      uniform float uTime;
      uniform float uPixelRatio;
      varying float vAlpha;
      varying float vWarm;
      void main() {
        vec3 p = position;
        p.y += sin(uTime * 0.16 + aSeed * 6.2831) * 2.8;
        p.x += cos(uTime * 0.11 + aSeed * 9.0) * 2.2;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = (0.9 + aSeed * 2.1) * uPixelRatio * (52.0 / -mv.z);
        vAlpha = 0.12 + aSeed * 0.5;
        vWarm = step(0.72, aSeed);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      varying float vAlpha;
      varying float vWarm;
      void main() {
        vec2 d = gl_PointCoord - 0.5;
        float m = smoothstep(0.5, 0.0, length(d));
        vec3 col = mix(vec3(0.0, 0.55, 0.38), vec3(0.16, 0.5, 0.95), vWarm);
        gl_FragColor = vec4(col, m * vAlpha * uOpacity);
      }
    `,
  })

  const points = new THREE.Points(geo, mat)
  points.frustumCulled = false
  return points
}

/* ── floor grid + radial blueprint reveal, the "machine coordinate space" ── */
function makeGridFloor() {
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    uniforms: {
      uFade: { value: 1 },
      uPointerWorld: { value: new THREE.Vector2(0, -34) },
      uPointerStrength: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vW;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vW = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uFade;
      uniform vec2 uPointerWorld;
      uniform float uPointerStrength;
      varying vec3 vW;
      float gridLine(vec2 p, float s) {
        vec2 q = abs(fract(p / s - 0.5) - 0.5) * s;
        vec2 w = max(fwidth(p) * 1.2, vec2(1e-4));
        vec2 a = q / w;
        return 1.0 - min(min(a.x, a.y), 1.0);
      }
      void main() {
        vec2 p = vW.xz;
        float minorG = gridLine(p, 8.0);
        float majorG = gridLine(p, 40.0);
        float g = minorG * 0.35 + majorG * 0.9;
        float dist = length(p - vec2(0.0, -34.0));
        float fade = smoothstep(320.0, 50.0, dist);

        // 鼠标投影到地面坐标系：局部工程蓝图显影 + 精度测距环
        float pDist = length(p - uPointerWorld);
        float spot = smoothstep(34.0, 0.0, pDist) * uPointerStrength;
        float ring = smoothstep(0.65, 0.0, abs(pDist - 16.0)) * 0.45 * uPointerStrength;
        float innerRing = smoothstep(0.4, 0.0, abs(pDist - 6.0)) * 0.35 * uPointerStrength;

        vec3 baseCol = vec3(0.1, 0.22, 0.18);
        vec3 neonCol = vec3(0.02, 0.58, 0.42);
        vec3 col = mix(baseCol, neonCol, clamp(spot * 1.3 + ring + innerRing, 0.0, 1.0));
        float a = (g * (0.2 + spot * 0.34) + (ring + innerRing) * 0.28) * fade * uFade;
        gl_FragColor = vec4(col, a);
      }
    `,
  })
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(820, 820), mat)
  mesh.rotation.x = -Math.PI / 2
  mesh.position.set(0, -20, -70)
  mesh.frustumCulled = false
  return mesh
}

function makeTechnicalRings() {
  const group = new THREE.Group()
  const mkRing = (r, opacity, dashed) => {
    const pts = []
    const segments = 220
    for (let i = 0; i <= segments; i++) {
      const a = (i / segments) * Math.PI * 2
      pts.push(new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, 0))
    }
    const geo = new THREE.BufferGeometry().setFromPoints(pts)
    const mat = new THREE.LineDashedMaterial({
      color: 0x0b7a56,
      transparent: true,
      opacity,
      dashSize: dashed ? 0.9 : 1,
      gapSize: dashed ? 1.6 : 0,
    })
    mat.depthWrite = false
    const line = new THREE.Line(geo, mat)
    if (dashed) line.computeLineDistances()
    return line
  }

  const outer = mkRing(30, 0.26, true)
  const inner = mkRing(25.4, 0.14, false)
  group.add(outer, inner)

  // tick marks
  const tickGeo = new THREE.BufferGeometry()
  const verts = []
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * Math.PI * 2
    const long = i % 6 === 0
    const r0 = 30
    const r1 = 30 + (long ? 1.8 : 0.7)
    verts.push(Math.cos(a) * r0, Math.sin(a) * r0, 0)
    verts.push(Math.cos(a) * r1, Math.sin(a) * r1, 0)
  }
  tickGeo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3))
  const tickMat = new THREE.LineBasicMaterial({ color: 0x0b7a56, transparent: true, opacity: 0.3, depthWrite: false })
  const ticks = new THREE.LineSegments(tickGeo, tickMat)
  group.add(ticks)

  group.position.set(0, 0, -6)
  return group
}

export function createScene(canvas, opts = {}) {
  let disposed = false
  let resolveReady
  const ready = new Promise((r) => { resolveReady = r })
  const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
  let reduced = motionQuery.matches
  const isSmall = window.matchMedia('(max-width: 820px)').matches
  const params = new URLSearchParams(location.search)
  const lowPower = isSmall || (navigator.hardwareConcurrency || 8) <= 4 || params.has('lite')

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: !lowPower,
    alpha: true,
    preserveDrawingBuffer: params.has('still'),
    powerPreference: 'high-performance',
  })
  const dpr = Math.min(window.devicePixelRatio || 1, lowPower ? 1.25 : 2)
  renderer.setPixelRatio(dpr)
  renderer.setClearAlpha(0)
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.06
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.localClippingEnabled = true

  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 800)
  camera.position.set(0, 2, 96)

  const envTex = buildEnvironment(renderer)

  scene.add(new THREE.HemisphereLight(0xffffff, 0xaebcb8, 0.85))
  const key = new THREE.DirectionalLight(0xffffff, 1.7)
  key.position.set(-6, 8, 12)
  scene.add(key)
  const back = new THREE.DirectionalLight(0xbfe9ff, 1.0)
  back.position.set(8, 2, -10)
  scene.add(back)
  // 霓虹轮廓光：从左下打上来的薄荷绿
  const warm = new THREE.DirectionalLight(0x19d79c, 0.9)
  warm.position.set(-14, -9, -8)
  scene.add(warm)
  const gearKey = new THREE.DirectionalLight(0xffffff, 1.2)
  gearKey.position.set(-9, 11, 14)
  scene.add(gearKey)

  /* ── post ── */
  let composer = null
  let gradePass = null
  if (!lowPower) {
    const rtWidth = Math.max(1, Math.floor((canvas.clientWidth || window.innerWidth) * dpr))
    const rtHeight = Math.max(1, Math.floor((canvas.clientHeight || window.innerHeight) * dpr))
    const msaaTarget = new THREE.WebGLRenderTarget(rtWidth, rtHeight, {
      type: THREE.HalfFloatType,
      samples: 4,
    })
    composer = new EffectComposer(renderer, msaaTarget)
    composer.setPixelRatio(dpr)
    composer.addPass(new RenderPass(scene, camera))
    // 注：UnrealBloomPass 在 ANGLE/Metal 下会把整帧输出成黑色，已移除。
    // 辉光改由材质 emissive + 调色 pass 承担。
    if (!params.has('nograde')) {
      gradePass = new ShaderPass(GradeShader)
      // 调色 pass 同时是最后一个 pass：色调映射、sRGB 编码与 alpha 预乘都在它里面完成
      gradePass.uniforms.uExposure.value = renderer.toneMappingExposure
      gradePass.uniforms.uGrain.value = 0.007
      composer.addPass(gradePass)
    }
  }

  /* ── background ── */
  const grid = makeGridFloor()
  scene.add(grid)
  const techRings = makeTechnicalRings()
  scene.add(techRings)

  const dust = makeDust(lowPower ? 300 : 760)
  dust.material.uniforms.uPixelRatio.value = renderer.getPixelRatio()
  scene.add(dust)

  /* ── band ── */
  const bandGroup = new THREE.Group()
  scene.add(bandGroup)
  const bandAnchorGroup = new THREE.Group()
  scene.add(bandAnchorGroup)

  const bandShaderTime = { value: 0 }
  const bandLensPos = { value: new THREE.Vector2(-9999, -9999) }
  const bandLensRadius = { value: 240 }
  const bandLensStrength = { value: 0 }

  const bandMaterial = params.has('standard')
    ? new THREE.MeshStandardMaterial({
        color: 0xc8d4d0, metalness: 0.92, roughness: 0.16,
        envMap: envTex, envMapIntensity: 1.4, transparent: true, opacity: 0,
      })
    : new THREE.MeshPhysicalMaterial({
        color: 0xc2d1cd, metalness: 0.9, roughness: 0.13,
        envMap: envTex, envMapIntensity: 1.48,
        clearcoat: 1.0, clearcoatRoughness: 0.06,
        iridescence: 0.88, iridescenceIOR: 1.46, iridescenceThicknessRange: [180, 520],
        // 不要开 anisotropy：neon-zero.glb 没有 UV / 切线属性，切线框架会退化成零向量，
        // 各向异性 GGX 在掠射角除零 → Inf → 色调映射后变 NaN，环体即使 alpha≈0 也会渲染成纯黑剪影。
        transparent: true, opacity: 0,
      })

  if (!params.has('standard')) {
    bandMaterial.onBeforeCompile = (shader) => {
      shader.uniforms.uBandTime = bandShaderTime
      shader.uniforms.uLensPos = bandLensPos
      shader.uniforms.uLensRadius = bandLensRadius
      shader.uniforms.uLensStrength = bandLensStrength
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform float uBandTime;
          uniform vec2 uLensPos;
          uniform float uLensRadius;
          uniform float uLensStrength;`
        )
        .replace(
          '#include <opaque_fragment>',
          `// 掠射角暗部精密切削轮廓 + 窄带光谱边缘高光
          vec3 nzViewDir = normalize(vViewPosition);
          float nzNdotV = clamp(abs(dot(normal, nzViewDir)), 0.0, 1.0);
          float nzRim = pow(1.0 - nzNdotV, 2.2);
          float nzSharpRim = pow(1.0 - nzNdotV, 4.2);
          float nzWave = 0.5 + 0.5 * sin(uBandTime * 0.9 + normal.x * 2.6 + normal.y * 1.9);
          vec3 nzSpectrum = mix(vec3(0.02, 0.72, 0.50), vec3(0.24, 0.50, 0.96), nzWave);
          outgoingLight = mix(outgoingLight, outgoingLight * 0.42, nzRim * 0.58);
          outgoingLight += nzSpectrum * nzSharpRim * 0.55;

          // CAD X-Ray 拓扑透视镜：光标局部退去金属表皮，显露浅底工程剖视窗与扫描光圈
          if (uLensStrength > 0.01) {
            float nzDist = length(gl_FragCoord.xy - uLensPos);
            float nzLens = smoothstep(uLensRadius, uLensRadius * 0.65, nzDist) * uLensStrength;
            float nzBezel = smoothstep(3.2, 0.0, abs(nzDist - uLensRadius * 0.88)) * uLensStrength;
            vec3 nzBlueprint = mix(vec3(0.91, 0.95, 0.93), vec3(0.78, 0.91, 0.86), nzRim);
            outgoingLight = mix(outgoingLight, nzBlueprint, nzLens * 0.86);
            outgoingLight += mix(vec3(0.0, 0.68, 0.46), vec3(0.16, 0.65, 0.95), nzWave) * nzBezel * 0.95;
          }
          #include <opaque_fragment>`
        )
    }
  }
  const bandWireMaterial = new THREE.LineBasicMaterial({
    color: 0x00754e,
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
  })
  // X-Ray 内部高密 B-Rep 拓扑网格材质（仅在光标透视镜内点亮）
  const bandXrayMaterial = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uLensPos: bandLensPos,
      uLensRadius: bandLensRadius,
      uLensStrength: bandLensStrength,
      uExtraWire: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying float vDepth;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vDepth = -mv.z;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec2 uLensPos;
      uniform float uLensRadius;
      uniform float uLensStrength;
      uniform float uExtraWire;
      varying float vDepth;
      void main() {
        float d = length(gl_FragCoord.xy - uLensPos);
        float mask = smoothstep(uLensRadius * 0.92, uLensRadius * 0.42, d) * uLensStrength;
        float alpha = max(mask * 0.68, uExtraWire);
        if (alpha < 0.004) discard;
        vec3 col = mix(vec3(0.0, 0.56, 0.38), vec3(0.06, 0.76, 0.58), mask);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  })
  // CH.04 版本分支叠影线框材质
  const bandBranchMaterial = new THREE.LineBasicMaterial({
    color: 0x3d74e0,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  })
  let bandBranchGroup = null

  let band = null
  let bandReady = false
  // 环体载入后的头两帧用来预编译两套着色器（透明 / 不透明），见 frame()
  let bandPrewarm = 2
  const bandAnchors = [new THREE.Object3D(), new THREE.Object3D()]

  const loader = new GLTFLoader()
  loader.load(`${import.meta.env.BASE_URL}assets/neon-zero.glb`, (gltf) => {
    if (disposed) return
    band = gltf.scene
    band.traverse((o) => {
      if (!o.isMesh) return
      o.material = bandMaterial
      o.material.side = THREE.DoubleSide
      // topology overlay: decimated feature edges only — reads as machined contour
      if (!params.has('nowire')) {
        const edgeGeo = new THREE.EdgesGeometry(o.geometry, 22)
        const wire = new THREE.LineSegments(edgeGeo, bandWireMaterial)
        wire.renderOrder = 3
        o.add(wire)

        const xrayWire = new THREE.LineSegments(
          new THREE.WireframeGeometry(o.geometry),
          bandXrayMaterial
        )
        xrayWire.renderOrder = 4
        o.add(xrayWire)

        if (!bandBranchGroup) {
          bandBranchGroup = new THREE.Group()
          bandGroup.add(bandBranchGroup)
        }
        const branchEcho = new THREE.LineSegments(edgeGeo, bandBranchMaterial)
        branchEcho.scale.setScalar(1.045)
        branchEcho.rotation.set(0.08, -0.14, 0.05)
        branchEcho.renderOrder = 2
        bandBranchGroup.add(branchEcho)
      }
    })

    const box = new THREE.Box3().setFromObject(band)
    const size = box.getSize(new THREE.Vector3())
    const center = box.getCenter(new THREE.Vector3())
    band.position.sub(center)
    const maxDim = Math.max(size.x, size.y, size.z)
    band.scale.setScalar(36 / maxDim)
    box.setFromObject(band)
    box.getCenter(center)
    band.position.sub(center)
    bandGroup.add(band)

    // annotation anchors in band space — freely orbiting in 3D with the Möbius band as originally designed
    const r = maxDim * (36 / maxDim) * 0.5
    bandAnchors[0].position.set(-r * 0.9, r * 0.52, 0)
    bandAnchors[1].position.set(r * 0.78, -r * 0.5, 0)
    bandGroup.add(bandAnchors[0], bandAnchors[1])

    bandReady = true
    canvas.classList.add('is-ready')
    document.documentElement.classList.add('gl-ready')
    resolveReady({ status: 'ready' })
    opts.onReady?.()
  }, (e) => {
    if (disposed || !e?.total) return
    opts.onProgress?.(e.loaded / e.total)
  }, (err) => {
    if (disposed) return
    console.error('[neon-zero] band failed', err)
    document.documentElement.classList.add('gl-failed')
    resolveReady({ status: 'fallback', error: err })
    opts.onFail?.()
  })

  /* ── gearbox ── */
  const gearbox = createGearbox({ envMap: envTex })
  gearbox.group.visible = false
  gearbox.group.rotation.set(0.42, -0.5, 0)
  scene.add(gearbox.group)
  // 真实 3D 齿轮特征锚点：外齿圈顶缘、行星轮销孔中心、中心太阳轮基准孔
  const gearAnchors = [new THREE.Object3D(), new THREE.Object3D(), new THREE.Object3D()]
  gearAnchors[0].position.set(18, 21, 0)
  gearAnchors[1].position.set(14, 2, 4)
  gearAnchors[2].position.set(4, -18, -2)
  gearbox.group.add(gearAnchors[0], gearAnchors[1], gearAnchors[2])

  /* ── generated part ── */
  const partGroup = new THREE.Group()
  partGroup.visible = false
  scene.add(partGroup)

  const clipPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 1000)
  const partMaterial = new THREE.MeshPhysicalMaterial({
    color: 0xc9d6d2,
    metalness: 0.88,
    roughness: 0.16,
    envMap: envTex,
    envMapIntensity: 1.45,
    clearcoat: 0.92,
    clearcoatRoughness: 0.08,
    transparent: true,
    opacity: 0,
    clippingPlanes: [clipPlane],
  })
  const partEdgeMaterial = new THREE.LineBasicMaterial({ color: 0x00754e, transparent: true, opacity: 0, depthWrite: false })
  const partFeatureMaterial = new THREE.LineBasicMaterial({ color: 0x19d79c, transparent: true, opacity: 0, depthTest: false })
  const solidGroup = new THREE.Group()
  const edgeGroup = new THREE.Group()
  const featureGroup = new THREE.Group()
  partGroup.add(solidGroup, edgeGroup, featureGroup)

  let parameters = { ...DEFAULT_PARAMETERS }
  let kind = 'flange'

  function clearGroup(root) {
    root.traverse((o) => o.geometry?.dispose())
    root.clear()
  }

  function rebuildPart() {
    clearGroup(solidGroup)
    clearGroup(edgeGroup)
    clearGroup(featureGroup)
    const generated = createPartGeometry(kind, parameters)
    for (const { geometry } of generated.parts) {
      solidGroup.add(new THREE.Mesh(geometry, partMaterial))
      edgeGroup.add(new THREE.LineSegments(new THREE.EdgesGeometry(geometry, 20), partEdgeMaterial))
    }
    for (const f of generated.features) {
      const verts = []
      for (let i = 0; i <= 56; i++) {
        const a = (i / 56) * Math.PI * 2
        verts.push(f.x + Math.cos(a) * f.radius, f.y + Math.sin(a) * f.radius, f.z)
      }
      const geo = new THREE.BufferGeometry()
      geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3))
      featureGroup.add(new THREE.Line(geo, partFeatureMaterial))
    }
  }
  rebuildPart()

  /* part point cloud */
  const CLOUD = lowPower ? 900 : 2000
  const cloudPositions = new Float32Array(CLOUD * 3)
  const cloudTargets = new Float32Array(CLOUD * 3)
  const cloudSeeds = new Float32Array(CLOUD)
  function sampleCloud() {
    const generated = createPartGeometry(kind, parameters)
    const pts = samplePartPoints(generated.parts, CLOUD)
    cloudTargets.set(pts)
    for (let i = 0; i < CLOUD; i++) {
      if (!cloudSeeds[i]) cloudSeeds[i] = Math.random()
      // start scattered on a large shell, spiral toward the part
      const a = cloudSeeds[i] * Math.PI * 2
      const rr = 42 + cloudSeeds[i] * 30
      const y = (Math.random() - 0.5) * 40
      cloudPositions[i * 3] = Math.cos(a) * rr
      cloudPositions[i * 3 + 1] = y
      cloudPositions[i * 3 + 2] = Math.sin(a) * rr * 0.7
    }
  }
  sampleCloud()

  const cloudGeo = new THREE.BufferGeometry()
  cloudGeo.setAttribute('position', new THREE.BufferAttribute(cloudPositions, 3).setUsage(THREE.DynamicDrawUsage))
  cloudGeo.setAttribute('aSeed', new THREE.BufferAttribute(new Float32Array(CLOUD).map(() => Math.random()), 1))
  const cloudMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    uniforms: { uOpacity: { value: 0 }, uPixelRatio: { value: renderer.getPixelRatio() }, uTime: { value: 0 } },
    vertexShader: /* glsl */ `
      attribute float aSeed;
      uniform float uPixelRatio;
      varying float vA;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = (0.8 + aSeed * 1.6) * uPixelRatio * (46.0 / -mv.z);
        vA = 0.25 + aSeed * 0.6;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      varying float vA;
      void main() {
        float m = smoothstep(0.5, 0.05, length(gl_PointCoord - 0.5));
        vec3 col = mix(vec3(0.0, 0.55, 0.38), vec3(0.1, 0.78, 0.62), vA);
        gl_FragColor = vec4(col, m * vA * uOpacity);
      }
    `,
  })
  const cloud = new THREE.Points(cloudGeo, cloudMat)
  cloud.frustumCulled = false
  partGroup.add(cloud)

  /* ── views ── */
  const VIEWS = {
    hero: {
      cam: [0, 0.5, 98], look: [0, -0.4, 0],
      band: [15.5, -0.6, 0], bandScale: 0.96, bandRot: [0.78, -0.5], bandAlpha: 1,
      gridY: 0,
    },
    system: {
      cam: [0, 4, 104], look: [0, 6, 0],
      band: [-16, 10, -14], bandScale: 0.86, bandRot: [0.5, 0.5], bandAlpha: 0.34,
      gridY: 0,
    },
    teardown: {
      cam: [0, 1.5, 78], look: [0, 0, 0],
      band: [12.5, -0.6, 0], bandScale: 0.85, bandRot: [0.2, -0.4], bandAlpha: 0,
      gridY: 0,
    },
    generate: {
      cam: [0, 2, 74], look: [0, -0.5, 0],
      band: [0, 0, -20], bandScale: 0.8, bandRot: [0.2, -0.4], bandAlpha: 0,
      gridY: 0,
    },
    matrix: {
      cam: [0, 1, 108], look: [0, 3, 0],
      band: [20, 6, -24], bandScale: 1.08, bandRot: [0.55, 0.3], bandAlpha: 0.36,
      gridY: 0,
    },
    roadmap: {
      cam: [0, 3, 110], look: [0, 2, 0],
      band: [-20, 9, -26], bandScale: 1.05, bandRot: [0.45, -0.45], bandAlpha: 0.2,
      gridY: 0,
    },
    field: {
      cam: [0, 2, 108], look: [0, 0, 0],
      band: [-22, -4, -20], bandScale: 0.95, bandRot: [0.4, 0.6], bandAlpha: 0.18,
      gridY: 0,
    },
    about: {
      cam: [0, 1, 116], look: [0, 6, 0],
      band: [24, 12, -24], bandScale: 1.1, bandRot: [0.6, -0.3], bandAlpha: 0.1,
      gridY: 0,
    },
    contact: {
      cam: [0, 0, 120], look: [0, 0, 0],
      band: [26, -8, -26], bandScale: 1.0, bandRot: [0.5, 0.4], bandAlpha: 0.13,
      gridY: 0,
    },
  }

  let view = VIEWS.hero
  const rig = {
    cam: new THREE.Vector3(...VIEWS.hero.cam),
    look: new THREE.Vector3(...VIEWS.hero.look),
    band: new THREE.Vector3(...VIEWS.hero.band),
    bandScale: 1,
    bandAlpha: 1,
    bandRotX: 0.26,
    bandRotY: -0.5,
    partPresence: 0,
  }
  const target = {
    cam: new THREE.Vector3(...VIEWS.hero.cam),
    look: new THREE.Vector3(...VIEWS.hero.look),
    band: new THREE.Vector3(...VIEWS.hero.band),
    bandScale: 1,
    bandAlpha: 1,
    bandRotX: 0.26,
    bandRotY: -0.5,
    partPresence: 0,
  }

  function setView(name) {
    const v = VIEWS[name]
    if (!v || disposed) return
    view = v
    target.cam.set(...v.cam)
    target.look.set(...v.look)
    target.band.set(...v.band)
    target.bandScale = v.bandScale
    target.bandAlpha = v.bandAlpha
    target.bandRotX = v.bandRot[0]
    target.bandRotY = v.bandRot[1]
  }

  /* ── interaction ── */
  const pointer = { x: 0, y: 0, tx: 0, ty: 0, active: 0, tActive: 0, px: -9999, py: -9999, tpx: -9999, tpy: -9999 }
  const raycaster = new THREE.Raycaster()
  const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 20)
  const floorHit = new THREE.Vector3(0, -20, -34)
  const floorTarget = new THREE.Vector2(0, -34)
  const ndcPointer = new THREE.Vector2(0, 0)
  function onPointerMove(e) {
    if (disposed) return
    pointer.tx = (e.clientX / window.innerWidth) * 2 - 1
    pointer.ty = (e.clientY / window.innerHeight) * 2 - 1
    pointer.tpx = e.clientX
    pointer.tpy = e.clientY
    pointer.tActive = 1
  }
  function onPointerLeave() {
    pointer.tActive = 0
  }
  window.addEventListener('pointermove', onPointerMove, { passive: true })
  document.addEventListener('pointerleave', onPointerLeave, { passive: true })

  function resize() {
    if (disposed) return
    const w = canvas.clientWidth || window.innerWidth
    const h = canvas.clientHeight || window.innerHeight
    const curDpr = Math.min(window.devicePixelRatio || 1, lowPower ? 1.25 : 2)
    renderer.setPixelRatio(curDpr)
    renderer.setSize(w, h, false)
    if (composer) {
      composer.setPixelRatio(curDpr)
      composer.setSize(w, h)
    }
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    dust.material.uniforms.uPixelRatio.value = renderer.getPixelRatio()
    if (gradePass) gradePass.uniforms.uResolution.value.set(w * renderer.getPixelRatio(), h * renderer.getPixelRatio())
  }
  const resizeObserver = new ResizeObserver(resize)
  resizeObserver.observe(canvas)
  window.addEventListener('resize', resize)
  resize()

  /* ── state ── */
  let teardownP = 0
  let generateP = 1
  let partBuildAnim = 1
  let matrixCardIdx = 0
  let matrixWireExtra = 0
  let matrixBranchAlpha = 0
  // 环体在 02 概念演示里的存在感：仅在 teardown 视图 STAGE 01 出场，随后散成点云
  let filmBand = 0
  // 正文压过环体时（03 产品正文）整体压暗，保证文字可读
  let bandDim = 1
  let time = 0
  let running = false
  let raf = 0
  let last = performance.now()
  let intersecting = true
  let visible = true

  const still = params.has('still')
  let stillFrames = 0
  function frame() {
    if (!running || disposed) return
    if (!still) {
      raf = requestAnimationFrame(frame)
    } else if (bandReady) {
      stillFrames += 1
      if (stillFrames > 8) { stop(); return }
      raf = requestAnimationFrame(frame)
    } else {
      raf = requestAnimationFrame(frame)
    }
    if (!visible) { last = performance.now(); return }

    const now = performance.now()
    const dt = Math.min((now - last) / 1000, 0.05)
    last = now
    time += dt

    // smooth the rig
    const k = (reduced || still) ? 1 : 1 - Math.exp(-dt * 3.0)
    rig.cam.lerp(target.cam, k)
    rig.look.lerp(target.look, k)
    rig.band.lerp(target.band, k)
    rig.bandScale = lerp(rig.bandScale, target.bandScale, k)
    rig.bandAlpha = lerp(rig.bandAlpha, target.bandAlpha, k)
    rig.bandRotX = lerp(rig.bandRotX, target.bandRotX, k)
    rig.bandRotY = lerp(rig.bandRotY, target.bandRotY, k)
    rig.partPresence = lerp(rig.partPresence, target.partPresence, (reduced || still) ? 1 : 1 - Math.exp(-dt * 6.0))
    if (partBuildAnim < 1) {
      partBuildAnim = Math.min(1, partBuildAnim + dt * (reduced ? 4 : 0.92))
      generateP = partBuildAnim
    }
    const filmTarget = view === VIEWS.teardown ? 0.88 * (1 - smooth(teardownP, 0.1, 0.2)) : 0
    filmBand = lerp(filmBand, filmTarget, k)
    const bandAlpha = Math.max(rig.bandAlpha * bandDim, filmBand) * (1 - rig.partPresence)

    pointer.x += (pointer.tx - pointer.x) * Math.min(1, dt * 2.4)
    pointer.y += (pointer.ty - pointer.y) * Math.min(1, dt * 2.4)
    pointer.active += (pointer.tActive - pointer.active) * Math.min(1, dt * 4.5)
    if (pointer.px < -1000) {
      pointer.px = pointer.tpx
      pointer.py = pointer.tpy
    } else {
      pointer.px += (pointer.tpx - pointer.px) * Math.min(1, dt * 14)
      pointer.py += (pointer.tpy - pointer.py) * Math.min(1, dt * 14)
    }
    const pr = renderer.getPixelRatio()
    const viewH = canvas.clientHeight || window.innerHeight
    bandLensPos.value.set(pointer.px * pr, (viewH - pointer.py) * pr)
    bandLensRadius.value = 132 * pr
    bandLensStrength.value = reduced ? 0 : smooth(bandAlpha, 0.65, 0.98) * pointer.active

    camera.position.copy(rig.cam)
    if (!reduced) {
      camera.position.x += pointer.x * 3.2
      camera.position.y += -pointer.y * 1.8
    }
    camera.lookAt(rig.look)

    // band: exact camera-frustum positioning so right-half 3D stage centers at ~70%vw across both split-screen and widescreen
    const heroWeight = smooth(bandAlpha, 0.55, 1)
    const t = reduced ? 0 : time
    bandShaderTime.value = t
    const clampedAspect = THREE.MathUtils.clamp(camera.aspect, 0.95, 1.85)
    let bandWorldX = rig.band.x
    let bandDynamicScale = rig.bandScale
    if (view === VIEWS.hero) {
      bandWorldX = 12.6 * clampedAspect
      bandDynamicScale = rig.bandScale * THREE.MathUtils.clamp(camera.aspect / 1.45, 0.78, 1.02)
    } else if (view === VIEWS.teardown) {
      bandWorldX = 9.8 * clampedAspect
      bandDynamicScale = rig.bandScale * THREE.MathUtils.clamp(camera.aspect / 1.45, 0.8, 1.0)
    }
    bandGroup.position.set(bandWorldX, rig.band.y, rig.band.z)
    bandGroup.scale.setScalar(bandDynamicScale)
    bandGroup.rotation.x = rig.bandRotX + (reduced ? 0 : pointer.y * 0.1)
    bandGroup.rotation.y = rig.bandRotY + (reduced ? 0 : t * 0.08 + pointer.x * 0.16)
    bandGroup.rotation.z = reduced ? 0 : Math.sin(t * 0.14) * 0.05

    const bandOpacity = bandAlpha * (bandReady ? 1 : 0)
    // 预编译：transparent 参与着色器宏（OPAQUE 会把 alpha 锁成 1），运行时翻转必须重新取程序，
    // 否则环体淡出后仍按不透明输出，会在拆解 / 生成 / 产品线场景里留下黑色剪影。
    // 载入后的头两帧依次用「透明 / 不透明」各画一次且不写颜色，两套程序都在 boot 屏后面编译掉，之后切换不再卡顿。
    const warming = bandReady && bandPrewarm > 0
    if (warming) bandPrewarm -= 1
    // 完全淡出后直接停画，opacity≈0 的环体不再进透明队列
    bandGroup.visible = bandOpacity > 0.004 || warming
    bandMaterial.colorWrite = !warming
    bandMaterial.opacity = bandOpacity
    const bandTransparent = warming ? bandPrewarm === 1 : bandOpacity < 0.985
    if (bandMaterial.transparent !== bandTransparent) {
      bandMaterial.transparent = bandTransparent
      bandMaterial.needsUpdate = true
    }
    const isMatrix = view === VIEWS.matrix
    const wantExtraWire = isMatrix && matrixCardIdx === 0 ? 0.28 : (isMatrix && matrixCardIdx === 2 ? 0.16 : 0)
    const wantBranch = isMatrix && matrixCardIdx === 3 ? 0.42 : 0
    matrixWireExtra = lerp(matrixWireExtra, wantExtraWire * bandDim, k)
    matrixBranchAlpha = lerp(matrixBranchAlpha, wantBranch * bandDim, k)

    bandMaterial.depthWrite = bandOpacity > 0.985
    bandWireMaterial.opacity = bandAlpha * (0.18 + heroWeight * 0.48 + (isMatrix ? 0.42 : 0))
    bandXrayMaterial.uniforms.uExtraWire.value = matrixWireExtra
    bandBranchMaterial.opacity = matrixBranchAlpha
    if (bandBranchGroup) bandBranchGroup.visible = matrixBranchAlpha > 0.005
    bandMaterial.emissive.setRGB(0.0, 0.08, 0.05)
    bandMaterial.emissiveIntensity = bandAlpha * heroWeight * 0.14

    // gearbox choreography
    const td = teardownP
    const gearboxVisible = td > 0.001 && td < 0.999
    gearbox.group.visible = gearboxVisible
    if (gearboxVisible) {
      gearbox.update(dt, {
        assemble: smooth(td, 0.04, 0.32),
        cloudLevel: smooth(td, 0.01, 0.1) * (1 - smooth(td, 0.34, 0.46)),
        reveal: smooth(td, 0.26, 0.44),
        explode: smooth(td, 0.42, 0.56) * (1 - smooth(td, 0.72, 0.82)),
        cad: smooth(td, 0.6, 0.74),
        printed: smooth(td, 0.8, 0.9),
        spin: smooth(td, 0.86, 0.94),
      })
      const gearAspect = THREE.MathUtils.clamp(camera.aspect, 0.95, 1.85)
      const gearScale = lerp(0.38, 0.47, smooth(td, 0.2, 0.55)) * THREE.MathUtils.clamp(camera.aspect / 1.45, 0.82, 1.02)
      gearbox.group.scale.setScalar(gearScale)
      gearbox.group.position.set(9.8 * gearAspect, -0.6, 0)
    }

    // part choreography (02 实时意图生成微沙盒)
    const gp = generateP
    const presence = rig.partPresence
    const partVisible = gp > 0.001 && presence > 0.002
    partGroup.visible = partVisible
    if (partVisible) {
      const partAspect = THREE.MathUtils.clamp(camera.aspect, 0.95, 1.85)
      partGroup.scale.setScalar(0.64 * THREE.MathUtils.clamp(camera.aspect / 1.45, 0.82, 1.04))
      partGroup.rotation.y = reduced ? 0.46 : 0.46 + t * 0.26 + pointer.x * 0.14
      partGroup.rotation.x = -0.34 + (reduced ? 0 : pointer.y * 0.08)
      partGroup.position.set(window.innerWidth > 900 ? 10.2 * partAspect : 0, window.innerWidth > 900 ? -0.4 : -6, 0)
      const assemble = smooth(gp, 0, 0.55)
      const print = smooth(gp, 0.1, 0.84)
      clipPlane.constant = lerp(-28, 28, print)

      partMaterial.opacity = smooth(gp, 0.3, 0.62) * presence
      partMaterial.depthWrite = partMaterial.opacity > 0.95
      partEdgeMaterial.opacity = smooth(gp, 0.22, 0.56) * 0.68 * presence
      partFeatureMaterial.opacity = smooth(gp, 0.58, 0.82) * 0.92 * presence
      solidGroup.visible = partMaterial.opacity > 0.002
      edgeGroup.visible = partEdgeMaterial.opacity > 0.002
      featureGroup.visible = partFeatureMaterial.opacity > 0.002

      cloudMat.uniforms.uOpacity.value = (1 - smooth(gp, 0.4, 0.75)) * 0.9 * presence
      cloudMat.uniforms.uTime.value = t
      cloud.visible = cloudMat.uniforms.uOpacity.value > 0.002
      if (cloud.visible) {
        const attr = cloudGeo.attributes.position
        const arr = attr.array
        const swirl = (1 - assemble) * 0.6
        for (let i = 0; i < CLOUD; i++) {
          const j = i * 3
          const s = cloudSeeds[i]
          const a = swirl * (1 + s * 1.4)
          const ca = Math.cos(a), sa = Math.sin(a)
          const x0 = cloudPositions[j], y0 = cloudPositions[j + 1], z0 = cloudPositions[j + 2]
          arr[j] = lerp(x0 * ca - y0 * sa, cloudTargets[j], assemble)
          arr[j + 1] = lerp(x0 * sa + y0 * ca, cloudTargets[j + 1], assemble)
          arr[j + 2] = lerp(z0, cloudTargets[j + 2], assemble)
        }
        attr.needsUpdate = true
        cloud.rotation.y = reduced ? 0 : t * 0.08
      }
    }

    // background
    grid.material.uniforms.uFade.value = 0.9
    if (pointer.active > 0.005) {
      ndcPointer.set(pointer.x, -pointer.y)
      raycaster.setFromCamera(ndcPointer, camera)
      if (raycaster.ray.intersectPlane(floorPlane, floorHit)) {
        floorTarget.set(
          THREE.MathUtils.clamp(floorHit.x, -160, 160),
          THREE.MathUtils.clamp(floorHit.z, -220, 40)
        )
      }
    }
    grid.material.uniforms.uPointerWorld.value.lerp(floorTarget, Math.min(1, dt * 6))
    grid.material.uniforms.uPointerStrength.value = reduced ? 0 : pointer.active * 0.95
    techRings.rotation.z = reduced ? 0 : t * 0.02
    if (presence > 0.3) {
      const pAspect = THREE.MathUtils.clamp(camera.aspect, 0.95, 1.85)
      techRings.position.set(window.innerWidth > 900 ? 10.2 * pAspect : 0, -0.4, -14)
    } else if (view === VIEWS.teardown) {
      const gAspect = THREE.MathUtils.clamp(camera.aspect, 0.95, 1.85)
      techRings.position.set(9.8 * gAspect, -0.6, -16)
    } else {
      techRings.position.set(bandGroup.position.x * 0.45, rig.look.y * 0.5, -18)
    }
    const teardownBackdrop = smooth(teardownP, 0.001, 0.06) * (1 - smooth(teardownP, 0.94, 1))
    techRings.visible = bandAlpha > 0.08 || teardownBackdrop > 0.01 || presence > 0.05

    dust.material.uniforms.uTime.value = t
    dust.material.uniforms.uOpacity.value = 0.3 + bandAlpha * 0.35

    if (gradePass) {
      gradePass.uniforms.uTime.value = t
      gradePass.uniforms.uAberration.value = 0.18 + heroWeight * 0.08
    }

    if (composer) composer.render(dt)
    else renderer.render(scene, camera)
  }

  function start() {
    if (running || disposed) return
    running = true
    last = performance.now()
    frame()
  }
  function stop() {
    running = false
    cancelAnimationFrame(raf)
    raf = 0
  }

  const io = new IntersectionObserver(([entry]) => {
    intersecting = entry.isIntersecting
    visible = intersecting && !document.hidden
    last = performance.now()
  }, { threshold: 0 })
  io.observe(canvas)

  document.addEventListener('visibilitychange', () => {
    visible = intersecting && !document.hidden
    last = performance.now()
  })
  motionQuery.addEventListener('change', (e) => { reduced = e.matches })

  start()

  const ndc = new THREE.Vector3()
  function projectAnchors() {
    if (disposed || !band) return null
    return bandAnchors.map((a) => {
      a.getWorldPosition(ndc)
      ndc.project(camera)
      return {
        x: (ndc.x * 0.5 + 0.5) * window.innerWidth,
        y: (-ndc.y * 0.5 + 0.5) * window.innerHeight,
        visible: ndc.z < 1 && rig.bandAlpha > 0.5,
      }
    })
  }
  function projectGearAnchors() {
    if (disposed || !gearbox.group.visible) return null
    gearbox.group.getWorldPosition(ndc)
    ndc.project(camera)
    return {
      x: (ndc.x * 0.5 + 0.5) * window.innerWidth,
      y: (-ndc.y * 0.5 + 0.5) * window.innerHeight,
      visible: ndc.z < 1,
    }
  }
  function getBandTelemetry() {
    const degY = (((bandGroup.rotation.y * 180) / Math.PI) % 360 + 360) % 360
    const kappa = (0.042 + Math.sin(bandGroup.rotation.y) * 0.006).toFixed(3)
    return {
      degY: degY.toFixed(1),
      kappa,
      tilt: ((bandGroup.rotation.x * 180) / Math.PI).toFixed(1),
    }
  }

  function replayPartBuild() {
    partBuildAnim = reduced ? 1 : 0.02
    generateP = partBuildAnim
  }

  function setParameters(value = {}, optsArg = {}) {
    if (disposed) return { ...parameters }
    const nextKind = value.kind === 'bracket' || value.kind === 'flange' ? value.kind : kind
    const next = normalizeParameters(value, parameters)
    if (nextKind !== kind || next.size !== parameters.size || next.holes !== parameters.holes) {
      kind = nextKind
      parameters = next
      rebuildPart()
      sampleCloud()
      if (optsArg.animate !== false) replayPartBuild()
    } else if (optsArg.replay) {
      replayPartBuild()
    }
    return { kind, parameters: { ...parameters } }
  }

  /* 中文数字 → 数值：一二…九、十、十二、二十三 */
  const CN_DIGITS = { 零: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 }
  function cnNumber(text) {
    let total = 0
    let digit = 0
    for (const ch of text) {
      if (ch === '十') { total += (digit || 1) * 10; digit = 0 }
      else if (CN_DIGITS[ch] !== undefined) digit = CN_DIGITS[ch]
      else return NaN
    }
    return total + digit
  }

  function setIntent(text = '') {
    if (disposed) return null
    const intent = String(text).slice(0, 300)
    const nextKind = /bracket|支架|角码|角铁/i.test(intent) ? 'bracket' : 'flange'
    const holes = intent.match(/(\d+)\s*(?:个)?\s*(?:孔|holes?)/i)
    const cnHoles = holes ? null : intent.match(/([零一二两三四五六七八九十]+)\s*(?:个)?\s*孔/)
    const holeCount = holes?.[1] ?? (cnHoles ? cnNumber(cnHoles[1]) : undefined)
    const size = intent.match(/(?:直径|外径|尺寸|diameter|size|ø|φ)\s*[:：=]?\s*(\d+(?:\.\d+)?)/i) || intent.match(/(\d+(?:\.\d+)?)\s*(?:mm|毫米)/i)
    const next = normalizeParameters({ size: size?.[1], holes: holeCount }, parameters)
    const changed = nextKind !== kind || next.size !== parameters.size || next.holes !== parameters.holes
    kind = nextKind
    parameters = next
    if (changed) {
      rebuildPart()
      sampleCloud()
    }
    replayPartBuild()
    return { kind, parameters: { ...parameters } }
  }

  function setMatrixFocus(cardIndex = 0, progress = 0) {
    if (disposed) return
    matrixCardIdx = cardIndex
    if (view === VIEWS.matrix) {
      const poses = [
        { pos: [19, 5, -22], rot: [0.62, 0.25], scale: 1.06 },
        { pos: [16, 4, -24], rot: [0.35, 0.85], scale: 1.02 },
        { pos: [21, 7, -20], rot: [0.85, 1.35], scale: 1.1 },
        { pos: [18, 5, -22], rot: [0.48, 1.9], scale: 1.08 },
        { pos: [22, 8, -26], rot: [0.7, 2.45], scale: 1.14 },
      ]
      const p = poses[Math.max(0, Math.min(poses.length - 1, cardIndex))] || poses[0]
      target.band.set(...p.pos)
      target.bandRotX = p.rot[0]
      target.bandRotY = p.rot[1] + progress * 0.35
      target.bandScale = p.scale
    }
  }

  const api = {
    ready,
    setView,
    pose(name, p = 0.5) {
      if (!VIEWS[name]) return
      setView(name)
      if (name === 'teardown') teardownP = p
      if (name === 'generate') generateP = p
      rig.partPresence = target.partPresence = name === 'generate' ? 1 : 0
    },
    setTeardown(v) { if (!disposed && Number.isFinite(v)) teardownP = THREE.MathUtils.clamp(v, 0, 1) },
    setBandDim(v) { if (!disposed && Number.isFinite(v)) bandDim = THREE.MathUtils.clamp(v, 0, 1) },
    setGenerate(v) { if (!disposed && Number.isFinite(v)) generateP = THREE.MathUtils.clamp(v, 0, 1) },
    setGeneratePresence(v) { if (!disposed && Number.isFinite(v)) target.partPresence = THREE.MathUtils.clamp(v, 0, 1) },
    setMatrixFocus,
    replayPartBuild,
    setParameters,
    setIntent,
    projectAnchors,
    projectGearAnchors,
    getBandTelemetry,
    get bandReady() { return bandReady },
    get parameters() { return { ...parameters } },
    get kind() { return kind },
    start,
    stop,
    resize,
    dispose() {
      if (disposed) return
      disposed = true
      stop()
      window.removeEventListener('pointermove', onPointerMove)
      document.removeEventListener('pointerleave', onPointerLeave)
      window.removeEventListener('resize', resize)
      io.disconnect()
      resizeObserver.disconnect()
      scene.traverse((o) => {
        o.geometry?.dispose()
        const mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : []
        mats.forEach((m) => m.dispose())
      })
      envTex.dispose()
      composer?.dispose()
      renderer.dispose()
    },
  }
  if (params.has('debug')) {
    window.__nz = { scene, camera, renderer, gearbox, bandGroup, partGroup, api }
  }
  return api
}
