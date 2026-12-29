// The light is locked to the original 1118 × 1676 exposure. Only mapped
// regions of the photograph receive it. The room stays completely still.
;(() => {
  // light.js runs first and supplies the mode, motion setting and portrait.
  const fine = matchMedia('(any-pointer: fine)')
  if (!('ResizeObserver' in window)) return
  const photo = portrait.querySelector('.night-photo')
  const pass = document.createElement('canvas')
  pass.className = 'sunlight'
  const ctx = pass.getContext('2d')
  const mix = (a, b, t) => a + t * (b - a)
  const windowed = (a, b, c, d, x) => smoothstep(a, b, x) * (1 - smoothstep(c, d, x))
  const rgb = (r, g, b) => r | 0 | ((g | 0) << 8) | ((b | 0) << 16)
  const overlays = []

  // Use the original pixel grid, even on retina displays. The transparent
  // output changes exposure only. No pixels are moved or resampled on hover.
  function patch(left, top, w, h) {
    const scratch = document.createElement('canvas')
    scratch.width = w
    scratch.height = h
    const reader = scratch.getContext('2d', { willReadFrequently: true })
    reader.drawImage(photo, -left, -top)
    const source = reader.getImageData(0, 0, w, h).data
    const output = ctx.createImageData(w, h)
    const pixels = new Uint32Array(output.data.buffer)
    const field = () => new Float32Array(w * h)
    function draw() {
      ctx.putImageData(output, left, top)
    }
    return { left, top, w, h, source, pixels, field, draw }
  }

  // Twelve precomputed linear-light gains. Each tile is the same rectangle
  // of the original image. The face mesh, depth model and ray tracer stay offline.
  const region = { left: 480, top: 680, w: 576, h: 640 }
  const atlas = new Image()
  let lightingCanvas = document.createElement('canvas')
  lightingCanvas.width = region.w
  lightingCanvas.height = region.h
  lightingCanvas.className = 'relight'

  // At the right edge the key is already in the photograph. Use it as
  // the last sample, including the photographed cheek, hand and cup shadows.
  function lightLevel(x) {
    return 1 - smoothstep(0.695, 0.988, x)
  }

  // Use one moving source. The ends of the portrait see it at different
  // angles, so moving below the wrists still changes the hand shadows.
  function grid({ px, py }, cx, cy) {
    const yaw = (Math.atan2(px - cx, 125) * 180) / Math.PI
    const tilt = (Math.atan2(py - cy, Math.hypot(158, (px - cx) * 0.4)) * 180) / Math.PI
    // The middle two samples bracket the front of the turned face.
    const col = clamp((yaw + 76) / 41) + clamp((yaw + 35) / 41) + clamp((yaw - 6) / 52)
    const row = clamp((tilt + 46) / 43) + clamp((tilt + 3) / 43)
    return [col, row]
  }

  function angles(source) {
    return [...grid(source, 663, 843), ...grid(source, 784, 1186)]
  }

  function texture(gl, program, name, unit, image) {
    gl.activeTexture(gl.TEXTURE0 + unit)
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image)
    gl.uniform1i(gl.getUniformLocation(program, name), unit)
  }

  function gpuRenderer(gl, crop) {
    const program = gl.createProgram()
    function attach(type, code) {
      const shader = gl.createShader(type)
      gl.shaderSource(shader, code)
      gl.compileShader(shader)
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader))
      gl.attachShader(program, shader)
      gl.deleteShader(shader)
    }
    attach(
      gl.VERTEX_SHADER,
      `
      attribute vec2 position;
      varying vec2 uv;
      void main() {
        gl_Position=vec4(position,0.,1.);
        uv=(position*vec2(1.,-1.)+1.)*.5;
      }`
    )
    attach(
      gl.FRAGMENT_SHADER,
      `
      precision highp float;
      varying vec2 uv;
      uniform sampler2D gains;
      uniform sampler2D original;
      uniform vec4 angles;
      uniform vec2 mode;
      float readGain(vec2 offset) {
        vec2 p=(uv+offset)/vec2(4.,3.);
        return (texture2D(gains,p).r*255.-40.)/60.;
      }
      void main() {
        // Interpolate irradiance, then convert once for the display.
        vec2 pos=mix(angles.xy,angles.zw,smoothstep(.32,.74,uv.y));
        vec2 cell=min(floor(pos),vec2(2.,1.)), f=pos-cell;
        float delta=mix(
          mix(readGain(cell),readGain(cell+vec2(1.,0.)),f.x),
          mix(readGain(cell+vec2(0.,1.)),readGain(cell+vec2(1.,1.)),f.x),f.y);
        float factor=pow(1.+delta*mode.y,1./2.2);
        vec3 photo=texture2D(original,uv).rgb;
        float gray=clamp(dot(photo,vec3(.2126,.7152,.0722))*1.944-.04,0.,1.);
        vec3 base=mix(vec3(gray),photo,mode.x);
        float peak=max(.001,max(max(base.r,base.g),base.b));
        // Translate gain into a transparent overlay of the same chromaticity.
        // The original photo and all its texture stay in their native layer.
        vec3 tone=mix(vec3(1.),vec3(1.,.405,.159),mode.x);
        vec3 reflection=mix(tone,base/peak,smoothstep(.05,.22,peak));
        float a=clamp((factor-1.)*max(.145,peak)/max(.07,1.-peak),0.,.62);
        gl_FragColor=factor<1. ? vec4(0.,0.,0.,1.-factor) : vec4(reflection,a);
      }`
    )
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program))
    gl.useProgram(program)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    const xy = gl.getAttribLocation(program, 'position')
    gl.enableVertexAttribArray(xy)
    gl.vertexAttribPointer(xy, 2, gl.FLOAT, false, 0, 0)
    texture(gl, program, 'gains', 0, atlas)
    texture(gl, program, 'original', 1, crop)
    const rays = gl.getUniformLocation(program, 'angles'),
      mode = gl.getUniformLocation(program, 'mode')
    gl.disable(gl.DITHER)
    return (source) => {
      gl.uniform4fv(rays, angles(source))
      gl.uniform2f(mode, source.warm, source.amount / 255)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    }
  }

  // Equivalent path for browsers with GPU acceleration disabled.
  function cpuRenderer(crop) {
    const { w, h } = region
    const table = document.createElement('canvas')
    table.width = 4 * w
    table.height = 3 * h
    const reader = table.getContext('2d')
    reader.drawImage(atlas, 0, 0, 4 * w, 3 * h)
    const samples = reader.getImageData(0, 0, 4 * w, 3 * h).data
    const src = crop.getContext('2d').getImageData(0, 0, w, h).data
    const dest = lightingCanvas.getContext('2d')
    const buf = dest.createImageData(w, h),
      dst = buf.data
    const active = []
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const n = 4 * (x + y * 4 * w)
        for (let t = 0; t < 12; t++) {
          if (samples[n + 4 * w * ((t % 4) + 4 * h * Math.floor(t / 4))] !== 40) {
            active.push(4 * (x + y * w), n)
            break
          }
        }
      }
    return (source) => {
      const [ax, ay, bx, by] = angles(source)
      let last = -1,
        offset = 0,
        u = 0,
        v = 0
      for (let p = 0; p < active.length; p += 2) {
        const k = active[p],
          row = Math.floor(k / (4 * w))
        if (row !== last) {
          const t = smoothstep(0.32, 0.74, (row + 0.5) / h)
          const x = mix(ax, bx, t),
            y = mix(ay, by, t)
          const i = Math.min(2, Math.floor(x)),
            j = Math.min(1, Math.floor(y))
          offset = 4 * w * (i + 4 * h * j)
          u = x - i
          v = y - j
          last = row
        }
        const n = active[p + 1] + offset
        const m = n + 16 * w * h
        const value = mix(mix(samples[n], samples[n + 4 * w], u), mix(samples[m], samples[m + 4 * w], u), v)
        const factor = Math.pow(1 + (((value - 40) / 60) * source.amount) / 255, 1 / 2.2)
        const g = clamp(((0.2126 * src[k] + 0.7152 * src[k + 1] + 0.0722 * src[k + 2]) / 255) * 1.944 - 0.04)
        const peak = Math.max(0.001, mix(g, Math.max(src[k], src[k + 1], src[k + 2]) / 255, source.warm))
        const detail = smoothstep(0.05, 0.22, peak)
        for (let c = 0; c < 3; c++) {
          const tone = mix(1, c === 0 ? 1 : c === 1 ? 0.405 : 0.159, source.warm)
          dst[k + c] = factor < 1 ? 0 : 255 * mix(tone, mix(g, src[k + c] / 255, source.warm) / peak, detail)
        }
        dst[k + 3] =
          255 *
          (factor < 1
            ? 1 - factor
            : Math.min(0.62, ((factor - 1) * Math.max(0.145, peak)) / Math.max(0.07, 1 - peak)))
      }
      dest.putImageData(buf, 0, 0)
    }
  }

  function portraitLight() {
    const crop = document.createElement('canvas')
    crop.width = region.w
    crop.height = region.h
    crop.getContext('2d').drawImage(photo, -region.left, -region.top)
    const gl = lightingCanvas.getContext('webgl', {
      powerPreference: 'low-power',
      antialias: false,
      depth: false,
      premultipliedAlpha: false
    })
    let paint
    if (gl) {
      try {
        paint = gpuRenderer(gl, crop)
      } catch {
        lightingCanvas = lightingCanvas.cloneNode(false)
        lightingCanvas.dataset.renderer = 'canvas'
        return cpuRenderer(crop)
      }
      lightingCanvas.dataset.renderer = 'webgl'
      lightingCanvas.addEventListener('webglcontextlost', (e) => e.preventDefault())
      lightingCanvas.addEventListener('webglcontextrestored', () => {
        paint = gpuRenderer(gl, crop)
        if (inside) start()
      })
    } else {
      paint = cpuRenderer(crop)
      lightingCanvas.dataset.renderer = 'canvas'
    }
    return (source) => paint(source)
  }
  // An ellipse on the table is roughly 14% as tall as it is wide. Project
  // the cylinder onto that plane and clip it at the actual back edge.
  function cupLight() {
    const area = patch(220, 1118, 272, 105)
    const { left, top, w, h, source, pixels, field } = area
    const ceramic = field(),
      wood = field(),
      fill = field()
    const nx = field(),
      nz = field(),
      x = field(),
      z = field(),
      active = []
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const k = j * w + i,
          u = i + left,
          v = j + top
        x[k] = u - 355
        z[k] = (v - 1193 - 0.015 * x[k]) / 0.14
        nx[k] = Math.max(-1, Math.min(1, x[k] / 27.5))
        nz[k] = Math.sqrt(1 - nx[k] * nx[k])
        const rim = 1133 + 3 * nz[k],
          foot = 1193 + 3.8 * nz[k]
        ceramic[k] =
          (1 - smoothstep(0.91, 1.04, Math.abs(x[k]) / 27.5)) *
          windowed(rim - 2, rim + 2, foot - 1, foot + 2, v)
        const edge = 1182 + 0.015 * (u - 178)
        wood[k] =
          windowed(edge - 1, edge + 2, 1197, 1211, v) *
          (1 - ceramic[k]) *
          (1 - smoothstep(88, 130, Math.abs(x[k])))
        fill[k] = 0.16 * (1 - smoothstep(65, 171, source[4 * k]))
        if (ceramic[k] + wood[k] > 0.001) active.push(k)
      }
    return ({ px, py, amount, tint, ink }) => {
      const dir = (px - 355) / 157,
        lz = 1 / Math.hypot(1, dir),
        lx = dir * lz
      const half = Math.hypot(lx, 1 + lz)
      const length = 76 - 39 * smoothstep(35, 675, 1165 - py)
      for (let a = 0; a < active.length; a++) {
        const k = active[a]
        const diffuse = nx[k] * lx + nz[k] * lz
        const shine = smoothstep(0.96, 1, (diffuse + nz[k]) / half)
        let value = ceramic[k] * (0.265 * (diffuse - 0.36 * nx[k] - 0.57 * nz[k]) + 0.11 * shine)
        if (wood[k] > 0) {
          const t = clamp(-(x[k] * lx + z[k] * lz) / length)
          const dx = x[k] + t * lx * length,
            dz = z[k] + t * lz * length
          const softness = 7 + 14 * t
          const cast = 1 - smoothstep(27 - softness, 27 + softness, Math.sqrt(dx * dx + dz * dz))
          value += wood[k] * (fill[k] * (1 - cast) - (0.4 - 0.17 * t) * cast)
        }
        pixels[k] = (value < 0 ? ink : tint) | (((amount * Math.abs(value)) | 0) << 24)
      }
      area.draw()
    }
  }

  function prepare() {
    pass.width = photo.naturalWidth
    pass.height = photo.naturalHeight
    overlays.push(portraitLight(), cupLight())
    portrait.append(pass, lightingCanvas)
    ready = true
    if (inside) start()
  }
  // Work back through object-fit:cover so the same point on the face
  // responds under any crop, including narrow viewports.
  let sourceX, sourceY, spanX, spanY
  function measure() {
    const { width, height } = portrait.getBoundingClientRect()
    const style = getComputedStyle(photo)
    const scale = Math.max(width / photo.naturalWidth, height / photo.naturalHeight)
    spanX = width / scale
    spanY = height / scale
    sourceX = ((photo.naturalWidth - spanX) * parseFloat(style.getPropertyValue('--crop-x'))) / 100
    sourceY = (photo.naturalHeight - spanY) * parseFloat(style.getPropertyValue('--crop-y'))
    Object.assign(lightingCanvas.style, {
      left: (region.left - sourceX) * scale + 'px',
      top: (region.top - sourceY) * scale + 'px',
      width: region.w * scale + 'px',
      height: region.h * scale + 'px'
    })
  }

  function renderLight(x, y) {
    const warm = smoothstep(0.17, 0.9, light)
    const dusk = smoothstep(0.02, 0.43, light) * (1 - smoothstep(0.44, 0.9, light))
    const source = {
      px: sourceX + x * spanX,
      py: sourceY + y * spanY,
      warm,
      amount: 255 * (1 - 0.94 * dusk) * lightLevel(x),
      tint: rgb(222 + 33 * warm, 236 - 99 * warm, 245 - 182 * warm),
      ink: rgb(14, 22 - 15 * warm, 31 - 23 * warm)
    }
    for (const paint of overlays) paint(source)
  }

  let ready = false,
    inside = false,
    frame = 0,
    stamp = 0
  let x = 0,
    y = 0,
    targetX = 0,
    targetY = 0,
    prevMode = -1

  function animate(t) {
    frame = 0
    if (!inside || reduceMotion.matches) return
    const factor = 1 - Math.exp(-Math.min(Math.max(t - stamp, 1), 60) / 95)
    stamp = t
    x += (targetX - x) * factor
    y += (targetY - y) * factor
    renderLight(x, y)
    prevMode = light
    if (Math.abs(x - targetX) + Math.abs(y - targetY) > 0.0015 || (light > 0 && light < 1))
      frame = requestAnimationFrame(animate)
  }
  function start() {
    if (!ready || reduceMotion.matches) return
    pass.classList.add('present')
    if (!frame) frame = requestAnimationFrame(animate)
  }
  function move(e) {
    if (e.pointerType !== 'mouse' || reduceMotion.matches) return
    const b = portrait.getBoundingClientRect()
    targetX = (e.clientX - b.left) / b.width
    targetY = (e.clientY - b.top) / b.height
    if (!inside) {
      x = targetX
      y = targetY
    }
    inside = true
    start()
  }
  function leave() {
    inside = false
    pass.classList.remove('present')
    cancelAnimationFrame(frame)
    frame = 0
  }

  // Skip the lighting map on touch-only devices and for reduced motion.
  // Keep the original photograph usable if the optional layer cannot load.
  async function enable() {
    if (!fine.matches || reduceMotion.matches) return
    fine.removeEventListener('change', enable)
    reduceMotion.removeEventListener('change', enable)
    atlas.src = 'portrait-directions.png'
    try {
      await Promise.all([photo.decode(), atlas.decode()])
      measure()
      prepare()
    } catch (error) {
      console.warn('Portrait lighting unavailable', error)
      return
    }
    new ResizeObserver(() => {
      measure()
      if (inside) start()
    }).observe(portrait)
    // Stay in sync during day/night transitions with a stationary pointer.
    const observer = new MutationObserver(() => {
      if (inside && light !== prevMode) start()
    })
    observer.observe(root, { attributes: true, attributeFilter: ['style'] })
  }

  portrait.addEventListener('pointerenter', move)
  portrait.addEventListener('pointermove', move)
  portrait.addEventListener('pointerleave', leave)
  portrait.addEventListener('pointercancel', leave)
  window.addEventListener('blur', leave)
  reduceMotion.addEventListener('change', leave)
  fine.addEventListener('change', enable)
  reduceMotion.addEventListener('change', enable)
  enable()
})()
