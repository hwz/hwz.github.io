// Track one light across the page, wall and table.
;(() => {
  const fine = matchMedia('(any-pointer: fine)')
  const glow = document.querySelector('.pointer-light')
  const bounce = Array.from(document.querySelectorAll('.reflected'), el => ({ el }))
  const art = document.querySelector('.art')
  const title = document.querySelector('h1')
  const print = title.querySelector('.name-print')
  const shadow = document.createElement('span')
  shadow.className = 'name-shadow'
  shadow.setAttribute('aria-hidden', 'true')
  // Measure glyphs in the original line so kerning and selection stay intact.
  const ruler = document.createElement('canvas').getContext('2d')
  const letters = []
  for (const word of print.children) {
    if (word.tagName === 'BR') continue
    for (let i = 0; i < word.textContent.length; i++) {
      const range = document.createRange()
      range.setStart(word.firstChild, i)
      range.setEnd(word.firstChild, i + 1)
      const cast = document.createElement('span')
      cast.dataset.glyph = range.toString()
      shadow.append(cast)
      letters.push({ word, range, cast })
    }
  }
  title.prepend(shadow)
  let em
  function measureLetters() {
    const origin = title.getBoundingClientRect()
    const style = getComputedStyle(title)
    em = parseFloat(style.fontSize)
    ruler.font = style.fontWeight + ' ' + style.fontSize + ' ' + style.fontFamily
    for (const letter of letters) {
      const line = letter.word.getBoundingClientRect()
      const { left } = letter.range.getBoundingClientRect()
      const m = ruler.measureText(letter.cast.dataset.glyph)
      const baseline = (line.top + line.bottom + m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2
      letter.x = left + (m.actualBoundingBoxRight - m.actualBoundingBoxLeft) / 2
      letter.y = baseline + (m.actualBoundingBoxDescent - m.actualBoundingBoxAscent) / 2
      letter.left = left - origin.left
      letter.top = line.top - origin.top
    }
    for (const { cast, left, top } of letters) {
      cast.style.left = left + 'px'
      cast.style.top = top + 'px'
    }
  }
  function project(x, y) {
    if (light === 1) return
    for (const letter of letters) {
      const dx = letter.x - x, dy = letter.y - y
      const distance = Math.hypot(dx, dy) / em
      // A light over a letter hides its shadow. Limit the length at low angles.
      const grazing = smoothstep(.12, .76, distance)
      const strength = (.12 + .88 * grazing) * (1 - smoothstep(.95, 4.3, distance))
      const reach = .14 * (.23 + .77 * grazing) / Math.hypot(.85, distance)
      const style = letter.cast.style
      style.opacity = strength.toFixed(3)
      style.setProperty('--dx', (dx * reach).toFixed(2) + 'px')
      style.setProperty('--dy', (dy * reach).toFixed(2) + 'px')
    }
  }
  let dirty = true, frame, last = 0, visible = false
  let tx, ty, x, y
  function measure() {
    const {width, height} = art.getBoundingClientRect()
    // Reuse a small gradient texture, stretched to cover the entire backdrop.
    const spread = ' scale(' + width / 204 + ',' + height / 192 + ')'
    for (const surface of bounce) {
      surface.rect = surface.el.parentElement.getBoundingClientRect()
      surface.scale = surface.el.parentElement.classList.contains('wood') ? '' : spread
    }
    measureLetters()
    dirty = false
  }
  function draw(t) {
    frame = 0
    if (!visible) return
    if (dirty) measure()
    const f = 1 - Math.exp(-Math.min(80, t - last) / 52)
    last = t
    x += (tx - x) * f
    y += (ty - y) * f
    for (const { el, rect, scale } of bounce) {
      el.style.transform = 'translate3d(' + (x - rect.left) + 'px,' + (y - rect.top) + 'px,0)' + scale
    }
    project(x, y)
    if (Math.abs(tx - x) + Math.abs(ty - y) > .25) frame = requestAnimationFrame(draw)
  }
  function request() {
    if (!frame && visible) frame = requestAnimationFrame(draw)
  }
  function hide() {
    visible = false
    document.body.classList.remove('lit-page')
  }
  window.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse' || !fine.matches || reduceMotion.matches) return hide()
    tx = e.clientX
    ty = e.clientY
    if (!visible) {
      x = tx
      y = ty
      visible = dirty = true
      document.body.classList.add('lit-page')
    }
    glow.style.transform = 'translate3d(' + tx + 'px,' + ty + 'px,0)'
    request()
  }, {passive:true})
  root.addEventListener('pointerleave', hide)
  window.addEventListener('pointercancel', hide)
  window.addEventListener('blur', hide)
  reduceMotion.addEventListener('change', hide)
  const invalidate = () => { dirty = true; request() }
  document.fonts.ready.then(invalidate)
  document.querySelector('.cover').addEventListener('animationend', invalidate)
  new MutationObserver(invalidate).observe(root, { attributes: true, attributeFilter: ['data-mode'] })
  window.addEventListener('resize', invalidate)
  window.addEventListener('scroll', invalidate, {passive:true})
})()
