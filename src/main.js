/* =========================================================================
   NEON ZERO — main entry
   Lenis smooth scroll · GSAP ScrollTrigger choreography · hero 3D
   ========================================================================= */

import Lenis from 'lenis'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'

gsap.registerPlugin(ScrollTrigger)

const html = document.documentElement
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
if (reduceMotion) html.classList.add('no-motion')

const $ = (sel, root = document) => root.querySelector(sel)
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel))

/* ─────────────────────────────  smooth scroll  ───────────────────────────── */

const lenis = new Lenis({
  duration: 1.15,
  easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
  smoothWheel: !reduceMotion,
  wheelMultiplier: 0.92,
  touchMultiplier: 1.5,
})

lenis.on('scroll', () => ScrollTrigger.update())
lenis.on('scroll', ({ velocity }) => scene?.setVelocity(velocity))
gsap.ticker.add((time) => lenis.raf(time * 1000))
gsap.ticker.lagSmoothing(0)

/* ─────────────────────────────  toast  ───────────────────────────── */

const toastEl = $('#toast')
let toastTimer = null
function toast(message, ms = 2600) {
  if (!toastEl) return
  toastEl.textContent = message
  toastEl.classList.add('is-visible')
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => toastEl.classList.remove('is-visible'), ms)
}

/* ─────────────────────────────  anchor links  ───────────────────────────── */

const navHeight = () => parseInt(getComputedStyle(html).getPropertyValue('--nav-h')) || 76

function scrollToTarget(target, { duration = 1.3, focusTarget = target } = {}) {
  const el = typeof target === 'string' ? document.querySelector(target) : target
  const focusEl = typeof focusTarget === 'string' ? document.querySelector(focusTarget) : focusTarget
  if (!el) return

  if (focusEl && focusEl.tabIndex < 0 && !focusEl.hasAttribute('tabindex')) {
    focusEl.setAttribute('tabindex', '-1')
  }

  lenis.scrollTo(el, {
    offset: -navHeight() + 1,
    duration: reduceMotion ? 0 : duration,
    immediate: reduceMotion,
    onComplete: () => focusEl?.focus({ preventScroll: true }),
  })
}

// native drags (links, images) cancel pointer events mid-gesture
document.addEventListener('dragstart', (e) => {
  if (!e.target.closest?.('input, textarea')) e.preventDefault()
})

document.addEventListener('click', (e) => {
  const link = e.target.closest('a[href^="#"]')
  if (!link) return
  const hash = link.getAttribute('href')
  if (!hash || hash === '#') return
  const target = document.querySelector(hash)
  if (!target) return
  e.preventDefault()
  closeMenu()
  scrollToTarget(target)
  history.replaceState(null, '', hash)
})

/* ─────────────────────────────  loader + hero intro  ───────────────────────────── */

const loader = $('#loader')
const loaderBar = $('#loaderBar')
const loaderStatus = $('#loaderStatus')

const STATUS = [
  '正在校准边界 · CALIBRATING BOUNDARY',
  '加载光谱 · LOADING SPECTRUM',
  '对齐零点 · ALIGNING ZERO POINT',
]
let statusIndex = 0
const statusTimer = setInterval(() => {
  statusIndex = (statusIndex + 1) % STATUS.length
  if (loaderStatus) loaderStatus.textContent = STATUS[statusIndex]
}, 900)

function setLoaderProgress(p) {
  if (!loaderBar) return
  loaderBar.style.transform = `scaleX(${Math.max(0.02, Math.min(1, p))})`
}

let introPlayed = false

function playIntro() {
  if (introPlayed) return
  introPlayed = true

  const lines = $$('.hero__line > span')
  // the ∞ mark is a fraction of the line's height: it needs a larger offset to clear the mask
  const marks = $$('.hero__inf')
  const content = $$('.hero__content [data-reveal]')
  const foot = $$('.scroll-cue, .hero__stats, .hero__hud > span')

  if (reduceMotion) {
    gsap.set([...lines, ...marks, ...content, ...foot], { opacity: 1, y: 0, yPercent: 0 })
    return
  }

  gsap.set(lines, { y: 0, yPercent: 112, opacity: 1 })
  gsap.set(marks, { y: 0, yPercent: 300, opacity: 1 })
  gsap.set(content, { opacity: 0, y: 26 })
  gsap.set(foot, { opacity: 0, y: 14 })

  const tl = gsap.timeline({ defaults: { ease: 'expo.out' } })
  tl.to(lines, { yPercent: 0, duration: 1.5, stagger: 0.1 }, 0.15)
    .to(marks, { yPercent: 0, duration: 1.5 }, 0.25)
    .to(content, { opacity: 1, y: 0, duration: 1.1, stagger: 0.09 }, 0.5)
    .to(foot, { opacity: 1, y: 0, duration: 1.2, stagger: 0.08 }, 0.9)
}

