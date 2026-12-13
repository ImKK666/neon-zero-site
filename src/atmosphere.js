import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'

gsap.registerPlugin(ScrollTrigger)

const CARD_SELECTOR = '.scenario, .refract-card, .spectrum__panel, .concept'
const TILT_SELECTOR = '.scenario, .concept, .value'
const INTERACTIVE = 'a, button, input, textarea, select, label, summary, [role="button"], [data-magnetic]'
const FINE_POINTER = '(hover: hover) and (pointer: fine)'
let initialized = false

function initCardBorders() {
  document.querySelectorAll(CARD_SELECTOR).forEach((card) => {
    card.classList.add('atmosphere-card')
    if (card.querySelector(':scope > .atmosphere-card-border')) return

    const border = document.createElement('span')
    border.className = 'atmosphere-card-border'
    border.setAttribute('aria-hidden', 'true')
    card.append(border)
  })
}

function initPointerGlow(motionQuery) {
  const pointerQuery = window.matchMedia(FINE_POINTER)
  let glow = null
  let frame = null
  let visible = false
  let currentX = 0
  let currentY = 0
  let targetX = 0
  let targetY = 0

  function render() {
    currentX += (targetX - currentX) * 0.14
    currentY += (targetY - currentY) * 0.14
    glow.style.transform = `translate3d(${currentX - 300}px, ${currentY - 300}px, 0)`

    if (Math.abs(targetX - currentX) > 0.08 || Math.abs(targetY - currentY) > 0.08) {
      frame = requestAnimationFrame(render)
    } else {
      frame = null
    }
  }

  function onPointerMove(event) {
    if (event.pointerType === 'touch') return

    targetX = event.clientX
    targetY = event.clientY
    if (!visible) {
      currentX = targetX
      currentY = targetY
      visible = true
      glow.classList.add('is-visible')
    }
    if (frame === null) frame = requestAnimationFrame(render)
  }

  function hide() {
    visible = false
    glow?.classList.remove('is-visible')
    if (frame !== null) cancelAnimationFrame(frame)
    frame = null
  }

  function stop() {
    hide()
    window.removeEventListener('pointermove', onPointerMove)
    window.removeEventListener('blur', hide)
    document.documentElement.removeEventListener('mouseleave', hide)
    glow?.remove()
    glow = null
  }

  function start() {
    if (glow) return

    glow = document.createElement('div')
    glow.className = 'atmosphere-cursor'
    glow.setAttribute('aria-hidden', 'true')
    document.body.append(glow)
    window.addEventListener('pointermove', onPointerMove, { passive: true })
    window.addEventListener('blur', hide)
    document.documentElement.addEventListener('mouseleave', hide)
  }

  function sync() {
    if (motionQuery.matches || !pointerQuery.matches) stop()
    else start()
  }

  motionQuery.addEventListener('change', sync)
  pointerQuery.addEventListener('change', sync)
  sync()
}

/** A small ring that trails the pointer and opens up over anything interactive. */
function initCursorRing(motionQuery) {
  const pointerQuery = window.matchMedia(FINE_POINTER)
  let ring = null
  let frame = null
  let visible = false
  let hot = false
  let currentX = 0
  let currentY = 0
  let targetX = 0
  let targetY = 0

  function render() {
    currentX += (targetX - currentX) * 0.22
    currentY += (targetY - currentY) * 0.22
    ring.style.transform = `translate3d(${currentX.toFixed(1)}px, ${currentY.toFixed(1)}px, 0)`

    if (Math.abs(targetX - currentX) > 0.1 || Math.abs(targetY - currentY) > 0.1) {
      frame = requestAnimationFrame(render)
    } else {
      frame = null
    }
  }

  function onPointerMove(event) {
    if (event.pointerType === 'touch') return

    targetX = event.clientX
    targetY = event.clientY
    if (!visible) {
      currentX = targetX
      currentY = targetY
      visible = true
      ring.classList.add('is-visible')
    }

    const nextHot = Boolean(event.target?.closest?.(INTERACTIVE))
    if (nextHot !== hot) {
      hot = nextHot
      ring.classList.toggle('is-hot', hot)
    }
    if (frame === null) frame = requestAnimationFrame(render)
  }

  function press() { ring?.classList.add('is-down') }
  function release() { ring?.classList.remove('is-down') }

  function hide() {
    visible = false
    hot = false
    ring?.classList.remove('is-visible', 'is-hot', 'is-down')
    if (frame !== null) cancelAnimationFrame(frame)
    frame = null
  }

  function stop() {
    hide()
    window.removeEventListener('pointermove', onPointerMove)
    window.removeEventListener('pointerdown', press)
    window.removeEventListener('pointerup', release)
    window.removeEventListener('blur', hide)
    document.documentElement.removeEventListener('mouseleave', hide)
    ring?.remove()
    ring = null
  }

  function start() {
    if (ring) return

    ring = document.createElement('div')
    ring.className = 'atmosphere-ring'
    ring.setAttribute('aria-hidden', 'true')
    document.body.append(ring)
    window.addEventListener('pointermove', onPointerMove, { passive: true })
    window.addEventListener('pointerdown', press, { passive: true })
    window.addEventListener('pointerup', release, { passive: true })
    window.addEventListener('blur', hide)
    document.documentElement.addEventListener('mouseleave', hide)
  }

  function sync() {
    if (motionQuery.matches || !pointerQuery.matches) stop()
    else start()
  }

  motionQuery.addEventListener('change', sync)
  pointerQuery.addEventListener('change', sync)
  sync()
}

/** Cards lean toward the pointer while it is over them; they settle back on leave. */
function initTilt(motionQuery) {
  const pointerQuery = window.matchMedia(FINE_POINTER)
  const cards = Array.from(document.querySelectorAll(TILT_SELECTOR))
  if (!cards.length) return
  const MAX = 5 // degrees at the card's edge

  cards.forEach((card) => {
    card.classList.add('atmosphere-tilt')

    card.addEventListener('pointermove', (event) => {
      if (event.pointerType === 'touch' || motionQuery.matches || !pointerQuery.matches) return
      const rect = card.getBoundingClientRect()
      const px = (event.clientX - rect.left) / rect.width - 0.5
      const py = (event.clientY - rect.top) / rect.height - 0.5
      card.classList.add('is-tilting')
      card.style.setProperty('--rx', `${(-py * MAX * 2).toFixed(2)}deg`)
      card.style.setProperty('--ry', `${(px * MAX * 2).toFixed(2)}deg`)
    })

    card.addEventListener('pointerleave', () => {
      card.classList.remove('is-tilting')
      card.style.setProperty('--rx', '0deg')
      card.style.setProperty('--ry', '0deg')
    })
  })
}

function initParallax() {
  const media = gsap.matchMedia()
  media.add('(prefers-reduced-motion: no-preference)', () => {
    gsap.utils.toArray('.section-head').forEach((head) => {
      const section = head.closest('.section') || head
      gsap.fromTo(head, { y: -20 }, {
        y: 20,
        ease: 'none',
        scrollTrigger: {
          trigger: section,
          start: 'top bottom',
          end: 'bottom top',
          scrub: true,
          invalidateOnRefresh: true,
        },
      })
    })
  })
}

export function initAtmosphere() {
  if (initialized) return
  initialized = true

  const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
  initCardBorders()
  initPointerGlow(motionQuery)
  initCursorRing(motionQuery)
  initTilt(motionQuery)
  initParallax()
}
