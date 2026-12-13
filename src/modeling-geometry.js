import * as THREE from 'three'

// Deterministic frontend illustration, not CAD/B-rep or an AI inference service.
export const DEFAULT_PARAMETERS = Object.freeze({ size: 100, holes: 6 })
export function normalizeParameters(input = {}, previous = DEFAULT_PARAMETERS) {
  const number = (value, fallback) => value !== '' && value != null && Number.isFinite(Number(value)) ? Number(value) : fallback
  return {
    size: THREE.MathUtils.clamp(number(input.size, previous.size), 60, 180),
    holes: Math.round(THREE.MathUtils.clamp(number(input.holes, previous.holes), 3, 12)),
  }
}

function circle(x, y, radius) {
  const p = new THREE.Path()
  p.absarc(x, y, radius, 0, Math.PI * 2, true)
  return p
}
function extrude(shape, depth) {
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth, bevelEnabled: true, bevelSegments: 2, steps: 1,
    bevelSize: 0.14, bevelThickness: 0.14, curveSegments: 48,
  })
  geometry.computeBoundingBox()
  geometry.computeBoundingSphere()
  return geometry
}

/** All geometries returned are newly owned by the caller. Units are illustrative mm / 4. */
export function createPartGeometry(kind = 'flange', input = DEFAULT_PARAMETERS) {
  const parameters = normalizeParameters(input)
  const r = parameters.size / 8
  const depth = 2.3
  const parts = []
  const features = []
  if (kind === 'bracket') {
    const plate = new THREE.Shape()
    plate.moveTo(-r, -r * 0.62)
    plate.lineTo(r, -r * 0.62)
    plate.lineTo(r, r * 0.62)
    plate.lineTo(-r, r * 0.62)
    plate.closePath()
    // Actual through holes along the mounting plate, not painted circles.
    for (let i = 0; i < parameters.holes; i++) {
      const x = -r * 0.76 + i * r * 1.52 / (parameters.holes - 1)
      plate.holes.push(circle(x, 0, Math.min(0.72, r / parameters.holes * 0.38)))
      features.push({ x, y: 0, z: depth + 0.18, radius: Math.min(0.72, r / parameters.holes * 0.38), name: `mount-${i + 1}` })
    }
    parts.push({ name: 'mounting-plate', geometry: extrude(plate, depth) })
    const upright = new THREE.BoxGeometry(r * 2, depth, r * 0.9)
    upright.translate(0, -r * 0.62 + depth / 2, r * 0.45 + depth)
    parts.push({ name: 'upright', geometry: upright })
    // Two triangular strengthening webs.
    for (const x of [-r * 0.74, r * 0.74]) {
      const web = new THREE.Shape()
      web.moveTo(-r * 0.62 + depth, depth)
      web.lineTo(-r * 0.18, depth)
      web.lineTo(-r * 0.62 + depth, depth + r * 0.76)
      web.closePath()
      const g = extrude(web, 0.7)
      // Shape XY -> YZ, extrusion Z -> X.
      g.applyMatrix4(new THREE.Matrix4().set(0, 0, 1, x, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1))
      parts.push({ name: 'reinforcement-web', geometry: g })
    }
  } else {
    const plate = new THREE.Shape()
    plate.absarc(0, 0, r, 0, Math.PI * 2, false)
    plate.holes.push(circle(0, 0, r * 0.36))
    for (let i = 0; i < parameters.holes; i++) {
      const angle = i / parameters.holes * Math.PI * 2
      const x = Math.cos(angle) * r * 0.73
      const y = Math.sin(angle) * r * 0.73
      const radius = r * 0.075
      plate.holes.push(circle(x, y, radius))
      features.push({ x, y, z: depth + 0.18, radius, name: `bolt-${i + 1}` })
    }
    parts.push({ name: 'flange-body', geometry: extrude(plate, depth) })
    const hub = new THREE.Shape()
    hub.absarc(0, 0, r * 0.49, 0, Math.PI * 2, false)
    hub.holes.push(circle(0, 0, r * 0.36))
    const hubGeometry = extrude(hub, 2.6)
    hubGeometry.translate(0, 0, depth)
    parts.push({ name: 'raised-hub', geometry: hubGeometry })
    features.push({ x: 0, y: 0, z: depth + 2.8, radius: r * 0.36, name: 'central-bore' })
  }
  const bounds = new THREE.Box3()
  for (const { geometry } of parts) {
    geometry.computeBoundingBox()
    bounds.union(geometry.boundingBox)
  }
  const center = bounds.getCenter(new THREE.Vector3())
  for (const { geometry } of parts) geometry.translate(-center.x, -center.y, -center.z)
  for (const feature of features) { feature.x -= center.x; feature.y -= center.y; feature.z -= center.z }
  return { kind, parameters, parts, features }
}

// Fixed cardinality allows reversible, allocation-free point-cloud interpolation.
export function samplePartPoints(parts, count = 1200) {
  const result = new Float32Array(count * 3)
  const vertices = parts.map(({ geometry }) => geometry.getAttribute('position'))
  if (!vertices.length) return result
  const total = vertices.reduce((sum, a) => sum + a.count, 0)
  for (let i = 0; i < count; i++) {
    let index = Math.floor(i * total / count)
    let attribute = vertices[0]
    for (const a of vertices) {
      attribute = a
      if (index < a.count) break
      index -= a.count
    }
    result[i * 3] = attribute.getX(index)
    result[i * 3 + 1] = attribute.getY(index)
    result[i * 3 + 2] = attribute.getZ(index)
  }
  return result
}