function finishLoader() {
  if (!loader || loader.classList.contains('is-done')) {
    playIntro()
    return
  }
  setLoaderProgress(1)
  clearInterval(statusTimer)
  if (loaderStatus) loaderStatus.textContent = '零点已就绪 · ZERO POINT READY'
  loader.classList.add('is-done')
  loader.setAttribute('aria-hidden', 'true')
  if (loaderBar) loaderBar.style.transform = 'scaleX(1)'
  // Delay the hero text until the ring's punch-through beat (~2.3s into the
  // cinematic intro). Text arriving mid-flight would compete with the band.
  // Without WebGL there is no intro, so play immediately.
  const introDelay = html.classList.contains('is-3d') ? 2300 : (reduceMotion ? 0 : 220)
  setTimeout(playIntro, introDelay)
  ScrollTrigger.refresh()
}

/* ─────────────────────────────  hero 3D  ───────────────────────────── */

const hero = $('.hero')
const canvas = $('#hero-canvas')
const backdrop = $('#glBackdrop')
const stageSlot = $('#heroStageSlot')
let scene = null

/* On narrow screens the ring must not become a site-wide backdrop: it would sit
   on top of the copy. Dock it into the hero's own slot instead, and undo on resize. */
function syncBackdropDocking() {
  if (!backdrop || !stageSlot) return
  const dock = window.innerWidth <= 860
  const parent = dock ? stageSlot : document.body
  if (backdrop.parentElement !== parent) parent.appendChild(backdrop)
  backdrop.classList.toggle('is-docked', dock)
  scene?.resize()
}
syncBackdropDocking()
window.addEventListener('resize', syncBackdropDocking)

if (canvas) {
  const supported = (() => {
    try {
      const c = document.createElement('canvas')
      return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')))
    } catch {
      return false
    }
  })()

  if (supported && !reduceMotion) {
    // three.js is the bulk of the bundle — only fetch it when a scene will render
    import('./scene.js')
      .then(({ createHeroScene }) => {
        try {
          scene = createHeroScene(canvas, {
            onProgress: (p) => setLoaderProgress(0.15 + p * 0.8),
            onReady: () => {
              html.classList.add('is-3d')
              // lift the curtain immediately: the ring's fly-in IS the intro,
              // so the loader must not cover it. finishLoader also fires the
              // hero text intro, which now plays alongside the ring's approach.
              finishLoader()
            },
            onFail: () => {
              html.classList.add('gl-failed')
              html.classList.add('no-3d')
              finishLoader()
            },
          })
          if (window.innerWidth > 860) scene.warmMask()
          initHeroScroll()
          // the hero pin arrives late — re-sort so every pin below it re-measures
          ScrollTrigger.sort()
          ScrollTrigger.refresh()
          if (new URLSearchParams(location.search).has('debug')) {
            window.__scene = scene
            window.__triggers = () => ScrollTrigger.getAll().map((t) => ({
              trigger: t.trigger?.id || t.trigger?.className?.toString().slice(0, 30),
              start: Math.round(t.start), end: Math.round(t.end),
              pin: !!t.pin, progress: +t.progress.toFixed(3),
            }))
          }
          window.addEventListener('pagehide', () => scene?.dispose(), { once: true })
        } catch (err) {
          console.warn('[neon-zero] WebGL init failed', err)
          html.classList.add('no-3d')
          html.classList.add('gl-failed')
          finishLoader()
        }
      })
      .catch((err) => {
        console.warn('[neon-zero] scene chunk failed', err)
        html.classList.add('no-3d')
        html.classList.add('gl-failed')
        finishLoader()
      })
  } else {
    // no WebGL or reduced motion — poster / CSS fallback carries the hero
    html.classList.add('no-3d')
  }
}

// safety net: never trap the page behind the loader
setTimeout(finishLoader, 6000)

/* ─────────────────────────────  hero scroll choreography  ───────────────────────────── */

/* How the backdrop ring reads in each section. Driven by real section triggers,
   so it stays correct at any viewport height or document length. */
const BACKDROP = {
  manifesto:    { glow: 0.62, form: 0, hue: 0.00, depth: 1 },
  capabilities: { glow: 0.42, form: 0, hue: 0.14, depth: 0 },
  spectrum:     { glow: 0.38, form: 1, hue: 0.30, depth: 1 },
  agent:        { glow: 0.50, form: 0, hue: 0.46, depth: 1 },
  scenarios:    { glow: 0.30, form: 0, hue: 0.62, depth: 1 },
  about:        { glow: 0.55, form: 0, hue: 0.78, depth: 1 },
  contact:      { glow: 0.45, form: 0, hue: 0.92, depth: 1 },
}

