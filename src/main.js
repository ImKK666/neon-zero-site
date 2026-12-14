/* =========================================================================
   NEON ZERO — main controller
   boot · lenis · scroll choreography · cursor · live demo · form
   ========================================================================= */

import Lenis from 'lenis'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { createScene } from './scene.js'
import { toggleSound, playTick, playDetent, playConfirm } from './audio.js'

gsap.registerPlugin(ScrollTrigger)

const html = document.documentElement
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
if (reduceMotion) html.classList.add('no-motion')

const $ = (s, r = document) => r.querySelector(s)
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s))
const isDesktop = () => window.matchMedia('(min-width: 901px)').matches

/* ─────────────── smooth scroll ─────────────── */

const lenis = new Lenis({
  duration: 1.2,
  easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
  smoothWheel: !reduceMotion,
  wheelMultiplier: 0.9,
  touchMultiplier: 1.4,
})
lenis.on('scroll', ScrollTrigger.update)
gsap.ticker.add((t) => lenis.raf(t * 1000))
gsap.ticker.lagSmoothing(0)
lenis.stop()

const navH = () => parseInt(getComputedStyle(html).getPropertyValue('--nav-h')) || 78

document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href^="#"]')
  if (!a) return
  const hash = a.getAttribute('href')
  if (!hash || hash === '#') return
  if (hash === '#top') {
    e.preventDefault()
    closeMenu()
    lenis.scrollTo(0, { duration: 1.3, force: true })
    history.replaceState(null, '', hash)
    return
  }
  const el = document.querySelector(hash)
  if (!el) return
  e.preventDefault()
  closeMenu()
  const pinnedSection = hash === '#demo' || hash === '#product'
  lenis.scrollTo(el, { offset: pinnedSection ? 0 : -64, duration: 1.4, force: true })
  history.replaceState(null, '', hash)
})

/* ─────────────── toast ─────────────── */

const toastEl = $('#toast')
let toastTimer
function toast(msg, ms = 2600) {
  if (!toastEl) return
  toastEl.textContent = msg
  toastEl.classList.add('is-visible')
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => toastEl.classList.remove('is-visible'), ms)
}

/* ─────────────── 3D world ─────────────── */

const canvas = $('#gl')
const PARAMS = new URLSearchParams(location.search)
const STILL = PARAMS.has('still')
const POSE = PARAMS.get('pose')
const POSE_P = parseFloat(PARAMS.get('p') || '0.5')
let world = null
let bootTarget = STILL ? 1 : 0.12

function hasWebGL() {
  try {
    const c = document.createElement('canvas')
    return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')))
  } catch { return false }
}

if (canvas && hasWebGL()) {
  try {
    world = createScene(canvas, {
      onProgress: (p) => { bootTarget = Math.max(bootTarget, 0.12 + p * 0.8) },
      onReady: () => { bootTarget = 1 },
      onFail: () => { bootTarget = 1; html.classList.add('gl-fallback') },
    })
  } catch (err) {
    console.error(err)
    html.classList.add('gl-fallback')
    bootTarget = 1
  }
} else {
  html.classList.add('gl-fallback')
  bootTarget = 1
}

/* ─────────────── boot sequence ─────────────── */

const boot = $('#boot')
const bootFill = $('#bootFill')
const bootPct = $('#bootPct')
const bootStatus = $('#bootStatus')
const BOOT_LINES = [
  '初始化几何内核 · MOUNTING KERNEL',
  '载入拓扑 · LOADING TOPOLOGY',
  '校准公差 · CALIBRATING TOLERANCE',
  '同步传动比 · SYNCING DRIVETRAIN',
  '系统就绪 · SYSTEM NOMINAL',
]
let bootShown = 0
let bootDone = false
let bootLast = performance.now()
const bootStart = performance.now()
// never hold the user hostage: hard ceiling on the boot screen
setTimeout(() => { bootTarget = 1 }, 6000)

function bootTick() {
  if (bootDone) return
  const now = performance.now()
  // time-based smoothing: frame-rate independent, so slow devices still finish
  const dt = Math.min(0.06, Math.max(0.001, (now - bootLast) / 1000))
  bootLast = now
  const minTime = reduceMotion || STILL ? 0 : 1400
  const elapsed = now - bootStart
  const cap = minTime ? Math.min(1, elapsed / minTime) : 1
  const goal = Math.min(bootTarget, Math.max(cap, bootTarget < 1 ? 0 : cap))
  bootShown += (Math.min(goal, cap) - bootShown) * (STILL ? 1 : Math.min(1, dt * 7.5))
  if (Math.min(goal, cap) >= 1 && bootShown > 0.985) bootShown = 1

  if (bootFill) bootFill.style.transform = `scaleX(${bootShown})`
  if (bootPct) bootPct.textContent = String(Math.round(bootShown * 100)).padStart(3, '0')
  if (bootStatus) bootStatus.textContent = BOOT_LINES[Math.min(BOOT_LINES.length - 1, Math.floor(bootShown * (BOOT_LINES.length - 0.01)))]

  if (bootShown >= 1) {
    bootDone = true
    finishBoot()
    return
  }
  requestAnimationFrame(bootTick)
}
requestAnimationFrame(bootTick)

