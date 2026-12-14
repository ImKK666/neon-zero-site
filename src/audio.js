/* =========================================================
   NEON ZERO — precision tactile audio (Web Audio API, 0 assets)
   Default OFF; user-togglable from top navigation bar.
   ========================================================= */

let ctx = null
let enabled = false
let lastTick = 0

function ensureCtx() {
  if (!ctx) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext
    if (!AudioCtx) return null
    ctx = new AudioCtx()
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {})
  return ctx
}

export function isSoundEnabled() {
  return enabled
}

export function toggleSound(force) {
  enabled = typeof force === 'boolean' ? force : !enabled
  if (enabled) {
    const c = ensureCtx()
    if (c) playConfirm()
  }
  return enabled
}

/* 极短促精密卡尺刻度声（悬停卡片/按钮） */
export function playTick(pitch = 2200) {
  if (!enabled) return
  const nowMs = performance.now()
  if (nowMs - lastTick < 42) return
  lastTick = nowMs
  const c = ensureCtx()
  if (!c) return

  const t = c.currentTime
  const osc = c.createOscillator()
  const gain = c.createGain()
  osc.type = 'triangle'
  osc.frequency.setValueAtTime(pitch, t)
  osc.frequency.exponentialRampToValueAtTime(pitch * 0.45, t + 0.016)

  gain.gain.setValueAtTime(0.0001, t)
  gain.gain.linearRampToValueAtTime(0.032, t + 0.002)
  gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.018)

  osc.connect(gain)
  gain.connect(c.destination)
  osc.start(t)
  osc.stop(t + 0.02)
}

/* 阶段棘轮咬合声（切换 STAGE / 预设零件 / 滑块步进） */
export function playDetent(step = 0) {
  if (!enabled) return
  const c = ensureCtx()
  if (!c) return

  const t = c.currentTime
  const base = 680 + (step % 6) * 90
  const osc = c.createOscillator()
  const filter = c.createBiquadFilter()
  const gain = c.createGain()

  osc.type = 'sine'
  osc.frequency.setValueAtTime(base * 1.6, t)
  osc.frequency.exponentialRampToValueAtTime(base, t + 0.028)

  filter.type = 'bandpass'
  filter.frequency.setValueAtTime(1400, t)
  filter.Q.setValueAtTime(2.5, t)

  gain.gain.setValueAtTime(0.0001, t)
  gain.gain.linearRampToValueAtTime(0.055, t + 0.003)
  gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.036)

  osc.connect(filter)
  filter.connect(gain)
  gain.connect(c.destination)
  osc.start(t)
  osc.stop(t + 0.04)
}

/* 双音几何锁定确认声（开启声音 / 生成零件完成） */
export function playConfirm() {
  if (!enabled) return
  const c = ensureCtx()
  if (!c) return

  const t = c.currentTime
  ;[880, 1320].forEach((freq, idx) => {
    const start = t + idx * 0.045
    const osc = c.createOscillator()
    const gain = c.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(freq, start)
    gain.gain.setValueAtTime(0.0001, start)
    gain.gain.linearRampToValueAtTime(0.045, start + 0.006)
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.11)
    osc.connect(gain)
    gain.connect(c.destination)
    osc.start(start)
    osc.stop(start + 0.12)
  })
}