function initHeroScroll() {
  if (!scene) return
  const mm = gsap.matchMedia()

  // The pin needs a viewport tall enough for the choreography; the retreat into
  // the backdrop only needs a desktop width. They used to share one query, so
  // every laptop window under 780px tall kept the ring in hero pose on top of
  // the copy for the whole page.
  mm.add('(min-width: 861px) and (min-height: 560px)', () => {
    const progressProxy = { p: 0 }

    const heroTl = gsap.timeline({
      scrollTrigger: {
        trigger: '.hero',
        start: 'top top',
        end: () => '+=' + Math.round(window.innerHeight * 1.1),
        refreshPriority: 1, // hero is first in the document but created last
        pin: true,
        pinSpacing: true,
        scrub: 0.7,
        anticipatePin: 1,
        invalidateOnRefresh: true,
      },
    })

    heroTl
      .to(progressProxy, {
        p: 1,
        ease: 'none',
        duration: 1,
        onUpdate: () => scene && scene.setProgress(progressProxy.p),
      }, 0)
      .to('.hero__content', { opacity: 0, y: -64, ease: 'power1.in', duration: 0.6 }, 0)
      .to('.hero__foot, .hero__hud', { opacity: 0, ease: 'none', duration: 0.3 }, 0)
      .to('.hero__vignette', { opacity: 0.55, ease: 'none', duration: 1 }, 0)

    return () => {
      heroTl.scrollTrigger?.kill()
      heroTl.kill()
      scene?.setProgress(0.12)
    }
  })

  mm.add('(max-width: 860px), (max-height: 559px)', () => {
    scene?.setProgress(0.12)
    scene?.setAmbient(0)
  })

  // The ring outlives the hero on desktop: past the pin it becomes the backdrop.
  // Two independent axes — `ambient` for the retreat, the section triggers for
  // which reading the ring takes while it is back there.
  mm.add('(min-width: 861px)', () => {
    const retreat = ScrollTrigger.create({
      trigger: '.hero',
      start: () => 'bottom top+=' + Math.round(window.innerHeight * 0.35),
      end: () => '+=' + Math.round(window.innerHeight * 0.9),
      scrub: 0.8,
      invalidateOnRefresh: true,
      onUpdate: (self) => scene?.setAmbient(self.progress),
      onLeaveBack: () => scene?.setAmbient(0),
    })
    const readings = Object.entries(BACKDROP).map(([id, reading]) => ScrollTrigger.create({
      trigger: '#' + id,
      start: 'top 62%',
      end: 'bottom 62%',
      onEnter: () => scene?.setBackdrop(reading),
      onEnterBack: () => scene?.setBackdrop(reading),
    }))
    return () => { retreat.kill(); readings.forEach((trigger) => trigger.kill()) }
  })
}

/* ─────────────────────────────  reveals  ───────────────────────────── */

function initReveals() {
  // A title reveals line by line (initTitleReveals). When it sits inside a
  // [data-reveal] block, that block would fade it in as a whole and flatten the
  // line reveal — so hand the reveal to the block's other children instead.
  $$('[data-reveal]').filter((el) => !el.closest('.hero')).forEach((el) => {
    const title = $('.section-title', el)
    if (!title) return
    el.removeAttribute('data-reveal')
    Array.from(el.children).forEach((child) => {
      if (child === title) return
      if (child.contains(title)) {
        Array.from(child.children).forEach((grand) => {
          if (grand !== title && !grand.contains(title)) grand.setAttribute('data-reveal', '')
        })
      } else child.setAttribute('data-reveal', '')
    })
  })

  const targets = $$('[data-reveal]').filter((el) => !el.closest('.hero'))
  if (!targets.length) return

  if (reduceMotion) {
    targets.forEach((el) => el.classList.add('is-in'))
    return
  }

  const io = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return
      const el = entry.target
      const siblings = Array.from(el.parentElement?.children || [])
      const idx = Math.max(0, siblings.indexOf(el))
      el.style.transitionDelay = `${Math.min(idx * 75, 320)}ms`
      el.classList.add('is-in')
      io.unobserve(el)
    })
  }, { rootMargin: '0px 0px -12% 0px', threshold: 0.08 })

  targets.forEach((el) => io.observe(el))
}

/* ─────────────────────────────  title lines + index decode  ───────────────────────────── */