function finishBoot() {
  if (!boot) { intro(); return }
  boot.classList.add('is-wiping')
  setTimeout(() => {
    boot.classList.add('is-done')
    lenis.start()
    intro()
    ScrollTrigger.refresh()
  }, reduceMotion ? 0 : 420)
}

/* ─────────────── intro ─────────────── */

function intro() {
  const lines = $$('.hero__line > span')
  const reveals = $$('.hero [data-reveal]')
  const hud = $$('.hero__hud > *, .hero__ticker > *, .scroll-cue')

  if (reduceMotion) {
    gsap.set([...lines, ...reveals, ...hud], { opacity: 1, y: 0, yPercent: 0 })
    reveals.forEach((el) => el.classList.add('is-in'))
    return
  }

  gsap.set(lines, { yPercent: 110 })
  gsap.set(hud, { opacity: 0 })

  const tl = gsap.timeline({ defaults: { ease: 'expo.out' } })
  tl.to(lines, { yPercent: 0, duration: 1.3, stagger: 0.08 }, 0.05)
    .to(reveals, {
      opacity: 1, y: 0, duration: 1.3, stagger: 0.07,
      onComplete: () => reveals.forEach((el) => el.classList.add('is-in')),
    }, 0.35)
    .to(hud, { opacity: 1, duration: 0.6, stagger: { each: 0.03, from: 'random' }, ease: 'steps(3)' }, 0.8)

  // title decode on the latin wordmark
  const latin = $('.hero__latin')
  if (latin) scramble(latin, 'NEON ZERO', 1.1, 0.5)
}

/* ─────────────── text scramble ─────────────── */

const GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#%&/<>+-=×Ø∞'
function scramble(el, finalText, duration = 0.9, delay = 0) {
  if (reduceMotion) { el.textContent = finalText; return }
  const len = finalText.length
  const state = { p: 0 }
  gsap.to(state, {
    p: 1,
    duration,
    delay,
    ease: 'power2.out',
    onUpdate: () => {
      const reveal = Math.floor(state.p * len)
      let out = ''
      for (let i = 0; i < len; i++) {
        const ch = finalText[i]
        if (i < reveal || ch === ' ') out += ch
        else out += GLYPHS[(Math.random() * GLYPHS.length) | 0]
      }
      el.textContent = out
    },
    onComplete: () => { el.textContent = finalText },
  })
}

/* ─────────────── nav ─────────────── */

const nav = $('#siteNav')
const navLinks = $$('.nav__link')
const toggle = $('#navToggle')
const menu = $('#mobileMenu')
const progressBar = $('#scrollProgress')

let activeFrame = 0
lenis.on('scroll', ({ scroll, limit }) => {
  if (progressBar) progressBar.style.transform = `scaleX(${limit ? scroll / limit : 0})`
  if (!activeFrame) {
    activeFrame = requestAnimationFrame(() => {
      activeFrame = 0
      nav?.classList.toggle('is-scrolled', scroll > 40)
      updateActiveSection()
    })
  }
})

function openMenu() {
  menu?.classList.add('is-open')
  menu?.setAttribute('aria-hidden', 'false')
  toggle?.setAttribute('aria-expanded', 'true')
  lenis.stop()
}
function closeMenu() {
  if (!menu?.classList.contains('is-open')) return
  menu.classList.remove('is-open')
  menu.setAttribute('aria-hidden', 'true')
  toggle?.setAttribute('aria-expanded', 'false')
  lenis.start()
}
toggle?.addEventListener('click', () => (menu?.classList.contains('is-open') ? closeMenu() : openMenu()))
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMenu() })

/* ─────────────── tactile audio toggle ─────────────── */

const soundBtn = $('#soundToggle')
const soundLabel = $('#soundLabel')
soundBtn?.addEventListener('click', () => {
  const on = toggleSound()
  soundBtn.setAttribute('aria-pressed', on ? 'true' : 'false')
  if (soundLabel) soundLabel.textContent = on ? 'SOUND ON' : 'SOUND OFF'
  toast(on ? '已开启精密机械交互微音效' : '已关闭交互音效', 1800)
})

