import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { approximateCityArea, stationCoverage } from '../src/services/mapCoverage.js'

let server
let interpolatedValueAt

before(async () => {
  server = await createServer({ server: { middlewareMode: true, ws: false }, appType: 'custom' })
  ;({ interpolatedValueAt } = await server.ssrLoadModule('/src/services/mapPoint.js'))
})

after(async () => {
  await server?.close()
})

const point = {
  latitude: 18.5024,
  longitude: -88.2958,
  layer: 'temperature',
  loading: false,
  failed: false,
  layerAvailable: true,
  temperatureSamples: [
    { latitude: 18.5024, longitude: -88.2958, temperature: 25 },
    { latitude: 18.51, longitude: -88.30, temperature: 20 },
    { latitude: 18.52, longitude: -88.29, temperature: 30 },
  ],
  windSamples: [
    { latitude: 18.5024, longitude: -88.2958, speed: 0, east: 0, north: 0 },
    { latitude: 18.51, longitude: -88.30, speed: 0, east: 0, north: 0 },
    { latitude: 18.52, longitude: -88.29, speed: 0, east: 0, north: 0 },
  ],
}
point.coverage = stationCoverage(point.temperatureSamples)
point.area = approximateCityArea(point.temperatureSamples)

test('obtiene temperatura y viento en el punto sin descartar el cero', () => {
  assert.deepEqual(interpolatedValueAt(point), { status: 'temperature', value: 25, extrapolated: false })
  assert.deepEqual(interpolatedValueAt({ ...point, layer: 'wind' }), { status: 'wind', value: 0, extrapolated: false })
})

test('advierte sobre valores extrapolados para ambas capas', () => {
  const outside = { ...point, latitude: 18.51, longitude: -88.29 }
  const temperature = interpolatedValueAt(outside)
  const wind = interpolatedValueAt({ ...outside, layer: 'wind' })
  assert.equal(temperature.status, 'temperature')
  assert.equal(temperature.extrapolated, true)
  assert.ok(Number.isFinite(temperature.value))
  assert.deepEqual(wind, { status: 'wind', value: 0, extrapolated: true })
})

test('no inventa valores fuera del área, sin capa o sin datos disponibles', () => {
  assert.deepEqual(interpolatedValueAt({ ...point, longitude: -88.23 }), { status: 'outside-area' })
  assert.deepEqual(interpolatedValueAt({ ...point, layer: 'none' }), { status: 'no-layer' })
  assert.deepEqual(interpolatedValueAt({ ...point, loading: true }), { status: 'loading' })
  assert.deepEqual(interpolatedValueAt({ ...point, failed: true }), { status: 'unavailable' })
  assert.deepEqual(interpolatedValueAt({ ...point, layerAvailable: false }), { status: 'unavailable' })
  assert.deepEqual(interpolatedValueAt({ ...point, coverage: null }), { status: 'unavailable' })
  assert.deepEqual(interpolatedValueAt({ ...point, temperatureSamples: [] }), { status: 'unavailable' })
  assert.deepEqual(interpolatedValueAt({ ...point, layer: 'wind', windSamples: [] }), { status: 'unavailable' })
})

test('muestra valores dentro de la cobertura aunque el punto quede fuera del antiguo límite administrativo', () => {
  const temperatureSamples = [
    { latitude: 18.5592, longitude: -88.2574, temperature: 24 },
    { latitude: 18.56, longitude: -88.26, temperature: 25 },
    { latitude: 18.562, longitude: -88.255, temperature: 26 },
  ]
  const coverage = stationCoverage(temperatureSamples)
  const area = approximateCityArea(temperatureSamples)
  assert.deepEqual(interpolatedValueAt({
    ...point, latitude: 18.5592, longitude: -88.2574, temperatureSamples, coverage, area,
  }), { status: 'temperature', value: 24, extrapolated: false })
})