const SCRAMBLE_POOL = 'ABCDEFGHJKLMNPQRSTUVWXYZ0123456789/·'

function scrambleText(node, duration = 720) {
  const target = node.nodeValue
  if (!target || !target.trim()) return
  const start = performance.now()
  const tick = (now) => {
    const t = Math.min(1, (now - start) / duration)
    const settled = Math.floor(t * target.length)
    let out = target.slice(0, settled)
    for (let i = settled; i < target.length; i++) {
      out += target[i] === ' ' ? ' ' : SCRAMBLE_POOL[Math.floor(Math.random() * SCRAMBLE_POOL.length)]
    }
    node.nodeValue = out
    if (t < 1) requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
}

// Wrap each <br>-separated line of a title in a mask so it can rise from below.
function splitTitleLines(title) {
  const original = Array.from(title.childNodes)
  const masks = []
  let current = []
  const flush = () => {
    if (!current.length) return
    const mask = document.createElement('span')
    mask.className = 'title-line'
    const inner = document.createElement('span')
    inner.className = 'title-line__inner'
    current.forEach((node) => inner.append(node))
    mask.append(inner)
    masks.push(mask)
    current = []
  }
  original.forEach((node) => {
    if (node.nodeType === Node.ELEMENT_NODE && node.tagName === 'BR') flush()
    else current.push(node)
  })
  flush()
  masks.forEach((mask) => title.append(mask))
  return { original, inners: masks.map((mask) => mask.firstChild) }
}

function initTitleReveals() {
  const titles = $$('.section-title').filter((el) => !el.closest('.hero'))
  if (reduceMotion) return

  if (titles.length) {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return
        io.unobserve(entry.target)
        const title = entry.target
        const { original, inners } = splitTitleLines(title)
        gsap.fromTo(inners, { yPercent: 112 }, {
          yPercent: 0,
          duration: 1.15,
          ease: 'expo.out',
          stagger: 0.09,
          // Put the title's own nodes back, then let the gradient sweep run on
          // plain markup: a sweep over transformed line spans ghosts.
          onComplete: () => {
            title.replaceChildren(...original)
            title.classList.add('is-shining')
            title.addEventListener('animationend', () => title.classList.remove('is-shining'), { once: true })
          },
        })
      })
    }, { rootMargin: '0px 0px -14% 0px', threshold: 0.1 })
    titles.forEach((title) => io.observe(title))
  }

  // section indices decode into place as they enter
  const indices = $$('.section-index').filter((el) => !el.closest('.hero'))
  if (!indices.length) return
  const indexObserver = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return
      indexObserver.unobserve(entry.target)
      const node = Array.from(entry.target.childNodes)
        .find((n) => n.nodeType === Node.TEXT_NODE && n.nodeValue.trim())
      if (node) scrambleText(node)
    })
  }, { rootMargin: '0px 0px -10% 0px', threshold: 0.5 })
  indices.forEach((el) => indexObserver.observe(el))
}

/* ─────────────────────────────  manifesto glyphs  ───────────────────────────── */

function initGlyphs() {
  const glyphs = $$('.glyph')
  if (!glyphs.length) return
  if (reduceMotion) {
    gsap.set(glyphs, { opacity: 1 })
    return
  }
  gsap.timeline({
    scrollTrigger: { trigger: '.manifesto__glyphs', start: 'top 82%', once: true },
  }).fromTo(glyphs, { opacity: 0, yPercent: 18 }, {
    opacity: 1,
    yPercent: 0,
    duration: 1.2,
    ease: 'expo.out',
    stagger: 0.12,
    clearProps: 'transform',
  })
}

/* ─────────────────────────────  spectrum horizontal  ───────────────────────────── */