/* ─────────────── cursor ─────────────── */

const cursor = $('#cursor')
const cursorLabel = $('#cursorLabel')
if (cursor && window.matchMedia('(hover: hover) and (pointer: fine)').matches && !reduceMotion) {
  const pos = { x: innerWidth / 2, y: innerHeight / 2 }
  const xTo = gsap.quickTo(cursor, 'x', { duration: 0.32, ease: 'power3' })
  const yTo = gsap.quickTo(cursor, 'y', { duration: 0.32, ease: 'power3' })
  window.addEventListener('pointermove', (e) => {
    if (e.pointerType && e.pointerType !== 'mouse') return
    pos.x = e.clientX; pos.y = e.clientY
    xTo(pos.x); yTo(pos.y)
    cursor.classList.add('is-on')
  }, { passive: true })
  document.addEventListener('pointerleave', () => cursor.classList.remove('is-on'))

  const hoverables = 'a, button, input, textarea, .mcard, .fcard, .pcard, .td-step'
  let lastHoverEl = null
  document.addEventListener('pointerover', (e) => {
    const t = e.target.closest(hoverables)
    if (!t || t === lastHoverEl) return
    lastHoverEl = t
    playTick(t.matches('.mcard, .fcard, .pcard') ? 1850 : 2350)
    cursor.classList.add('is-hover')
    const code = t.dataset.code
      || (t.matches('.td-step') ? 'STAGE' : '')
      || (t.matches('.mcard') ? 'FEATURE' : '')
      || (t.matches('.fcard') ? 'SCENE' : '')
      || (t.matches('.pcard') ? 'MODULE' : '')
      || (t.matches('input, textarea') ? 'INPUT' : '')
      || (t.matches('button[type="submit"]') ? 'SUBMIT' : '')
      || (t.matches('a[href^="#"]') ? 'JUMP' : '')
      || 'OPEN'
    if (cursorLabel) cursorLabel.textContent = code
  })
  document.addEventListener('pointerout', (e) => {
    const t = e.target.closest(hoverables)
    if (!t || t.contains(e.relatedTarget)) return
    if (lastHoverEl === t) lastHoverEl = null
    cursor.classList.remove('is-hover')
  })

  // 指针进入演示窗口（iframe）后，本页收不到 pointermove：隐藏自定义光标，避免停在原地
  document.addEventListener('mouseout', (e) => {
    if (e.relatedTarget?.tagName === 'IFRAME') cursor.classList.remove('is-on', 'is-hover')
  })
  document.addEventListener('mouseover', (e) => {
    if (e.relatedTarget?.tagName === 'IFRAME') cursor.classList.add('is-on')
  })
}

/* ─────────────── magnetic buttons ─────────────── */

if (!reduceMotion && window.matchMedia('(pointer: fine)').matches) {
  $$('[data-magnetic]').forEach((el) => {
    const xTo = gsap.quickTo(el, 'x', { duration: 0.5, ease: 'elastic.out(1, 0.4)' })
    const yTo = gsap.quickTo(el, 'y', { duration: 0.5, ease: 'elastic.out(1, 0.4)' })
    el.addEventListener('pointermove', (e) => {
      const r = el.getBoundingClientRect()
      xTo((e.clientX - r.left - r.width / 2) * 0.22)
      yTo((e.clientY - r.top - r.height / 2) * 0.3)
    })
    el.addEventListener('pointerleave', () => { xTo(0); yTo(0) })
  })
}

/* ─────────────── generic reveals ─────────────── */

