const SVG_NS = 'http://www.w3.org/2000/svg'

function svgNode(tag, attributes = {}, text) {
  const node = document.createElementNS(SVG_NS, tag)
  Object.entries(attributes).forEach(([name, value]) => node.setAttribute(name, String(value)))
  if (text !== undefined) node.textContent = text
  return node
}

function circlePath(cx, cy, radius) {
  const r = Number(radius.toFixed(3))
  return `M ${cx - r} ${cy} a ${r} ${r} 0 1 0 ${r * 2} 0 a ${r} ${r} 0 1 0 ${-r * 2} 0`
}

/**
 * Build a deterministic flange drawing. No geometry service or remote data is used.
 *
 * @param {{ holes?: number, previousHoles?: number|null, mode?: 'outline'|'solid'|'reason'|'action', label?: string }} options
 * @returns {SVGSVGElement}
 */
export function createFlangeSvg({ holes = 8, previousHoles = null, mode = 'solid', label = '法兰盘参数示意' } = {}) {
  const count = Math.max(1, Math.round(Number(holes) || 4))
  const previous = previousHoles === null ? null : Math.max(1, Math.round(Number(previousHoles) || 4))
  const viewMode = ['outline', 'solid', 'reason', 'action'].includes(mode) ? mode : 'solid'
  const cx = 158
  const cy = 150
  const outerRadius = 82
  const boreRadius = 16.4
  const pitchRadius = 54.7
  const holeRadius = 6.8
  const angleStep = 360 / count

  const svg = svgNode('svg', {
    class: `flange-svg flange-svg--${viewMode}`,
    viewBox: '0 0 380 300',
    role: 'img',
    'aria-label': `${label}：外径 120 毫米，中心孔 24 毫米，分布圆 80 毫米，${count} 个直径 10 毫米螺栓孔`,
    'data-flange-holes': count,
  })
  if (previous !== null) svg.dataset.previousHoles = String(previous)

  svg.append(
    svgNode('title', {}, label),
    svgNode('desc', {}, `外径 Ø120，中心孔 Ø24，螺栓孔分布圆 Ø80，${count} × Ø10，孔间角 ${angleStep}°。`),
  )

  const construction = svgNode('g', { class: 'flange-svg__construction', 'aria-hidden': 'true' })
  construction.append(
    svgNode('line', { x1: cx - outerRadius - 12, y1: cy, x2: cx + outerRadius + 12, y2: cy }),
    svgNode('line', { x1: cx, y1: cy - outerRadius - 10, x2: cx, y2: cy + outerRadius + 10 }),
    svgNode('circle', { class: 'flange-svg__pitch', cx, cy, r: pitchRadius }),
  )
  svg.append(construction)

  const holePositions = (holeCount) => Array.from({ length: holeCount }, (_, index) => {
    const angle = -Math.PI / 2 + index * Math.PI * 2 / holeCount
    return {
      x: cx + Math.cos(angle) * pitchRadius,
      y: cy + Math.sin(angle) * pitchRadius,
    }
  })

  const currentHoles = holePositions(count)
  const platePath = [circlePath(cx, cy, outerRadius), circlePath(cx, cy, boreRadius)]
    .concat(currentHoles.map(({ x, y }) => circlePath(x, y, holeRadius)))
    .join(' ')
  svg.append(svgNode('path', {
    class: 'flange-svg__plate',
    d: platePath,
    'fill-rule': 'evenodd',
  }))

  if (previous !== null) {
    const ghost = svgNode('g', { class: 'flange-svg__ghost', 'data-ghost-holes': previous, 'aria-hidden': 'true' })
    holePositions(previous).forEach(({ x, y }) => {
      ghost.append(svgNode('circle', { cx: x, cy: y, r: holeRadius + 2.2 }))
    })
    svg.append(ghost)
  }

  const edges = svgNode('g', { class: 'flange-svg__edges', 'aria-hidden': 'true' })
  edges.append(
    svgNode('circle', { class: 'flange-svg__outer', cx, cy, r: outerRadius }),
    svgNode('circle', { class: 'flange-svg__bore', cx, cy, r: boreRadius }),
  )
  const holeGroup = svgNode('g', { class: 'flange-svg__holes', 'data-bolt-holes': count })
  currentHoles.forEach(({ x, y }, index) => {
    const hole = svgNode('circle', { cx: x, cy: y, r: holeRadius, 'data-bolt-hole': index + 1 })
    holeGroup.append(hole)
    if (viewMode === 'reason') {
      holeGroup.append(svgNode('circle', { class: 'flange-svg__hole-marker', cx: x, cy: y, r: holeRadius + 4 }))
    }
  })
  edges.append(holeGroup)
  svg.append(edges)

  const dimensions = svgNode('g', { class: 'flange-svg__dimensions', 'aria-hidden': 'true' })
  dimensions.append(
    svgNode('line', { x1: cx - outerRadius, y1: 34, x2: cx + outerRadius, y2: 34 }),
    svgNode('line', { x1: cx - outerRadius, y1: 29, x2: cx - outerRadius, y2: 62 }),
    svgNode('line', { x1: cx + outerRadius, y1: 29, x2: cx + outerRadius, y2: 62 }),
    svgNode('line', { x1: cx - outerRadius - 4, y1: 29, x2: cx - outerRadius - 4, y2: 39 }),
    svgNode('line', { x1: cx + outerRadius + 4, y1: 29, x2: cx + outerRadius + 4, y2: 39 }),
    svgNode('text', { x: cx, y: 25, 'text-anchor': 'middle', 'data-dimension': 'outer' }, 'Ø120'),
  )

  const pitchPoint = currentHoles[Math.min(1, currentHoles.length - 1)]
  dimensions.append(
    svgNode('path', { d: `M ${pitchPoint.x} ${pitchPoint.y} L 267 68 L 282 68` }),
    svgNode('text', { x: 286, y: 71, 'data-dimension': 'pitch' }, 'PCD Ø80'),
    svgNode('path', { d: `M ${cx + boreRadius} ${cy} L 270 225 L 285 225` }),
    svgNode('text', { x: 289, y: 229, 'data-dimension': 'bore' }, 'Ø24'),
    svgNode('path', { d: `M ${currentHoles[0].x} ${currentHoles[0].y} L 268 143 L 283 143` }),
    svgNode('text', { x: 287, y: 146, 'data-dimension': 'holes' }, `${count} × Ø10`),
    svgNode('text', { class: 'flange-svg__angle', x: cx, y: 275, 'text-anchor': 'middle', 'data-dimension': 'angle' }, `ARRAY / ${angleStep}°`),
  )
  if (viewMode === 'reason') {
    dimensions.append(
      svgNode('text', { class: 'flange-svg__feature', x: 286, y: 166 }, 'F03 / 孔阵列'),
      svgNode('text', { class: 'flange-svg__review', x: 286, y: 184 }, '△ 人工复核'),
    )
  }
  if (previous !== null) {
    dimensions.append(svgNode('text', {
      class: 'flange-svg__difference',
      x: cx,
      y: 292,
      'text-anchor': 'middle',
      'data-dimension': 'difference',
    }, `N ${previous} → ${count} / 其余尺寸不变`))
  }
  svg.append(dimensions)

  return svg
}