function initSpectrum() {
  const section = $('.spectrum')
  const stage = $('.spectrum__stage')
  const track = $('#spectrumTrack')
  const bar = $('#spectrumBar')
  const count = $('#spectrumCount')
  if (!section || !stage || !track) return

  const panels = $$('[data-spectrum-panel]')
  const mm = gsap.matchMedia()

  mm.add('(min-width: 861px)', () => {
    if (reduceMotion) return

    const distance = () => Math.max(0, track.scrollWidth - window.innerWidth)

    const st = gsap.to(track, {
      x: () => -distance(),
      ease: 'none',
      scrollTrigger: {
        trigger: section,
        start: 'top top',
        end: () => '+=' + Math.max(distance(), 1),
        // The hero pin is created asynchronously (lazy scene import) and inserts a
        // spacer ABOVE this section. Measure in document order, not creation order,
        // or this start is cached a full hero-height too early.
        refreshPriority: -1,
        pin: stage,
        scrub: 0.85,
        anticipatePin: 1,
        invalidateOnRefresh: true,
        onUpdate(self) {
          if (bar) bar.style.setProperty('--p', String(Math.min(1, self.progress * 1.35)))
          // the stage nearest the focus point (right of centre while the track travels)
          const idx = Math.min(panels.length, Math.round(self.progress * (panels.length - 1)) + 1)
          if (count) count.textContent = `${String(idx).padStart(2, '0')} / ${String(panels.length).padStart(2, '0')}`
          // exactly one stage is lit, and it is the one the counter names
          panels.forEach((panel, i) => panel.classList.toggle('is-active', i === idx - 1))
        },
      },
    })

    return () => {
      st.scrollTrigger?.kill()
      st.kill()
      gsap.set(track, { clearProps: 'transform' })
    }
  })
}

/* ─────────────────────────────  refraction / product matrix  ───────────────────────────── */

function initRefraction() {
  const stage = $('[data-refract]')
  if (!stage) return

  const beams = $$('.refract__beam', stage)
  const node = $('.refract__node', stage)
  const cards = $$('[data-refract-card]', stage)
  const paths = [0, 1, 2, 3, 4].map((i) => document.getElementById(`refractBeam${i}`))
  const hot = document.getElementById('refractHot')
  if (!node || !cards.length || paths.some((p) => !p)) return

  let cache = null
  const state = { p: 0 }
  // pointer deflection — the refraction angle follows the cursor
  const pointer = { x: 0, y: 0 }

  // measure (layout read) and paint (attribute write) are kept apart on purpose:
  // measure only runs on refresh / resize, never inside the scrub loop
  function measure() {
    const box = stage.getBoundingClientRect()
    const nb = node.getBoundingClientRect()
    const px = nb.left - box.left + nb.width / 2
    const py = nb.top - box.top + nb.height / 2
    const ports = cards.map((card) => {
      const port = $('.refract-card__port', card) || card
      const r = port.getBoundingClientRect()
      return { x: r.left - box.left + r.width / 2, y: r.top - box.top + r.height / 2 }
    })
    cache = { px, py, ports, r: nb.width / 2 }
    if (hot) {
      hot.setAttribute('cx', px.toFixed(1))
      hot.setAttribute('cy', py.toFixed(1))
    }
    paint(state.p)
    return cache
  }

  const easeOut = gsap.parseEase('power2.out')

  function paint(p) {
    if (!cache) return
    const { px, py, ports, r } = cache
    const t = easeOut(Math.min(1, Math.max(0, p)))
    const ox = pointer.x * 16
    const oy = pointer.y * 12

    // light enters the ring's outer surface, not its centre
    const inX = px - r * 0.62
    const outX = px + r * 0.62
    paths[0].setAttribute('d', `M0 ${(py + oy * 0.55).toFixed(1)}L${inX.toFixed(1)} ${py.toFixed(1)}`)

    // each spectrum beam leaves the far surface and extends to its port,
    // so "draw on" and "fan out" are the same single motion
    for (let i = 0; i < 4; i++) {
      const port = ports[i]
      const ax = outX + (port.x - outX + ox) * t
      const ay = py + (port.y - py + oy) * t
      paths[i + 1].setAttribute('d', `M${outX.toFixed(1)} ${py.toFixed(1)}L${ax.toFixed(1)} ${ay.toFixed(1)}`)
    }

    cards.forEach((card, i) => {
      const lit = p >= 0.55 + i * 0.08
      if (card.dataset.lit !== String(lit)) card.dataset.lit = String(lit)
    })
  }

  // deterministic progress for screenshots: ?refract=0.6
  const forced = parseFloat(new URLSearchParams(location.search).get('refract'))

  if (reduceMotion || Number.isFinite(forced)) {
    state.p = Number.isFinite(forced) ? Math.min(1, Math.max(0, forced)) : 1
    measure()
  } else {
    measure()
    gsap.to(state, {
      p: 1,
      ease: 'none',
      scrollTrigger: {
        trigger: stage,
        start: 'top 84%',
        end: 'bottom 58%',
        scrub: 0.6,
        invalidateOnRefresh: true,
        onRefresh: measure,
        onToggle: () => measure(),
      },
      onUpdate: () => paint(state.p),
    })
  }

  // hover / focus links a card to its own wavelength
  const setActive = (n) => {
    if (n) stage.dataset.active = String(n)
    else stage.dataset.active = ''
  }

  function setCardOpen(card, open) {
    card.classList.toggle('is-open', open)
    const toggle = $('.refract-card__toggle', card)
    const detail = $('.refract-card__detail', card)
    const title = $('.refract-card__title', card)?.textContent.trim() || '产品线'

    toggle?.setAttribute('aria-expanded', String(open))
    toggle?.querySelector('.sr-only')?.replaceChildren(`${open ? '收起' : '展开'} ${title}详情`)
    if (detail) {
      detail.toggleAttribute('inert', !open)
      detail.setAttribute('aria-hidden', String(!open))
    }
  }

  cards.forEach((card, i) => {
    card.addEventListener('pointerenter', () => setActive(i + 1))
    card.addEventListener('focusin', () => setActive(i + 1))

    const toggle = $('.refract-card__toggle', card)
    if (!toggle) return
    toggle.addEventListener('click', () => {
      setCardOpen(card, !card.classList.contains('is-open'))
      measure()
    })

    $('.refract-card__contact', card)?.addEventListener('click', () => {
      const message = $('#fMessage')
      if (!message) return
      const title = $('.refract-card__title', card)?.textContent.trim()
      if (!title) return

      const existing = message.value.trimEnd()
      const prefix = `【${title}】`
      message.value = existing ? `${existing}\n${prefix}` : prefix
      message.dispatchEvent(new Event('input', { bubbles: true }))
      scrollToTarget('#contact', { focusTarget: message })
    })
  })

  // the spectrum is the navigation: clicking a beam enters that business line
  function enter(i) {
    const card = cards[i]
    if (!card) return
    cards.forEach((c, j) => setCardOpen(c, j === i))
    measure()
    scrollToTarget(card)
    setActive(i + 1)
  }

  $$('.beam__hit', stage).forEach((hit) => {
    const i = Number(hit.dataset.spectrum) - 1
    hit.addEventListener('pointerenter', () => setActive(i + 1))
    hit.addEventListener('click', () => enter(i))
  })

  // pointer deflection bends the light: the refraction angle follows the cursor
  if (!reduceMotion) {
    stage.addEventListener('pointermove', (e) => {
      const r = stage.getBoundingClientRect()
      pointer.x = ((e.clientX - r.left) / r.width) * 2 - 1
      pointer.y = ((e.clientY - r.top) / r.height) * 2 - 1
      stage.style.setProperty('--px', pointer.x.toFixed(3))
      stage.style.setProperty('--py', pointer.y.toFixed(3))
      paint(state.p)
    })
  }

  stage.addEventListener('pointerleave', () => setActive(null))
  stage.addEventListener('focusout', (e) => {
    if (!stage.contains(e.relatedTarget)) setActive(null)
  })

  stage.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return
    const open = $('.refract-card.is-open', stage)
    if (!open) return
    setCardOpen(open, false)
    $('.refract-card__toggle', open)?.focus()
  })

  // cards change height when they expand — without this the beam lands short
  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(() => measure())
    ro.observe(stage)
    cards.forEach((card) => ro.observe(card))
  }

  if (document.fonts?.ready) document.fonts.ready.then(measure)

  return { measure, paint, beams }
}

