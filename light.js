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

const portrait = document.querySelector('.portrait')

function render(t) {
  light = t
  syncPeek()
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
  // A click consumes the current preview, especially on the two-way icon.
  pointerTarget = focusTarget = null
  clearTimeout(scheduleTimer)
  setMode(target)
}

const modes = document.querySelector('.modes')
let pointerTarget, focusTarget
function syncPeek() {
  const next = destination ? 'day' : 'night'
  const requested = pointerTarget === next || focusTarget === next
  // Keep the clicked icon in place during the crossfade. Recheck any new
  // hover as the colors settle, even if the pointer has stopped moving.
  if (Math.abs(light - destination) > .1) return
  if (requested) {
    if (modes.dataset.peek !== next) modes.dataset.peek = next
  } else if (modes.dataset.peek && (light === destination || modes.dataset.peek === next)) {
    delete modes.dataset.peek
  }
}
for (const control of [toggle, ...choices]) {
  function previewTarget() {
    return control.getAttribute('aria-controls') || (destination ? 'day' : 'night')
  }
  control.addEventListener('pointerenter', e => {
    if (e.pointerType !== 'mouse') return
    pointerTarget = previewTarget()
    syncPeek()
  })
  control.addEventListener('pointerleave', () => {
    pointerTarget = null
    syncPeek()
  })
  control.addEventListener('focus', () => {
    if (!control.matches(':focus-visible')) return
    focusTarget = previewTarget()
    syncPeek()
  })
  control.addEventListener('blur', () => {
    focusTarget = null
    syncPeek()
  })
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
