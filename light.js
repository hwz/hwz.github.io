const root = document.documentElement
const toggle = document.querySelector('.switch')
const choices = document.querySelectorAll('.mode')
const sides = document.querySelectorAll('[data-side]')
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)')

const clamp = x => Math.max(0, Math.min(1, x))
function smoothstep(from, to, t) {
  const x = clamp((t - from) / (to - from))
  return x * x * (3 - 2 * x)
}

// All light, type and photo changes follow the same playhead, even when reversed.
let light = 0
let frame
let showingNight

// Track the pointer while the cursor morphs between its two native icons.
const portrait = document.querySelector('.portrait')
const cursor = document.querySelector('.phase-cursor')
let overPortrait = false

function syncCursor() {
  root.classList.toggle('morphing-cursor', overPortrait && light > 0 && light < 1 && !reduceMotion.matches)
}
function trackCursor(event) {
  overPortrait = event.pointerType === 'mouse'
  if (overPortrait) cursor.style.translate = `${event.clientX}px ${event.clientY}px`
  syncCursor()
}
function leavePortrait() {
  overPortrait = false
  syncCursor()
}
portrait.addEventListener('pointerenter', trackCursor)
portrait.addEventListener('pointerdown', trackCursor)
portrait.addEventListener('pointermove', trackCursor)
portrait.addEventListener('pointerleave', leavePortrait)
portrait.addEventListener('pointercancel', leavePortrait)
window.addEventListener('blur', leavePortrait)

function render(t) {
  light = t
  if (t === destination) delete modes.dataset.peek
  syncCursor()
  const afterDark = t >= 0.55
  const sky = smoothstep(0.17, 0.9, t)
  const dusk = smoothstep(0.02, 0.43, t) * (1 - smoothstep(0.44, 0.9, t))

  root.style.setProperty('--time', t)
  root.style.setProperty('--sky', sky)
  root.style.setProperty('--dusk', dusk)
  root.style.setProperty('--ink', smoothstep(0.49, 0.56, t))
  root.style.setProperty('--name-mix', smoothstep(0.42, 0.71, t))
  root.style.setProperty('--reveal', afterDark ? smoothstep(0.55, 0.78, t) : 1 - smoothstep(0.32, 0.55, t))
  if (showingNight !== afterDark) {
    showingNight = afterDark
    applyMode(afterDark ? 'night' : 'day')
    for (const side of sides) {
      const hidden = side.dataset.side !== root.dataset.mode
      side.inert = hidden
      side.setAttribute('aria-hidden', hidden)
    }
  }
}

let destination
let scheduleTimer
function setMode(target, animate = true) {
  if (modes.dataset.peek && modes.dataset.peek !== (target ? 'night' : 'day')) delete modes.dataset.peek
  destination = target
  toggle.setAttribute('aria-checked', target === 1)
  for (const choice of choices) {
    choice.setAttribute('aria-pressed', choice.getAttribute('aria-controls') === (target ? 'night' : 'day'))
  }

  cancelAnimationFrame(frame)
  if (!animate || reduceMotion.matches || target === light) {
    render(target)
    return
  }
  const from = light
  const duration = 2250 * Math.abs(target - from)
  const start = performance.now()
  function tick(now) {
    const elapsed = clamp((now - start) / duration)
    const eased = (1 - Math.cos(elapsed * Math.PI)) / 2
    render(from + (target - from) * eased)
    if (elapsed < 1) frame = requestAnimationFrame(tick)
    else render(target)
  }
  frame = requestAnimationFrame(tick)
}

function chooseMode(target) {
  if (target === destination) return
  clearTimeout(scheduleTimer)
  setMode(target)
}

// Hold the preview during a click until the page catches up with the icon.
const modes = document.querySelector('.modes')
let previewSource
for (const control of [toggle, ...choices]) {
  function peek() {
    if (light !== destination || control.getAttribute('aria-pressed') === 'true') return
    previewSource = control
    modes.dataset.peek = destination ? 'day' : 'night'
  }
  function clearPeek() {
    if (previewSource === control && light === destination) delete modes.dataset.peek
  }
  control.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') peek() })
  control.addEventListener('pointerleave', clearPeek)
  control.addEventListener('focus', () => { if (control.matches(':focus-visible')) peek() })
  control.addEventListener('blur', clearPeek)
}

toggle.addEventListener('click', () => chooseMode(1 - destination))
for (const choice of choices) {
  const target = choice.getAttribute('aria-controls') === 'night' ? 1 : 0
  choice.addEventListener('click', () => chooseMode(target))
}

function updateScheduledMode() {
  const now = new Date()
  const scheduled = brooklynMode(now) === 'night' ? 1 : 0
  if (scheduled !== destination) setMode(scheduled, destination !== undefined)
  scheduleTimer = setTimeout(updateScheduledMode, 60000 - now.getTime() % 60000)
}

updateScheduledMode()

// A small repeating tile gives the gradients a printed texture at any size.
function paperGrain() {
  const tile = document.createElement('canvas')
  tile.width = tile.height = 160
  const ctx = tile.getContext('2d')
  const grain = ctx.createImageData(tile.width, tile.height)
  for (let i = 0; i < grain.data.length; i += 4) {
    const tone = Math.random() * 255
    grain.data[i] = grain.data[i + 1] = grain.data[i + 2] = tone
    grain.data[i + 3] = 255
  }
  ctx.putImageData(grain, 0, 0)
  document.querySelector('.grain').style.backgroundImage = 'url(' + tile.toDataURL() + ')'
}
paperGrain()