/** Enhance every spectrum panel in place; safe to call more than once. */
export function initSpectrumStory() {
  const panels = Array.from(document.querySelectorAll('[data-spectrum-panel]'))
  if (!panels.length || panels[0].dataset.spectrumStoryReady === 'true') return

  const drawings = {
    perception: { mode: 'outline', holes: 8, label: '感知阶段的法兰盘轮廓与意图尺寸' },
    reasoning: { mode: 'reason', holes: 8, label: '推理阶段的法兰盘孔阵列与约束标记' },
    action: { mode: 'action', holes: 8, previousHoles: 4, label: '执行阶段由四孔修改为八孔的法兰盘对比' },
  }

  panels.forEach((panel) => {
    const target = panel.querySelector('[data-spectrum-visual]')
    const config = drawings[panel.dataset.spectrumPanel]
    if (target && config) target.replaceChildren(createFlangeSvg(config))
    panel.classList.add('has-flange')
  })
  panels[0].dataset.spectrumStoryReady = 'true'

  // On desktop the pinned horizontal scrub owns the active stage: main.js drives
  // it from scroll progress, so exactly one panel is lit. Intersection would
  // light two at once, because the panels are narrower than the viewport.
  if (window.matchMedia('(min-width: 861px) and (prefers-reduced-motion: no-preference)').matches) return

  if (!('IntersectionObserver' in window)) {
    panels.forEach((panel) => panel.classList.add('is-active'))
    return
  }

  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => entry.target.classList.toggle('is-active', entry.isIntersecting))
  }, { threshold: 0.35, rootMargin: '0px -6% 0px -6%' })
  panels.forEach((panel) => observer.observe(panel))
}
