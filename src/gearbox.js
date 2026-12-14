/* =========================================================
   NEON ZERO — procedural planetary gearbox
   真实齿数配比的单级行星齿轮减速器。
   Z_sun 12 · Z_planet 18 ×3 · Z_ring 48
   配比校验：(Z_sun + Z_ring) / 3 = 20，整数 → 三颗行星轮可均布啮合
   ========================================================= */

import * as THREE from 'three'

const MODULE = 1
const Z_SUN = 12
const Z_PLANET = 18
const N_PLANETS = 3
const Z_RING = Z_SUN + 2 * Z_PLANET // 48
const WIDTH = 4.2
const ADD = MODULE
const DED = 1.25 * MODULE

const pitchR = (z) => (MODULE * z) / 2
const CENTER_DIST = pitchR(Z_SUN) + pitchR(Z_PLANET) // 15

function polar(a, r) {
  return new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r)
}

/* 梯形齿廓：分度圆上齿厚占半个齿距，齿顶收窄、齿根放宽。
   不是渐开线，但齿数、中心距、顶隙全部按真实配比给出，
   所以啮合关系在视觉上是成立的。 */
function toothedPoints(z, internal = false) {
  const r = pitchR(z)
  const rTip = internal ? r - ADD : r + ADD
  const rRoot = internal ? r + DED : r - DED
  const step = (Math.PI * 2) / z
  const halfRoot = (step / 4) * 1.3
  const halfTip = (step / 4) * 0.66
  const pts = []
  for (let i = 0; i < z; i++) {
    const a = i * step
    pts.push(polar(a - halfRoot, rRoot))
    pts.push(polar(a - halfTip, rTip))
    pts.push(polar(a + halfTip, rTip))
    pts.push(polar(a + halfRoot, rRoot))
  }
  return pts
}

function bore(shape, r) {
  const p = new THREE.Path()
  p.absarc(0, 0, r, 0, Math.PI * 2, true)
  shape.holes.push(p)
}

function extrude(shape, depth = WIDTH) {
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.1,
    bevelSize: 0.1,
    bevelSegments: 1,
    curveSegments: 4,
  })
  geo.translate(0, 0, -depth / 2)
  geo.computeVertexNormals()
  return geo
}

function sunGeometry() {
  const s = new THREE.Shape(toothedPoints(Z_SUN))
  bore(s, 2.4)
  return extrude(s)
}

function planetGeometry() {
  const s = new THREE.Shape(toothedPoints(Z_PLANET))
  bore(s, 1.5)
  return extrude(s, WIDTH * 0.92)
}

function ringGeometry() {
  const s = new THREE.Shape()
  s.absarc(0, 0, 28, 0, Math.PI * 2, false)
  s.holes.push(new THREE.Path(toothedPoints(Z_RING, true)))
  return extrude(s)
}

function carrierGeometry() {
  const s = new THREE.Shape()
  s.absarc(0, 0, 16.5, 0, Math.PI * 2, false)
  bore(s, 3.4)
  for (let i = 0; i < N_PLANETS; i++) {
    const a = (i / N_PLANETS) * Math.PI * 2 + Math.PI / 2
    const h = new THREE.Path()
    h.absarc(Math.cos(a) * CENTER_DIST, Math.sin(a) * CENTER_DIST, 1.6, 0, Math.PI * 2, true)
    s.holes.push(h)
  }
  return extrude(s, WIDTH * 0.55)
}

function flangeGeometry() {
  const s = new THREE.Shape()
  s.absarc(0, 0, 12, 0, Math.PI * 2, false)
  bore(s, 3.2)
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2
    const h = new THREE.Path()
    h.absarc(Math.cos(a) * 9.2, Math.sin(a) * 9.2, 0.9, 0, Math.PI * 2, true)
    s.holes.push(h)
  }
  return extrude(s, WIDTH * 0.4)
}