/* ─────────────────────────────  pointer glow  ───────────────────────────── */

function initGlow() {
  if (reduceMotion) return
  $$('[data-glow]').forEach((el) => {
    el.addEventListener('pointermove', (e) => {
      const rect = el.getBoundingClientRect()
      el.style.setProperty('--mx', `${((e.clientX - rect.left) / rect.width) * 100}%`)
      el.style.setProperty('--my', `${((e.clientY - rect.top) / rect.height) * 100}%`)
    })
  })
}

/* ─────────────────────────────  magnetic buttons  ───────────────────────────── */

function initMagnetic() {
  if (reduceMotion || window.matchMedia('(hover: none)').matches) return
  const strength = 7

  $$('[data-magnetic]').forEach((el) => {
    let raf = null
    let target = { x: 0, y: 0 }
    let current = { x: 0, y: 0 }

    const loop = () => {
      current.x += (target.x - current.x) * 0.16
      current.y += (target.y - current.y) * 0.16
      el.style.transform = `translate3d(${current.x.toFixed(2)}px, ${current.y.toFixed(2)}px, 0)`
      if (Math.abs(target.x - current.x) > 0.1 || Math.abs(target.y - current.y) > 0.1) {
        raf = requestAnimationFrame(loop)
      } else {
        raf = null
      }
    }

    const kick = () => { if (!raf) raf = requestAnimationFrame(loop) }

    el.addEventListener('pointermove', (e) => {
      const rect = el.getBoundingClientRect()
      target.x = ((e.clientX - rect.left) / rect.width - 0.5) * strength * 2
      target.y = ((e.clientY - rect.top) / rect.height - 0.5) * strength * 2
      kick()
    })

    el.addEventListener('pointerleave', () => {
      target.x = 0
      target.y = 0
      kick()
    })
  })
}

