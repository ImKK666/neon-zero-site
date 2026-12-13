import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'

gsap.registerPlugin(ScrollTrigger)

const SVG_NS = 'http://www.w3.org/2000/svg'
const REDUCED_MOTION = '(prefers-reduced-motion: reduce)'
let initialized = false

/** Add a dashed light layer without replacing the paths drawn by initRefraction. */
function initBeamFlows() {
  const stage = document.querySelector('[data-refract]')
  if (!stage || stage.dataset.narrativeFlows === 'ready') return

  stage.querySelectorAll('.refract__beam').forEach((beam, index) => {
    const core = beam.querySelector('.beam__core')
    const href = core?.getAttribute('href')
    if (!href || beam.querySelector('.beam__flow')) return

    const flow = document.createElementNS(SVG_NS, 'use')
    flow.setAttribute('href', href)
    flow.setAttribute('class', 'beam__flow')
    flow.style.setProperty('--flow-duration', `${1.7 + index * 0.16}s`)
    flow.style.setProperty('--flow-delay', `${index * -0.31}s`)
    beam.insertBefore(flow, beam.querySelector('.beam__hit'))
  })

  stage.dataset.narrativeFlows = 'ready'
}

/** Scrub an assemble → explode → assemble drawing; the section owns the only pin. */
function initSpectrumExplosion() {
  const section = document.querySelector('#spectrum')
  if (!section || section.dataset.narrativeExplosion === 'bound') return
  section.dataset.narrativeExplosion = 'bound'

  const media = gsap.matchMedia()
  media.add('(prefers-reduced-motion: no-preference)', () => {
    let timeline = null
    let observer = null
    let parts = []

    const build = () => {
      if (timeline) {
        observer?.disconnect()
        observer = null
        return true
      }

      const panels = Array.from(section.querySelectorAll('[data-spectrum-panel]'))
      const drawings = panels.map((panel) => panel.querySelector('.flange-svg'))
      if (!panels.length || drawings.some((svg) => !svg)) return false

      timeline = gsap.timeline({
        scrollTrigger: {
          id: 'scene-narrative-spectrum',
          trigger: section,
          start: 'top 82%',
          end: 'bottom bottom',
          scrub: 0.75,
          invalidateOnRefresh: true,
        },
      })

      drawings.forEach((svg, index) => {
        const outer = svg.querySelector('.flange-svg__outer')
        const bore = svg.querySelector('.flange-svg__bore')
        const holes = svg.querySelector('.flange-svg__holes')
        if (!outer || !bore || !holes) return

        svg.classList.add('has-narrative-explosion')
        parts.push(outer, bore, holes)
        const direction = index % 2 === 0 ? 1 : -1
        const at = index * 0.055

        timeline
          .to(outer, {
            x: -12 * direction, y: -7, duration: 0.38, ease: 'none',
          }, at)
          .to(bore, {
            x: 14 * direction, y: 9, duration: 0.38, ease: 'none',
          }, at)
          .to(holes, {
            x: 6 * direction, y: -13, duration: 0.38, ease: 'none',
          }, at)
          .to([outer, bore, holes], {
            x: 0, y: 0, duration: 0.4, ease: 'none',
          }, 0.62 + at)
      })

      if (!parts.length) {
        timeline.scrollTrigger?.kill()
        timeline.kill()
        timeline = null
        return false
      }

      observer?.disconnect()
      return true
    }

    if (!build()) {
      observer = new MutationObserver(build)
      observer.observe(section, { childList: true, subtree: true })
    }

    return () => {
      observer?.disconnect()
      timeline?.scrollTrigger?.kill()
      timeline?.kill()
      gsap.set(parts, { clearProps: 'transform' })
      section.querySelectorAll('.has-narrative-explosion').forEach((svg) => {
        svg.classList.remove('has-narrative-explosion')
      })
    }
  })
}

/** Focus keeps a quiet field around the form; real validation success releases it. */
function initContactHalo() {
  const form = document.querySelector('#contactForm')
  if (!form || form.dataset.narrativeHalo === 'bound') return
  form.dataset.narrativeHalo = 'bound'

  form.addEventListener('focusin', () => form.classList.add('is-narrative-focused'))
  form.addEventListener('focusout', () => {
    requestAnimationFrame(() => {
      form.classList.toggle('is-narrative-focused', form.contains(document.activeElement))
    })
  })

  form.addEventListener('animationend', (event) => {
    if (event.animationName === 'narrative-contact-burst') {
      form.classList.remove('is-narrative-success')
    }
  })

  const success = form.querySelector('#formSuccess')
  if (!success) return

  const observer = new MutationObserver(() => {
    if (success.hidden || window.matchMedia(REDUCED_MOTION).matches) return
    form.classList.remove('is-narrative-success')
    // Restart the single expanding pulse when validation succeeds more than once.
    void form.offsetWidth
    form.classList.add('is-narrative-success')
  })
  observer.observe(success, { attributes: true, attributeFilter: ['hidden'] })
}

export function initSceneNarrative() {
  if (initialized) return
  initialized = true
  initBeamFlows()
  initSpectrumExplosion()
  initContactHalo()
}
