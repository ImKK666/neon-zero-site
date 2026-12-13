import { createFlangeSvg } from './spectrum-story.js'

const STEPS = [
  {
    title: '输入意图',
    holes: 4,
    mode: 'outline',
    status: '读取法兰盘与 4 孔阵列需求。',
    messages: [
      { from: '你', user: true, text: '做一个法兰盘：外径 Ø120，中心孔 Ø24，分布圆 Ø80，均布 4 个 Ø10 螺栓孔。' },
      { from: '系统', text: '已读取意图：圆盘 / 中心通孔 / 螺栓孔阵列。' },
    ],
  },
  {
    title: '生成模型',
    holes: 4,
    mode: 'solid',
    status: '形成可编辑的参数草案，等待确认。',
    messages: [
      { from: '参数草案', text: 'OD 120 mm · BORE 24 mm · PCD 80 mm · N 4 · HOLE 10 mm。' },
      { from: '系统', text: '生成顺序：F01 基体 → F02 中心孔 → F03 环形阵列。以下为本地规则数据。' },
    ],
  },
  {
    title: '理解工程',
    holes: 4,
    mode: 'reason',
    status: '检查孔阵列、分布圆与角度约束。',
    messages: [
      { from: '特征树', text: 'F01 基体 / F02 中心孔 / F03 螺栓孔阵列；保留各自参数与生成顺序。' },
      { from: '约束复核', text: '孔中心位于 Ø80 分布圆，角度间隔 90°；阵列与边缘间距需人工复核。' },
    ],
  },
  {
    title: '持续编辑',
    holes: 8,
    previousHoles: 4,
    mode: 'action',
    status: '孔数 4 → 8，孔间角 90° → 45°，其余尺寸不变。',
    messages: [
      { from: '你', user: true, text: '螺栓孔改为 8 个，其余尺寸不变。' },
      { from: '差异', text: 'N 4 → 8 · 角度间隔 90° → 45° · Ø120 / Ø24 / Ø80 不变。' },
    ],
  },
]

function createMessage(message, isNew) {
  const item = document.createElement('li')
  item.className = `product-demo__message${message.user ? ' product-demo__message--user' : ''}${isNew ? ' is-new' : ''}`
  const author = document.createElement('span')
  author.className = 'mono'
  author.textContent = message.from
  const text = document.createElement('p')
  text.textContent = message.text
  item.append(author, text)
  return item
}

/** Initialize the local, deterministic product sample; safe to call more than once. */
export function initProductDemo() {
  const root = document.querySelector('[data-product-demo]')
  if (!root || root.dataset.productDemoReady === 'true') return

  const steps = Array.from(root.ownerDocument.querySelectorAll('[data-product-step]'))
  const dialogue = root.querySelector('[data-demo-dialogue]')
  const drawing = root.querySelector('[data-demo-drawing]')
  const caption = root.querySelector('[data-demo-caption]')
  const status = root.querySelector('[data-demo-status]')
  const stepLabel = root.querySelector('[data-demo-step-label]')
  const replay = root.querySelector('[data-demo-replay]')
  if (steps.length !== STEPS.length || !dialogue || !drawing || !caption || !status || !replay) return

  const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
  let current = 0
  let timer = null
  let inView = false
  let autoEnabled = true

  function stopTimer() {
    if (timer !== null) window.clearTimeout(timer)
    timer = null
    root.classList.remove('is-playing')
  }

  function render(index) {
    current = Math.max(0, Math.min(STEPS.length - 1, index))
    const state = STEPS[current]
    root.dataset.step = String(current)

    steps.forEach((button, buttonIndex) => {
      const active = buttonIndex === current
      button.setAttribute('aria-pressed', String(active))
      button.closest('li')?.classList.toggle('is-active', active)
    })

    const messages = STEPS.slice(0, current + 1).flatMap((step, stepIndex) => (
      step.messages.map((message) => ({ message, isNew: stepIndex === current }))
    ))
    dialogue.replaceChildren(...messages.map(({ message, isNew }) => createMessage(message, isNew)))
    dialogue.scrollTop = dialogue.scrollHeight

    drawing.replaceChildren(createFlangeSvg({
      holes: state.holes,
      previousHoles: state.previousHoles ?? null,
      mode: state.mode,
      label: `产品演示第 ${current + 1} 步：${state.title}`,
    }))
    const angle = 360 / state.holes
    caption.textContent = `FLANGE-A01 · N=${state.holes} · ${angle}° · 单位 mm · 规则数据示意`
    status.textContent = `第 ${current + 1} 步 / ${state.title}：${state.status}`
    // auto-play must not interrupt a screen reader every 2.4s: only a deliberate
    // click (or replay) announces the new step
    status.setAttribute('aria-live', autoEnabled ? 'off' : 'polite')
    if (stepLabel) stepLabel.textContent = `${String(current + 1).padStart(2, '0')} / 04`
  }

  function syncPlayback() {
    stopTimer()
    if (!autoEnabled || !inView || motionQuery.matches || document.hidden || current >= STEPS.length - 1) return
    root.classList.add('is-playing')
    timer = window.setTimeout(() => {
      render(current + 1)
      syncPlayback()
    }, 2400)
  }

  steps.forEach((button, index) => {
    button.disabled = false
    button.addEventListener('click', () => {
      autoEnabled = false
      stopTimer()
      render(index)
    })
  })

  replay.hidden = false
  replay.addEventListener('click', () => {
    autoEnabled = true
    stopTimer()
    render(0)
    syncPlayback()
  })

  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver((entries) => {
      inView = entries[0]?.isIntersecting ?? false
      syncPlayback()
    }, { threshold: 0.25 })
    observer.observe(root)
  } else {
    autoEnabled = false
  }

  document.addEventListener('visibilitychange', syncPlayback)
  motionQuery.addEventListener?.('change', syncPlayback)

  render(0)
  root.dataset.productDemoReady = 'true'
}