/* ─────────────────────────────  nav  ───────────────────────────── */

const navEl = $('#siteNav')
const mobileMenu = $('#mobileMenu')
const navToggle = $('#navToggle')

function setMenuBackgroundInert(inert) {
  const background = [$('#main'), $('.site-footer')]
  background.forEach((el) => el?.toggleAttribute('inert', inert))
}

function openMenu() {
  if (!mobileMenu || !navToggle || mobileMenu.classList.contains('is-open')) return
  mobileMenu.classList.add('is-open')
  mobileMenu.setAttribute('aria-hidden', 'false')
  navToggle.setAttribute('aria-expanded', 'true')
  navToggle.querySelector('.sr-only')?.replaceChildren('关闭菜单')
  document.body.classList.add('is-locked')
  setMenuBackgroundInert(true)
  lenis.stop()
  // visibility transitions from hidden, and focus() on a hidden link is a silent
  // no-op. Wait for the style to actually flip instead of guessing a delay.
  const firstLink = $('a[href]', mobileMenu)
  let tries = 0
  const focusWhenVisible = () => {
    if (!firstLink || !mobileMenu.classList.contains('is-open')) return
    if (getComputedStyle(firstLink).visibility === 'visible') {
      firstLink.focus({ preventScroll: true })
    } else if (++tries < 90) {
      requestAnimationFrame(focusWhenVisible)
    }
  }
  focusWhenVisible()
}

function closeMenu(forceFocus = false) {
  if (!mobileMenu || !mobileMenu.classList.contains('is-open')) return
  const restoreFocus = forceFocus || mobileMenu.contains(document.activeElement)
  mobileMenu.classList.remove('is-open')
  mobileMenu.setAttribute('aria-hidden', 'true')
  navToggle?.setAttribute('aria-expanded', 'false')
  navToggle?.querySelector('.sr-only')?.replaceChildren('打开菜单')
  document.body.classList.remove('is-locked')
  setMenuBackgroundInert(false)
  lenis.start()
  if (restoreFocus) navToggle?.focus({ preventScroll: true })
}

function initNav() {
  // scrolled state + direction hide
  let lastY = window.scrollY
  lenis.on('scroll', ({ scroll, direction }) => {
    if (!navEl) return
    navEl.classList.toggle('is-scrolled', scroll > 24)
    if (scroll > 320 && direction === 1) navEl.classList.add('is-hidden')
    else if (direction === -1 || scroll < 320) navEl.classList.remove('is-hidden')
    lastY = scroll

    const bar = $('#scrollProgress')
    if (bar) {
      const limit = document.documentElement.scrollHeight - window.innerHeight
      bar.style.transform = `scaleX(${limit > 0 ? Math.min(1, scroll / limit) : 0})`
    }
  })

  // active section
  const links = $$('.nav-link')
  const sections = links
    .map((link) => document.querySelector(link.getAttribute('href')))
    .filter(Boolean)

  if (sections.length) {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return
        links.forEach((link) => {
          const active = link.getAttribute('href') === `#${entry.target.id}`
          link.toggleAttribute('aria-current', active)
          if (active) link.setAttribute('aria-current', 'true')
        })
      })
    }, { rootMargin: '-45% 0px -45% 0px' })
    sections.forEach((s) => io.observe(s))
  }

  // mobile menu
  navToggle?.addEventListener('click', () => {
    if (mobileMenu?.classList.contains('is-open')) closeMenu()
    else openMenu()
  })

  document.addEventListener('keydown', (e) => {
    if (!mobileMenu?.classList.contains('is-open')) return
    if (e.key === 'Escape') {
      e.preventDefault()
      closeMenu(true)
      return
    }
    if (e.key !== 'Tab') return

    const focusable = [navToggle, ...$$('a[href]', mobileMenu)].filter(Boolean)
    const first = focusable[0]
    const last = focusable[focusable.length - 1]
    const active = document.activeElement
    if (!first || !last) return

    if (!focusable.includes(active)) {
      e.preventDefault()
      const next = e.shiftKey ? last : first
      next.focus()
    } else if (e.shiftKey && active === first) {
      e.preventDefault()
      last.focus()
    } else if (!e.shiftKey && active === last) {
      e.preventDefault()
      first.focus()
    }
  })

  window.addEventListener('resize', () => {
    if (window.innerWidth > 860) closeMenu()
  })

  $('#backTop')?.addEventListener('click', () => {
    scrollToTarget($('#top') || document.body, { duration: 1.4 })
  })
}