export function createGearbox({ envMap } = {}) {
  const root = new THREE.Group()
  // 外径约 30 个模型单位；放大到几乎占满画面，镜像 Active Theory 那种「物体即画面」的构图
  root.scale.setScalar(0.42)

  const geometries = []
  const materials = []
  const edges = []

  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x87928e,
    metalness: 0.35,
    roughness: 0.46,
    envMap: envMap || null,
    // 环境球里有一条霓虹长灯带，强度太高会把零件染绿
    envMapIntensity: 0.9,
    transparent: true,
    opacity: 0,
  })
  const edgeMat = new THREE.LineBasicMaterial({
    color: 0x00875a,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  })
  const cutMat = new THREE.MeshStandardMaterial({
    color: 0x7c8884,
    metalness: 0.3,
    roughness: 0.55,
    envMap: envMap || null,
    envMapIntensity: 0.7,
    transparent: true,
    opacity: 0,
  })
  materials.push(bodyMat, edgeMat, cutMat)

  // 概要：装配位置与爆炸位置（沿齿轮轴 Z）
  const PARTS = [
    { key: 'shaft', geo: () => new THREE.CylinderGeometry(3, 3, 26, 32), rot: 'x', z: -9, ez: -30 },
    { key: 'sun', geo: sunGeometry, z: 0, ez: -14 },
    { key: 'ring', geo: ringGeometry, z: 0, ez: 14 },
    { key: 'carrier', geo: carrierGeometry, z: 3.4, ez: 3 },
    { key: 'flange', geo: flangeGeometry, z: 7.2, ez: 24 },
    { key: 'housing', geo: () => new THREE.CylinderGeometry(29.8, 29.8, 15, 72, 1, true), rot: 'x', z: -7, ez: 34, shell: true },
  ]

  const registry = new Map()

  for (const spec of PARTS) {
    const geo = spec.geo()
    if (spec.rot === 'x') geo.rotateX(Math.PI / 2)
    geometries.push(geo)
    const mesh = new THREE.Mesh(geo, spec.shell ? cutMat : bodyMat)
    mesh.position.z = spec.z
    root.add(mesh)
    const eg = new THREE.EdgesGeometry(geo, 26)
    geometries.push(eg)
    const line = new THREE.LineSegments(eg, edgeMat)
    line.position.z = spec.z
    root.add(line)
    edges.push(line)
    registry.set(spec.key, { mesh, line, z: spec.z, ez: spec.ez })
  }

  // 行星轮 + 销轴，装在一个随行星架一起公转的分组里
  const orbit = new THREE.Group()
  orbit.position.z = 0
  root.add(orbit)

  const planets = []
  const planetGeo = planetGeometry()
  geometries.push(planetGeo)
  const pinGeo = new THREE.CylinderGeometry(1.35, 1.35, WIDTH * 1.9, 20)
  pinGeo.rotateX(Math.PI / 2)
  geometries.push(pinGeo)

  for (let i = 0; i < N_PLANETS; i++) {
    const a = (i / N_PLANETS) * Math.PI * 2 + Math.PI / 2
    const px = Math.cos(a) * CENTER_DIST
    const py = Math.sin(a) * CENTER_DIST

    const pm = new THREE.Mesh(planetGeo, bodyMat)
    const pe = new THREE.LineSegments(new THREE.EdgesGeometry(planetGeo, 26), edgeMat)
    geometries.push(pe.geometry)
    const pin = new THREE.Mesh(pinGeo, bodyMat)
    const pinE = new THREE.LineSegments(new THREE.EdgesGeometry(pinGeo, 26), edgeMat)
    geometries.push(pinE.geometry)
    edges.push(pe, pinE)

    const holder = new THREE.Group()
    holder.position.set(px, py, 0)
    holder.add(pm, pe, pin, pinE)
    orbit.add(holder)
    planets.push({ holder, mesh: pm, edge: pe })
  }

  let sunAngle = 0
  let carrierAngle = 0
  let planetAngle = 0
  const ratio = Z_SUN / Z_PLANET // 行星轮 / 太阳轮 = -0.667
  const carrierRatio = Z_SUN / (Z_SUN + Z_RING) // 0.2

  /* ── 粒子层 ──
     Active Theory 的核心不是「加特效」，是物体由粒子聚成、也可散回粒子。
     这里从所有零件的表面采样一批点，作为「固态」的目标位置；
     起始位置摆成一个莫比乌斯带状的涡旋。滚动时在两者之间插值。 */
  const CLOUD_COUNT = 4200
  const cloudStart = new Float32Array(CLOUD_COUNT * 3)
  const cloudEnd = new Float32Array(CLOUD_COUNT * 3)
  const cloudPos = new Float32Array(CLOUD_COUNT * 3)

  const surfaceVerts = []
  for (const g of geometries) {
    const attr = g.attributes && g.attributes.position
    if (!attr) continue
    for (let i = 0; i < attr.count; i += 2) {
      surfaceVerts.push(attr.getX(i), attr.getY(i), attr.getZ(i))
    }
  }

  for (let i = 0; i < CLOUD_COUNT; i++) {
    // 目标：零件表面
    const n = surfaceVerts.length / 3
    if (n > 0) {
      const k = (Math.random() * n) | 0
      cloudEnd[i * 3] = surfaceVerts[k * 3] * 1.02
      cloudEnd[i * 3 + 1] = surfaceVerts[k * 3 + 1] * 1.02
      cloudEnd[i * 3 + 2] = surfaceVerts[k * 3 + 2] * 1.02
    }
    // 起点：沿一个扭转的环带铺开，近似莫比乌斯带的走向
    const t = Math.random() * Math.PI * 2
    const u = (Math.random() - 0.5) * 2
    const R = 16
    const w = 4.5
    const half = t / 2
    const cx = Math.cos(t) * R
    const cy = Math.sin(t) * R
    const nx = Math.cos(half) * Math.cos(t)
    const ny = Math.cos(half) * Math.sin(t)
    const nz = Math.sin(half)
    cloudStart[i * 3] = cx + nx * u * w
    cloudStart[i * 3 + 1] = cy + ny * u * w
    cloudStart[i * 3 + 2] = nz * u * w * 1.6
    cloudPos[i * 3] = cloudStart[i * 3]
    cloudPos[i * 3 + 1] = cloudStart[i * 3 + 1]
    cloudPos[i * 3 + 2] = cloudStart[i * 3 + 2]
  }

  const cloudGeo = new THREE.BufferGeometry()
  cloudGeo.setAttribute('position', new THREE.BufferAttribute(cloudPos, 3))
  const cloudMat = new THREE.PointsMaterial({
    color: 0x0aa574,
    size: 0.5,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.NormalBlending,
  })
  const cloud = new THREE.Points(cloudGeo, cloudMat)
  cloud.frustumCulled = false
  root.add(cloud)
  materials.push(cloudMat)

  let cloudSpin = 0

  /* state 全部是 0..1，由滚动直接给 */
  function update(dt, state) {
    const { reveal = 0, explode = 0, cad = 0, printed = 0, spin = 0, assemble = 0, cloudLevel = 0 } = state || {}

    bodyMat.opacity = reveal
    cutMat.opacity = reveal * 0.55
    edgeMat.opacity = reveal * (0.3 + cad * 0.6)
    const printedMix = printed > 0.5 ? 1 : 0
    bodyMat.color.setHex(printedMix ? 0x7f8b87 : 0x87928e)
    bodyMat.metalness = 0.35 - printed * 0.3 - cad * 0.2
    bodyMat.roughness = 0.46 + printed * 0.38 + cad * 0.2
    bodyMat.envMapIntensity = 0.9 - printed * 0.6

    cloudMat.opacity = cloudLevel * 0.9
    if (cloudLevel > 0.001) {
      cloudSpin += dt * (0.25 + explode * 0.5)
      const attr = cloudGeo.attributes.position
      const arr = attr.array
      const swirl = Math.sin(cloudSpin) * (1 - assemble) * 2.4
      for (let i = 0; i < CLOUD_COUNT; i++) {
        const j = i * 3
        const x = cloudStart[j] + (cloudEnd[j] - cloudStart[j]) * assemble
        const y = cloudStart[j + 1] + (cloudEnd[j + 1] - cloudStart[j + 1]) * assemble
        const z = cloudStart[j + 2] + (cloudEnd[j + 2] - cloudStart[j + 2]) * assemble
        // 组装完成前绕着轴轻微涡旋，散开时向外推
        const a = swirl * (0.4 + (i % 7) * 0.1)
        const ca = Math.cos(a)
        const sa = Math.sin(a)
        arr[j] = x * ca - y * sa
        arr[j + 1] = x * sa + y * ca
        arr[j + 2] = z + explode * ((i % 11) - 5) * 0.8
      }
      attr.needsUpdate = true
    }

    // 拆解：每个零件沿轴移到自己的爆炸位置
    for (const spec of registry.values()) {
      const z = spec.z + (spec.ez - spec.z) * explode
      spec.mesh.position.z = z
      spec.line.position.z = z
    }
    orbit.position.z = 0 + 2 * explode

    // 装配后齿轮真的按传动比转动（阶段3起微幅啮合，阶段4全速运转）
    const activeSpin = Math.max(spin, reveal > 0.35 ? 0.14 * (1 - explode * 0.4) : 0)
    if (activeSpin > 0.001) {
      sunAngle += dt * activeSpin * 2.2
      carrierAngle += dt * activeSpin * 2.2 * carrierRatio
      planetAngle -= dt * activeSpin * 2.2 * ratio
    }
    // 工程约束阶段（cad）边缘线脉冲高亮，强化 CAD 校验感
    edgeMat.color.setHex(0x00875a).lerp(new THREE.Color(0x19d79c), cad * 0.35)
    registry.get('sun').mesh.rotation.z = sunAngle
    registry.get('sun').line.rotation.z = sunAngle
    orbit.rotation.z = carrierAngle
    for (const p of planets) {
      p.mesh.rotation.z = planetAngle
      p.edge.rotation.z = planetAngle
    }

    root.visible = reveal > 0.002 || cloudLevel > 0.002
  }

  function dispose() {
    for (const g of geometries) g.dispose()
    cloudGeo.dispose()
    for (const m of materials) m.dispose()
  }

  return { group: root, update, dispose, toothCounts: { sun: Z_SUN, planet: Z_PLANET, ring: Z_RING } }
}