if (!reduceMotion) {
  const revealEl = (el) => {
    if (el.dataset.revealed) return
    el.dataset.revealed = '1'
    gsap.to(el, {
      opacity: 1, y: 0, duration: 1.05, ease: 'expo.out',
      onComplete: () => el.classList.add('is-in'),
    })
  }
  $$('[data-reveal]').forEach((el) => {
    if (el.closest('.hero')) return
    ScrollTrigger.create({
      trigger: el,
      start: 'top 93%',
      once: true,
      onEnter: () => revealEl(el),
    })
  })
  // 锚点跳转后兜底显影所有已滚过或当前视口内的元素，避免中间标题留在透明态
  lenis.on('scroll', () => {
    const cutoff = window.innerHeight * 0.96
    $$('[data-reveal]:not(.is-in)').forEach((el) => {
      if (!el.closest('.hero') && el.getBoundingClientRect().top < cutoff) revealEl(el)
    })
  })

  $$('.sec-title').forEach((title) => {
    if (title.closest('.hero')) return
    const spans = $$('.line > span', title)
    if (!spans.length) return
    gsap.set(spans, { yPercent: 108 })
    ScrollTrigger.create({
      trigger: title,
      start: 'top 90%',
      once: true,
      onEnter: () => gsap.to(spans, { yPercent: 0, duration: 1.2, ease: 'expo.out', stagger: 0.08 }),
    })
  })

  $$('.sec-index').forEach((el) => {
    const original = el.innerHTML
    const text = el.textContent
    ScrollTrigger.create({
      trigger: el,
      start: 'top 92%',
      once: true,
      onEnter: () => {
        el.classList.add('is-swept')
        el.textContent = text
        scramble(el, text, 0.7)
        setTimeout(() => {
          el.innerHTML = original
          el.classList.add('is-swept')
        }, 760)
      },
    })
  })

  // 板块基准线激光扫描脉冲 + 工程编号步进定格
  $$('.flow, .demo__stage, .matrix, .roadmap, .phases, .problems__list, .concepts, .contact').forEach((el) => {
    el.classList.add('datum-sweep')
    ScrollTrigger.create({
      trigger: el,
      start: 'top 86%',
      once: true,
      onEnter: () => el.classList.add('is-swept'),
    })
  })

  $$('.flow__num').forEach((numEl) => {
    const targetNum = parseInt(numEl.textContent, 10)
    if (!Number.isFinite(targetNum)) return
    ScrollTrigger.create({
      trigger: numEl,
      start: 'top 90%',
      once: true,
      onEnter: () => {
        const counter = { v: 0 }
        gsap.to(counter, {
          v: targetNum,
          duration: 0.45,
          ease: 'power2.out',
          onUpdate: () => {
            numEl.textContent = String(Math.max(1, Math.round(counter.v))).padStart(2, '0')
          },
          onComplete: () => {
            numEl.textContent = String(targetNum).padStart(2, '0')
          },
        })
      },
    })
  })
} else {
  $$('[data-reveal]').forEach((el) => el.classList.add('is-in'))
}

/* ─────────────── dev pose: freeze the world on one scene ─────────────── */

if (POSE && world) {
  document.body.classList.add('pose-mode')
  world.ready.then(() => world.pose(POSE, POSE_P))
}

/* ─────────────── hero exit ─────────────── */

if (!reduceMotion) {
  gsap.to('.hero__body', {
    yPercent: -18,
    opacity: 0,
    ease: 'none',
    scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom 20%', scrub: true },
  })
  gsap.to('.hero__spec', {
    opacity: 0,
    ease: 'none',
    scrollTrigger: { trigger: '.hero', start: '20% top', end: '70% top', scrub: true },
  })
}

/* ─────────────── 02 live demo — lazy iframe ─────────────── */
// 演示窗口（cad.92.run）滚动到附近才载入；载入完成前显示真实截图海报

const demoWindow = $('#demoWindow')
const demoFrame = $('#demoFrame')
const demoState = $('#demoState')
const demoFullBtn = $('#demoFull')
const demoPosterBtn = $('#demoPosterToggle')
let demoTimer

function setPosterMode(forcePoster) {
  if (!demoWindow) return
  demoWindow.classList.toggle('is-poster-forced', forcePoster)
  if (demoPosterBtn) {
    demoPosterBtn.setAttribute('aria-pressed', forcePoster ? 'true' : 'false')
    demoPosterBtn.textContent = forcePoster ? '实时框' : '预览图'
  }
}

function loadDemo(force = false) {
  if (!demoFrame || !demoWindow) return
  const src = demoFrame.dataset.src
  if (!src) return
  if (!force && demoFrame.dataset.loaded) return
  demoFrame.dataset.loaded = '1'
  setPosterMode(false)
  demoState?.classList.remove('is-slow')
  if (demoState) demoState.textContent = '● 正在载入 CAD.92.RUN · 也可点右上角“预览图”或“新窗口打开”'
  clearTimeout(demoTimer)
  demoTimer = setTimeout(() => {
    demoState?.classList.add('is-slow')
    if (demoState) demoState.textContent = '● 载入较慢或网络受限 · 已保留工作台预览，可点右上角“新窗口打开”'
  }, 8000)

  if (!navigator.onLine) {
    if (demoState) demoState.textContent = '● 当前离线 · 展示工作台静态预览'
    return
  }

  if (!force) {
    demoFrame.src = src
    return
  }
  // 重新载入：先退回 about:blank，再导航到演示站
  demoWindow.classList.remove('is-ready')
  demoFrame.removeAttribute('src')
  demoFrame.addEventListener('load', () => { demoFrame.src = src }, { once: true })
  setTimeout(() => { if (!demoFrame.getAttribute('src')) demoFrame.src = src }, 400)
}

