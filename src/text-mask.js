/**
 * NEON ZERO — text avoidance mask
 *
 * A low-resolution map of every text line on the page, in document space.
 * The backdrop ring samples it and fades out wherever copy sits, so a bright
 * 3D object can stay behind the content without ever hurting legibility.
 * Built lazily and only when layout changes — never per frame.
 */

import * as THREE from 'three'

const TEXEL = 6     // CSS px per mask texel
const PAD = 9       // CSS px of clearance kept around every text line
const SOFT = 13     // CSS px of falloff beyond that clearance
const MAX_SIZE = 4096
// pinned or fixed layers move independently of the document: the mask cannot follow them
const EXCLUDE = '.hero, .spectrum, .site-nav, .mobile-menu, .loader, .toast, .gl-backdrop, script, style, noscript, template, [aria-hidden="true"]'

export function createTextMask() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 2
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, 2, 2)

  const texture = new THREE.CanvasTexture(canvas)
  texture.generateMipmaps = false
  texture.minFilter = THREE.LinearFilter
  texture.magFilter = THREE.LinearFilter
  texture.colorSpace = THREE.NoColorSpace

  const state = { docH: 1, dirty: true, timer: 0, lines: 0 }
  const root = document.documentElement
  const canBlur = typeof ctx.filter === 'string'

  function collect() {
    const rects = []
    const sx = window.scrollX
    const sy = window.scrollY
    const range = document.createRange()
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!node.nodeValue || !node.nodeValue.trim()) continue
      const el = node.parentElement
      if (!el || el.closest(EXCLUDE)) continue
      range.selectNodeContents(node)
      const list = range.getClientRects()
      for (let i = 0; i < list.length; i++) {
        const r = list[i]
        if (r.width < 1 || r.height < 1) continue
        rects.push(r.left + sx, r.top + sy, r.width, r.height)
      }
    }
    document.querySelectorAll('input, textarea, select').forEach((el) => {
      if (el.closest(EXCLUDE)) return
      const r = el.getBoundingClientRect()
      if (r.width > 0 && r.height > 0) rects.push(r.left + sx, r.top + sy, r.width, r.height)
    })
    return rects
  }

  function build() {
    state.timer = 0
    const docW = Math.max(1, root.clientWidth)
    const docH = Math.max(1, root.scrollHeight)
    const texel = Math.max(TEXEL, docH / MAX_SIZE, docW / MAX_SIZE)
    const w = Math.max(2, Math.ceil(docW / texel))
    const h = Math.max(2, Math.ceil(docH / texel))

    // Measure with scroll-scrubbed transforms neutralised, so the mask lands
    // where the copy rests in the document, not where a tween has it right now.
    root.classList.add('nz-measuring')
    const rects = collect()
    root.classList.remove('nz-measuring')

    canvas.width = w
    canvas.height = h
    ctx.fillStyle = '#000'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#fff'
    if (canBlur) ctx.filter = `blur(${Math.max(1, SOFT / texel).toFixed(2)}px)`
    for (let i = 0; i < rects.length; i += 4) {
      ctx.fillRect(
        (rects[i] - PAD) / texel,
        (rects[i + 1] - PAD) / texel,
        (rects[i + 2] + PAD * 2) / texel,
        (rects[i + 3] + PAD * 2) / texel,
      )
    }
    if (canBlur) ctx.filter = 'none'

    // the canvas changed size: immutable GL storage cannot be redefined in place
    texture.dispose()
    texture.needsUpdate = true
    state.docH = docH
    state.lines = rects.length / 4
    state.dirty = false
  }

  return {
    texture,
    get docHeight() { return state.docH },
    get lines() { return state.lines },
    /** Call while the ring is in backdrop mode: builds once, then just tracks scroll. */
    sync(scrollY) {
      if (state.dirty) {
        window.clearTimeout(state.timer)
        build()
      }
      return { scrollY, docH: state.docH }
    },
    /** Layout changed (resize, pin refresh, fonts, an expanded card). */
    schedule(delay = 180) {
      state.dirty = true
      if (state.timer) return
      state.timer = window.setTimeout(build, delay)
    },
    dispose() {
      window.clearTimeout(state.timer)
      texture.dispose()
    },
  }
}
