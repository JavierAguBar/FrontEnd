import { test } from 'node:test'
import assert from 'node:assert/strict'
import { advanceWindParticle, drawWindSymbols, WIND_EXTRAPOLATED_COLOR, WIND_SYMBOL_COLOR, windBarbParts, windDirection, windSymbolSeeds } from '../src/services/windSymbols.js'

test('descompone barbas en banderines y plumas según nudos redondeados', () => {
  const ms = knots => knots / 1.943844492
  assert.deepEqual(windBarbParts(ms(2)), { flags: 0, full: 0, half: 0 })
  assert.deepEqual(windBarbParts(ms(5)), { flags: 0, full: 0, half: 1 })
  assert.deepEqual(windBarbParts(ms(10)), { flags: 0, full: 1, half: 0 })
  assert.deepEqual(windBarbParts(ms(65)), { flags: 1, full: 1, half: 1 })
})

test('las partículas se mueven hacia el vector, sin inventar dirección en calma', () => {
  const particle = { x: 10, y: 10, age: 0 }
  assert.deepEqual(windDirection({ east: 0, north: -2 }), { x: 0, y: 1 })
  assert.equal(advanceWindParticle(particle, { east: 0, north: -2, speed: 2 }, 1), true)
  assert.equal(particle.y, 26)
  assert.equal(particle.age, 1)
  assert.equal(advanceWindParticle(particle, { east: null, north: null, speed: 2 }, 1), false)
  assert.equal(advanceWindParticle(particle, { east: 0, north: 0, speed: 0 }, 1), false)
})

test('los modos dibujan símbolos diferentes y solo colores no dibuja dirección', () => {
  const makeContext = () => {
    const calls = []
    const context = { calls }
    for (const name of ['save', 'restore', 'translate', 'rotate', 'beginPath', 'moveTo', 'lineTo', 'stroke', 'closePath', 'fill']) {
      context[name] = (...args) => calls.push([name, ...args])
    }
    return context
  }
  const sample = () => ({ speed: 30, east: 1, north: 0 })
  const arrow = makeContext()
  const barb = makeContext()
  const lines = makeContext()
  const none = makeContext()
  drawWindSymbols(arrow, 'arrows', 30, 30, 1, sample)
  drawWindSymbols(barb, 'barbs', 80, 80, 1, sample)
  drawWindSymbols(lines, 'lines', 100, 100, 1, sample)
  drawWindSymbols(none, 'none', 30, 30, 1, sample)
  assert.ok(Math.abs(arrow.calls.find(call => call[0] === 'rotate')[1]) < 1e-10)
  assert.equal(Math.abs(barb.calls.find(call => call[0] === 'rotate')[1]), Math.PI)
  assert.ok(barb.calls.some(call => call[0] === 'fill'))
  assert.ok(lines.calls.filter(call => call[0] === 'lineTo').length > arrow.calls.filter(call => call[0] === 'lineTo').length)
  assert.deepEqual(none.calls, [])
  const missing = makeContext()
  drawWindSymbols(missing, 'arrows', 30, 30, 1, () => ({ east: null, north: null }))
  assert.equal(missing.calls.length, 0)
})

test('las líneas siguen el campo interpolado y muestran una punta en el sentido del viento', () => {
  const calls = []
  const context = {}
  for (const name of ['beginPath', 'moveTo', 'lineTo', 'stroke']) {
    context[name] = (...args) => calls.push([name, ...args])
  }
  const sample = x => ({ speed: 2, east: 1, north: -(x - 35) / 30 })
  drawWindSymbols(context, 'lines', 100, 70, 1, sample)
  const start = calls.find(call => call[0] === 'moveTo')
  const segments = calls.filter(call => call[0] === 'lineTo')
  assert.ok(segments.length >= 10)
  assert.ok(segments[9][1] > start[1])
  assert.ok(segments[9][2] > start[2])
  assert.deepEqual(segments.at(-2).slice(1), segments[9].slice(1))
  assert.equal(calls.filter(call => call[0] === 'stroke').length, 4)
})

test('las líneas no inventan trayectorias sin dirección y se detienen al perderla', () => {
  const calls = []
  const context = {}
  for (const name of ['beginPath', 'moveTo', 'lineTo', 'stroke']) {
    context[name] = (...args) => calls.push([name, ...args])
  }
  drawWindSymbols(context, 'lines', 70, 70, 1, x => x < 42 ? { speed: 1, east: 1, north: 0 } : null)
  const segments = calls.filter(call => call[0] === 'lineTo')
  assert.ok(segments.length > 2)
  assert.ok(segments[0][1] <= 42)
  assert.equal(calls.filter(call => call[0] === 'stroke').length, 4)
})

test('las posiciones animadas mueven las barbas a favor del viento y conservan su orientación de procedencia', () => {
  const calls = []
  const context = {}
  for (const name of ['save', 'restore', 'translate', 'rotate', 'beginPath', 'moveTo', 'lineTo', 'stroke', 'closePath', 'fill']) {
    context[name] = (...args) => calls.push([name, ...args])
  }
  const wind = { speed: 10, east: 1, north: 0 }
  const seeds = windSymbolSeeds('barbs', 80, 80)
  assert.equal(seeds.length, 1)
  const start = seeds[0].x
  assert.equal(advanceWindParticle(seeds[0], wind, 0.5), true)
  drawWindSymbols(context, 'barbs', 80, 80, 1, () => wind, seeds)
  assert.ok(calls.find(call => call[0] === 'translate')[1] > start)
  assert.equal(Math.abs(calls.find(call => call[0] === 'rotate')[1]), Math.PI)
  assert.ok(calls.filter(call => call[0] === 'stroke').length >= 2)
})

test('los símbolos admiten rojo para extrapolaciones y conservan el color normal', () => {
  for (const mode of ['arrows', 'barbs', 'lines']) {
    for (const color of [WIND_SYMBOL_COLOR, WIND_EXTRAPOLATED_COLOR]) {
      const strokes = []
      const fills = []
      const context = {
        stroke() { strokes.push(this.strokeStyle) },
        fill() { fills.push(this.fillStyle) },
      }
      for (const name of ['save', 'restore', 'translate', 'rotate', 'beginPath', 'moveTo', 'lineTo', 'closePath']) {
        context[name] = () => {}
      }
      drawWindSymbols(context, mode, 100, 100, 1, () => ({ speed: 30, east: 1, north: 0 }), [{ x: 30, y: 30 }], color)
      assert.ok(strokes.includes(color), `${mode}: color de trazo`)
      if (mode === 'barbs') assert.ok(fills.includes(color), 'color del banderín')
    }
  }
})