demoFrame?.addEventListener('load', () => {
  if (!demoFrame.dataset.loaded) return
  const currentSrc = demoFrame.getAttribute('src')
  if (!currentSrc || currentSrc === 'about:blank') return
  // 若被沙盒或离线错误页拦截，常见为可同源读取或空体积，检测跨域正常响应后再切出海报
  let blocked = false
  try {
    const doc = demoFrame.contentDocument
    if (doc && (!doc.body || doc.URL === 'about:blank' || doc.URL.startsWith('chrome-error://'))) {
      blocked = true
    }
  } catch {
    // 跨域 SecurityError 说明远端站点已成功建立独立源上下文
    blocked = false
  }
  clearTimeout(demoTimer)
  if (blocked) {
    demoWindow?.classList.remove('is-ready')
    demoState?.classList.add('is-slow')
    if (demoState) demoState.textContent = '● 外部站点受当前网络限制 · 已展示工作台高清预览（可新窗口打开）'
    return
  }
  demoWindow?.classList.add('is-ready')
  if (demoState) demoState.textContent = '● CAD.92.RUN 已连接'
})

if (demoWindow && demoFrame && 'IntersectionObserver' in window) {
  const io = new IntersectionObserver((entries) => {
    if (entries.some((entry) => entry.isIntersecting)) {
      loadDemo()
      io.disconnect()
    }
  }, { rootMargin: '300px 0px' })
  io.observe(demoWindow)
}

demoPosterBtn?.addEventListener('click', () => {
  const next = !demoWindow?.classList.contains('is-poster-forced')
  setPosterMode(next)
})

$('#demoReload')?.addEventListener('click', () => loadDemo(true))

function syncFullscreenUI() {
  if (!demoWindow || !demoFullBtn) return
  const active = document.fullscreenElement === demoWindow || demoWindow.classList.contains('is-fullscreen')
  demoFullBtn.textContent = active ? '退出全屏' : '全屏'
  demoFullBtn.setAttribute('aria-pressed', active ? 'true' : 'false')
  document.body.classList.toggle('is-locked', demoWindow.classList.contains('is-fullscreen'))
}

document.addEventListener('fullscreenchange', syncFullscreenUI)

demoFullBtn?.addEventListener('click', () => {
  if (!demoWindow) return
  if (document.fullscreenElement === demoWindow) {
    document.exitFullscreen?.()
    return
  }
  if (demoWindow.classList.contains('is-fullscreen')) {
    demoWindow.classList.remove('is-fullscreen')
    lenis.start()
    syncFullscreenUI()
    return
  }
  const enterFallback = () => {
    demoWindow.classList.add('is-fullscreen')
    lenis.stop()
    syncFullscreenUI()
  }
  if (demoWindow.requestFullscreen) {
    demoWindow.requestFullscreen().then(syncFullscreenUI).catch(enterFallback)
  } else {
    enterFallback()
  }
})

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && demoWindow?.classList.contains('is-fullscreen')) {
    demoWindow.classList.remove('is-fullscreen')
    lenis.start()
    syncFullscreenUI()
  }
})

/* ─────────────── world views by section ─────────────── */

const SECTIONS = [
  ['#top', 'hero', '#top'],
  ['#vision', 'system', '#vision'],
  ['#demo', 'teardown', '#demo'],
  ['#sandbox', 'generate', '#demo'],
  ['#live', 'contact', '#demo'],
  ['#product', 'matrix', '#product'],
  ['#roadmap', 'roadmap', '#roadmap'],
  ['#field', 'field', '#field'],
  ['#about', 'about', '#about'],
  ['#contact', 'contact', '#contact'],
]

const sectionEls = SECTIONS
  .map(([sel, name, navSel]) => ({ el: $(sel), sel, name, navSel }))
  .filter((s) => s.el)

