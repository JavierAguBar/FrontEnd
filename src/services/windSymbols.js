const MIN_VECTOR = 0.05
const KNOTS_PER_METER_PER_SECOND = 1.943844492
export const WIND_SYMBOL_COLOR = 'rgba(25, 38, 42, 0.9)'
export const WIND_EXTRAPOLATED_COLOR = 'rgba(190, 25, 35, 1)'

export function windBarbParts(speed) {
  const knots = Math.round(speed * KNOTS_PER_METER_PER_SECOND / 5) * 5
  const flags = Math.floor(knots / 50)
  const remainder = knots % 50
  return { flags, full: Math.floor(remainder / 10), half: remainder % 10 >= 5 ? 1 : 0 }
}

export function windDirection(wind) {
  if (!wind || wind.east == null || wind.north == null) return null
  const magnitude = Math.hypot(wind.east, wind.north)
  return magnitude < MIN_VECTOR ? null : { x: wind.east / magnitude, y: -wind.north / magnitude }
}

function drawArrow(context, x, y, direction, length, scale, color) {
  const angle = Math.atan2(direction.y, direction.x)
  context.save()
  context.translate(x, y)
  context.rotate(angle)
  context.beginPath()
  context.moveTo(-length / 2, 0)
  context.lineTo(length / 2, 0)
  context.moveTo(length / 2 - length * 0.23, -length * 0.17)
  context.lineTo(length / 2, 0)
  context.lineTo(length / 2 - length * 0.23, length * 0.17)
  strokeDirection(context, scale, color)
  context.restore()
}

function drawBarb(context, x, y, direction, speed, scale, color) {
  const { flags, full, half } = windBarbParts(speed)
  const length = Math.max(22, 8 + flags * 6 + full * 4 + half * 4) * scale
  const step = 4 * scale
  context.save()
  context.translate(x, y)
  // El extremo con plumas apunta hacia la procedencia meteorológica.
  context.rotate(Math.atan2(-direction.y, -direction.x))
  context.beginPath()
  context.moveTo(0, 0)
  context.lineTo(length, 0)
  strokeDirection(context, scale, color)
  let position = length
  for (let index = 0; index < flags; index += 1) {
    context.beginPath()
    context.moveTo(position, 0)
    context.lineTo(position - step, -8 * scale)
    context.lineTo(position - step, 0)
    context.closePath()
    strokeDirection(context, scale, color)
    context.fill()
    position -= step * 1.4
  }
  for (let index = 0; index < full + half; index += 1) {
    const height = index < full ? 8 : 4
    context.beginPath()
    context.moveTo(position, 0)
    context.lineTo(position - step, -height * scale)
    strokeDirection(context, scale, color)
    position -= step
  }
  context.restore()
}

function strokeDirection(context, scale, color) {
  context.strokeStyle = 'rgba(255, 255, 255, 0.85)'
  context.lineWidth = 3.2 * scale
  context.stroke()
  context.strokeStyle = color
  context.lineWidth = 1.3 * scale
  context.stroke()
}

function drawFlowLine(context, x, y, sampleAt, scale, width, height, color) {
  context.beginPath()
  context.moveTo(x, y)
  let direction = null
  let steps = 0
  const stepSize = 4 * scale
  for (let step = 0; step < 10; step += 1) {
    const initial = windDirection(sampleAt(x, y))
    if (!initial) break
    const midpointX = x + initial.x * stepSize / 2
    const midpointY = y + initial.y * stepSize / 2
    if (midpointX < 0 || midpointX > width || midpointY < 0 || midpointY > height) break
    direction = windDirection(sampleAt(midpointX, midpointY))
    if (!direction) break
    x += direction.x * stepSize
    y += direction.y * stepSize
    context.lineTo(x, y)
    steps += 1
    if (x < 0 || x > width || y < 0 || y > height) break
  }
  if (steps) {
    strokeDirection(context, scale, color)
    const angle = Math.atan2(direction.y, direction.x)
    context.beginPath()
    context.moveTo(x - Math.cos(angle - 0.55) * 7 * scale, y - Math.sin(angle - 0.55) * 7 * scale)
    context.lineTo(x, y)
    context.lineTo(x - Math.cos(angle + 0.55) * 7 * scale, y - Math.sin(angle + 0.55) * 7 * scale)
    strokeDirection(context, scale, color)
  }
}

export function windSymbolSeeds(mode, width, height, scale = 1) {
  const spacing = (mode === 'barbs' ? 65 : mode === 'lines' ? 70 : 52) * scale
  const seeds = []
  let row = 0
  for (let y = spacing / 2; y < height; y += spacing) {
    for (let x = (row % 2 ? 1 : 0.5) * spacing; x < width; x += spacing) {
      seeds.push({ x, y, age: 0 })
    }
    row += 1
  }
  return seeds
}

export function drawWindSymbols(context, mode, width, height, scale, sampleAt, seeds = windSymbolSeeds(mode, width, height, scale), color = WIND_SYMBOL_COLOR) {
  if (mode === 'none' || mode === 'particles') return
  context.fillStyle = color
  context.lineWidth = Math.max(0.5, 1.1 * scale)
  context.lineCap = 'round'
  context.lineJoin = 'round'
  for (const { x, y } of seeds) {
    const wind = sampleAt(x, y)
    const direction = windDirection(wind)
    if (!direction) continue
    if (mode === 'arrows') {
      drawArrow(context, x, y, direction, 16 * scale, scale, color)
    }
    else if (mode === 'barbs') drawBarb(context, x, y, direction, wind.speed, scale, color)
    else if (mode === 'lines') drawFlowLine(context, x, y, sampleAt, scale, width, height, color)
  }
}

export function advanceWindParticle(particle, wind, seconds) {
  const direction = windDirection(wind)
  if (!direction) return false
  const speed = Math.min(55, 10 + wind.speed * 3)
  particle.x += direction.x * speed * seconds
  particle.y += direction.y * speed * seconds
  particle.age += seconds
  return true
}