/* ─────────────────────────────  contact form  ───────────────────────────── */

function initForm() {
  const form = $('#contactForm')
  if (!form) return

  const success = $('#formSuccess')
  const fields = {
    fName: (v) => (v.trim().length >= 2 ? '' : '请填写你的称呼（至少 2 个字）'),
    fEmail: (v) => (/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim()) ? '' : '请输入有效的邮箱地址'),
    fMessage: (v) => (v.trim().length >= 4 ? '' : '请简单描述你的场景或目标'),
  }

  function validateField(id) {
    const input = document.getElementById(id)
    if (!input) return true
    const field = input.closest('.field')
    const errorEl = field?.querySelector(`[data-error-for="${id}"]`)
    const validator = fields[id]
    if (!validator) return true
    const message = validator(input.value)
    if (field) field.classList.toggle('has-error', Boolean(message))
    if (errorEl) errorEl.textContent = message
    input.setAttribute('aria-invalid', message ? 'true' : 'false')
    return !message
  }

  Object.keys(fields).forEach((id) => {
    const input = document.getElementById(id)
    if (!input) return
    input.addEventListener('blur', () => validateField(id))
    input.addEventListener('input', () => {
      const field = input.closest('.field')
      if (field?.classList.contains('has-error')) validateField(id)
    })
  })

  form.addEventListener('input', () => {
    if (success) success.hidden = true
  })

  form.addEventListener('submit', (e) => {
    e.preventDefault()
    if (success) success.hidden = true
    const ok = Object.keys(fields).map(validateField).every(Boolean)

    if (!ok) {
      const firstInvalid = form.querySelector('.has-error input, .has-error textarea')
      firstInvalid?.focus()
      toast('请检查标红的字段 · CHECK THE HIGHLIGHTED FIELDS')
      return
    }

    const data = new FormData(form)
    const name = String(data.get('name') || '').trim()
    const company = String(data.get('company') || '').trim()
    const email = String(data.get('email') || '').trim()
    const message = String(data.get('message') || '').trim()

    const subject = encodeURIComponent(`[NEON ZERO] ${company || name} 的合作咨询`)
    const body = encodeURIComponent(
      `姓名：${name}\n公司：${company || '—'}\n邮箱：${email}\n\n需求：\n${message}\n`
    )

    if (success) {
      success.hidden = false
      success.textContent = '演示表单校验通过；尚未配置正式联系地址，信息未发送。请勿在此填写敏感工程资料。'
    }
    toast('演示模式 · 信息未发送', 4200)
  })
}

/* ─────────────────────────────  boot  ───────────────────────────── */

function boot() {
  // the inline watchdog in index.html restores the no-js state if this never runs
  document.documentElement.setAttribute('data-booted', '')

  initNav()
  initReveals()
  initTitleReveals()
  initGlyphs()
  initRefraction()
  initSpectrum()
  initGlow()
  initMagnetic()
  initForm()

  // Content-rich sections load their own controllers only when present.
  // Both inject SVG artwork, which changes the spectrum track's scrollWidth —
  // ScrollTrigger must re-measure after they land or pins fire at stale offsets.
  const injections = []
  if ($('[data-product-demo]')) {
    injections.push(import('./product-demo.js').then((m) => m.initProductDemo()))
  }
  if ($('[data-spectrum-panel]')) {
    injections.push(import('./spectrum-story.js').then((m) => m.initSpectrumStory()))
  }
  if (injections.length) {
    Promise.all(injections).then(() => ScrollTrigger.refresh())
  }

  // atmosphere + scene narrative: decorative layers, independent of the 3D scene
  import('./atmosphere.js').then((m) => m.initAtmosphere()).catch((err) => console.warn('[neon-zero] atmosphere init failed', err))
  import('./scene-narrative.js').then((m) => m.initSceneNarrative()).catch((err) => console.warn('[neon-zero] scene narrative init failed', err))

  // reveal nothing in the hero until the intro plays
  $$('.hero [data-reveal]').forEach((el) => {
    if (reduceMotion) el.classList.add('is-in')
  })

  setLoaderProgress(0.12)

  // when a scene is expected, its onReady/onFail owns the loader instead
  if (html.classList.contains('no-3d')) finishLoader()

  // fonts + images can shift layout — re-measure once they land
  if (document.fonts?.ready) {
    document.fonts.ready.then(() => ScrollTrigger.refresh())
  }
  window.addEventListener('load', () => ScrollTrigger.refresh())
}

boot()