let activeIdx = -1
let sandboxEnteredOnce = false
// 03 正文（工作流 / 非共识 / 技术底座）滚到环体上方时把环体压暗，避免亮面压字
let bodyOverBand = false
const applyBandDim = () => world?.setBandDim(bodyOverBand && sectionEls[activeIdx]?.name === 'matrix' ? 0.3 : 1)
function updateActiveSection() {
  if (!sectionEls.length) return
  const mid = window.innerHeight * 0.48
  let idx = 0
  sectionEls.forEach((s, i) => {
    if (s.el.getBoundingClientRect().top <= mid) idx = i
  })
  if (idx === activeIdx) return
  activeIdx = idx
  const current = sectionEls[idx]
  world?.setView(current.name)
  const isSandbox = current.name === 'generate'
  world?.setGeneratePresence(isSandbox ? 1 : 0)
  if (isSandbox && !sandboxEnteredOnce) {
    sandboxEnteredOnce = true
    world?.replayPartBuild?.()
  }
  applyBandDim()
  navLinks.forEach((a) => a.classList.toggle('is-active', a.getAttribute('href') === current.navSel))
}
updateActiveSection()
window.addEventListener('resize', updateActiveSection)
applyBandDim()

/* ─────────────── 02 instant 3D part sandbox ─────────────── */

const sbForm = $('#sandboxForm')
const sbInput = $('#sandboxInput')
const sbPills = $$('.sb-pill')
const sbSize = $('#sbSize')
const sbHoles = $('#sbHoles')
const sbSizeVal = $('#sbSizeVal')
const sbHolesVal = $('#sbHolesVal')
const sbSpec = $('#sandboxSpec')

function syncSandboxUI(state) {
  if (!state) return
  const k = state.kind || world?.kind || 'flange'
  const p = state.parameters || world?.parameters || { size: 120, holes: 6 }
  if (sbSize) sbSize.value = String(p.size)
  if (sbHoles) sbHoles.value = String(p.holes)
  if (sbSizeVal) sbSizeVal.textContent = `${p.size} MM`
  if (sbHolesVal) sbHolesVal.textContent = `${p.holes} × HOLES`
  if (sbSpec) {
    const label = k === 'bracket' ? 'REINFORCED BRACKET' : 'PRECISION FLANGE'
    const dimPrefix = k === 'bracket' ? 'W ' : 'Ø'
    sbSpec.textContent = `B-REP SOLID · ${label} · ${dimPrefix}${p.size} MM · ${p.holes}× THRU HOLES · STEP / DXF`
  }
}

if (world) {
  const initRes = world.setParameters({ kind: 'flange', size: 120, holes: 6 }, { animate: false })
  syncSandboxUI(initRes)
}

sbForm?.addEventListener('submit', (e) => {
  e.preventDefault()
  const text = sbInput?.value.trim()
  if (!text || !world) return
  const res = world.setIntent(text)
  sbPills.forEach((b) => b.classList.remove('is-active'))
  syncSandboxUI(res)
  playConfirm()
})

sbPills.forEach((pill, idx) => {
  pill.addEventListener('click', () => {
    sbPills.forEach((b) => b.classList.toggle('is-active', b === pill))
    const kind = pill.dataset.kind || 'flange'
    const size = Number(pill.dataset.size || 120)
    const holes = Number(pill.dataset.holes || 6)
    if (sbInput && pill.dataset.prompt) sbInput.value = pill.dataset.prompt
    const res = world?.setParameters({ kind, size, holes }, { animate: true, replay: true })
    syncSandboxUI(res)
    playDetent(idx + 1)
  })
})

function onSliderInput(animateBuild = false) {
  if (!world) return
  const size = Number(sbSize?.value || 120)
  const holes = Number(sbHoles?.value || 6)
  sbPills.forEach((b) => b.classList.remove('is-active'))
  const res = world.setParameters({ size, holes }, { animate: animateBuild })
  syncSandboxUI(res)
  playDetent(holes)
}

sbSize?.addEventListener('input', () => onSliderInput(false))
sbHoles?.addEventListener('input', () => onSliderInput(false))
sbSize?.addEventListener('change', () => world?.replayPartBuild?.())
sbHoles?.addEventListener('change', () => world?.replayPartBuild?.())

/* ─────────────── projected annotations ─────────────── */

const annos = [$('#annoA'), $('#annoB')]
const tdDraftingEl = $('#tdDrafting')
const heroBodyEl = $('.hero__body')
if (world && annos[0]) {
  gsap.ticker.add(() => {
    const pts = world.projectAnchors()
    if (pts) {
      const heroVisible = (lenis.scroll || 0) < innerHeight * 0.5
      const bodyRect = heroBodyEl ? heroBodyEl.getBoundingClientRect() : null
      pts.forEach((p, i) => {
        const el = annos[i]
        if (!el) return
        el.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`
        const hitsText = bodyRect
          && p.x < bodyRect.right + 18
          && p.y > bodyRect.top - 24
          && p.y < bodyRect.bottom + 24
        const inBounds = p.x > 24 && p.x < window.innerWidth - 200 && p.y > 84 && p.y < window.innerHeight - 100
        el.classList.toggle('is-on', p.visible && heroVisible && bootDone && !hitsText && inBounds)
      })
    }
    const gCenter = world.projectGearAnchors?.()
    if (tdDraftingEl && gCenter && gCenter.visible) {
      // SVG viewBox "-40 0 580 480" 中齿轮圆心 (240, 240) 位于宽度的 280/580 = 48.28%、高度的 50%
      tdDraftingEl.style.transform = `translate(calc(${gCenter.x.toFixed(1)}px - 48.28%), calc(${gCenter.y.toFixed(1)}px - 50%))`
    }
  })
}

/* ─────────────── responsive scroll scenes ─────────────── */

const mm = gsap.matchMedia()

if (!POSE) mm.add({ desktop: '(min-width: 901px)', mobile: '(max-width: 900px)', reduce: '(prefers-reduced-motion: reduce)' }, (ctx) => {
  const { desktop, reduce } = ctx.conditions

  /* 02 teardown — pinned, scroll drives the assembly */
  const steps = $$('.td-step')
  const readout = $('#tdReadout')
  const READOUTS = [
    'SUN 12T · PLANET 18T ×3 · RING 48T',
    'POINT CLOUD · 4 200 SAMPLES',
    'CENTER DIST 15.00 · BACKLASH 0.25',
    'RATIO 4.00 : 1 · OUTPUT LOCKED',
  ]
  const teardownStageEl = $('.teardown__stage')
  let lastStage = -1
  const setStage = (p) => {
    const s = Math.min(3, Math.floor(p * 4))
    // STAGE 03 工程约束区间动态落笔绘制 CAD 尺寸公差引线
    teardownStageEl?.classList.toggle('is-drafting', s === 2 || (p >= 0.48 && p <= 0.84))
    if (s === lastStage) return
    if (lastStage !== -1) playDetent(s)
    lastStage = s
    steps.forEach((el, i) => {
      el.classList.toggle('is-active', i === s)
      el.classList.toggle('is-done', i < s)
    })
    if (readout) {
      if (reduce) readout.textContent = READOUTS[s]
      else scramble(readout, READOUTS[s], 0.5)
    }
  }

  let teardownST = null
  if (desktop && !reduce) {
    teardownST = ScrollTrigger.create({
      trigger: '.teardown__stage',
      start: 'top top',
      end: '+=260%',
      pin: '.teardown__stage',
      scrub: true,
      onUpdate: (self) => {
        world?.setTeardown(self.progress)
        setStage(self.progress)
      },
      onLeave: () => world?.setTeardown(1),
      onLeaveBack: () => world?.setTeardown(0),
    })
  } else {
    teardownST = ScrollTrigger.create({
      trigger: '.teardown__stage',
      start: 'top 80%',
      end: 'bottom 20%',
      scrub: reduce ? false : true,
      onUpdate: (self) => {
        world?.setTeardown(reduce ? 0.95 : self.progress)
        setStage(self.progress)
      },
    })
  }

  steps.forEach((stepEl, idx) => {
    stepEl.onclick = () => {
      const targetP = [0.06, 0.36, 0.66, 0.94][idx] ?? 0.06
      if (teardownST && desktop && !reduce) {
        const y = teardownST.start + (teardownST.end - teardownST.start) * targetP
        lenis.scrollTo(y, { duration: 1.0 })
      } else {
        world?.setTeardown(targetP)
        setStage(targetP)
      }
    }
  })

  /* 03 product — horizontal track */
  const track = $('#matrixTrack')
  const count = $('#matrixCount')
  const cards = $$('.mcard')
  let lastMatrixCard = 0
  if (desktop && !reduce && track) {
    const distance = () => Math.max(0, track.scrollWidth - window.innerWidth)
    gsap.to(track, {
      x: () => -distance(),
      ease: 'none',
      scrollTrigger: {
        trigger: '#product',
        start: 'top top',
        end: () => '+=' + (distance() + window.innerHeight * 0.4),
        pin: '.matrix__stage',
        scrub: 0.6,
        invalidateOnRefresh: true,
        onUpdate: (self) => {
          const i = Math.min(cards.length - 1, Math.round(self.progress * (cards.length - 1)))
          if (count) count.textContent = `${String(i + 1).padStart(2, '0')} / ${String(cards.length).padStart(2, '0')}`
          cards.forEach((c, idx) => c.classList.toggle('is-current', idx === i))
          world?.setMatrixFocus?.(i, self.progress)
          if (i !== lastMatrixCard) {
            lastMatrixCard = i
            playDetent(i)
          }
        },
      },
    })
    cards.forEach((card, i) => {
      gsap.from(card, {
        y: 44,
        duration: 0.95,
        ease: 'expo.out',
        delay: i * 0.07,
        scrollTrigger: { trigger: '#product', start: 'top 78%', once: true },
      })
    })
  }

  return () => {
    world?.setTeardown(0)
    world?.setBandDim(1)
    if (track) gsap.set(track, { x: 0 })
  }
})

/* 03 正文压过环体的时间段由上面的 applyBandDim 统一处理 */
if (!POSE && $('#product')) {
  ScrollTrigger.create({
    trigger: '.product__body',
    start: 'top 75%',
    end: 'bottom top',
    onUpdate: (self) => {
      bodyOverBand = self.isActive
      applyBandDim()
    },
  })
}

/* ─────────────── field cards glow ─────────────── */

$$('[data-glow]').forEach((card) => {
  card.addEventListener('pointermove', (e) => {
    const r = card.getBoundingClientRect()
    card.style.setProperty('--mx', `${e.clientX - r.left}px`)
    card.style.setProperty('--my', `${e.clientY - r.top}px`)
  })
})

/* ─────────────── contact form & real email lead capture ─────────────── */

const form = $('#contactForm')
const copyInquiryBtn = $('#copyInquiry')
const success = $('#formSuccess')

$$('[data-copy-email]').forEach((link) => {
  link.addEventListener('click', () => {
    const addr = link.dataset.copyEmail
    if (addr && navigator.clipboard) {
      navigator.clipboard.writeText(addr).catch(() => {})
      toast(`已复制邮箱 ${addr}`)
    }
  })
})

function setError(id, msg) {
  const field = $('#' + id)?.closest('.field')
  const out = $(`[data-error-for="${id}"]`)
  field?.classList.toggle('has-error', !!msg)
  if (out) out.textContent = msg || ''
}

function validateAndCollect() {
  const name = $('#fName')?.value.trim() || ''
  const company = $('#fCompany')?.value.trim() || ''
  const email = $('#fEmail')?.value.trim() || ''
  const msg = $('#fMessage')?.value.trim() || ''
  let ok = true
  setError('fName', name ? '' : (ok = false, '请填写称呼'))
  setError('fEmail', /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? '' : (ok = false, '请填写有效邮箱'))
  setError('fMessage', msg.length >= 4 ? '' : (ok = false, '请简述合作或建模需求（至少 4 个字）'))
  if (!ok) return null
  const summary = [
    `【霓虹零界 NEON ZERO · ATOM8 CAD 合作咨询】`,
    `姓名：${name}`,
    company ? `公司/团队：${company}` : null,
    `联系邮箱：${email}`,
    `需求场景：${msg}`,
  ].filter(Boolean).join('\n')
  return { name, company, email, msg, summary }
}

copyInquiryBtn?.addEventListener('click', () => {
  const data = validateAndCollect()
  const copyText = data
    ? `${data.summary}\n\n商务合作：junjunzima@126.com\n产品交流：alex.zou.h@foxmail.com`
    : `商务合作：junjunzima@126.com\n产品交流：alex.zou.h@foxmail.com`
  navigator.clipboard?.writeText(copyText).catch(() => {})
  playConfirm()
  toast(data ? '已复制需求摘要与团队联系邮箱' : '已复制团队联系邮箱')
})

form?.addEventListener('submit', (e) => {
  e.preventDefault()
  const data = validateAndCollect()
  if (!data) return
  navigator.clipboard?.writeText(data.summary).catch(() => {})
  if (success) success.hidden = false
  playConfirm()
  toast('已唤起邮件客户端，并已复制需求摘要至剪贴板')
  const subject = encodeURIComponent(`ATOM8 CAD 合作咨询 — ${data.company || data.name}`)
  const body = encodeURIComponent(data.summary)
  window.location.href = `mailto:junjunzima@126.com?cc=alex.zou.h@foxmail.com&subject=${subject}&body=${body}`
})
form?.addEventListener('input', (e) => {
  const id = e.target.id
  if (id && e.target.closest('.field')?.classList.contains('has-error')) setError(id, '')
})

/* ─────────────── back to top ─────────────── */

$('#backTop')?.addEventListener('click', () => lenis.scrollTo(0, { duration: 1.2, force: true }))

/* ─────────────── housekeeping ─────────────── */

window.addEventListener('load', () => ScrollTrigger.refresh())
if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    world?.dispose()
    lenis.destroy()
    ScrollTrigger.getAll().forEach((t) => t.kill())
  })
}
