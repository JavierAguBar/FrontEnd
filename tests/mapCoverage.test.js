import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { approximateCityArea, stationCoverage } from '../src/services/mapCoverage.js'

let server
let isInsideBoundary
before(async () => {
  server = await createServer({ server: { middlewareMode: true, ws: false }, appType: 'custom' })
  ;({ isInsideBoundary } = await server.ssrLoadModule('/src/services/mapBoundary.js'))
})
after(async () => { await server?.close() })

const sample = (longitude, latitude) => ({ longitude, latitude })

test('la envolvente incluye estaciones y puntos interiores, pero no extrapola', () => {
  const coverage = stationCoverage([
    sample(0, 0), sample(4, 0), sample(0, 4), sample(1, 1), sample(0, 0),
  ])
  assert.equal(coverage.geometry.coordinates[0].length, 4)
  assert.ok(isInsideBoundary(coverage, 0, 0))
  assert.ok(isInsideBoundary(coverage, 2, 0))
  assert.ok(isInsideBoundary(coverage, 1, 1))
  assert.ok(!isInsideBoundary(coverage, 3, 3))
  assert.ok(!isInsideBoundary(coverage, -0.1, 1))
})

test('sin tres ubicaciones válidas distintas y no alineadas no hay cobertura', () => {
  assert.equal(stationCoverage([]), null)
  assert.equal(stationCoverage([sample(0, 0), sample(1, 1), sample(1, 1)]), null)
  assert.equal(stationCoverage([sample(0, 0), sample(1, 1), sample(2, 2)]), null)
  assert.equal(stationCoverage([sample(0, 0), sample(1, 0), sample(NaN, 1)]), null)
})

test('la cobertura cambia con las estaciones disponibles', () => {
  const stations = [sample(0, 0), sample(4, 0), sample(4, 4), sample(0, 4)]
  assert.ok(isInsideBoundary(stationCoverage(stations), 1, 3))
  assert.ok(!isInsideBoundary(stationCoverage(stations.slice(0, 3)), 1, 3))
})

test('el área aproximada usa todas las estaciones y amplía un kilómetro por lado', () => {
  const stations = [sample(-88.3, 18.5), sample(-88.29, 18.5), sample(-88.3, 18.51)]
  const area = approximateCityArea(stations)
  const ring = area.geometry.coordinates[0]
  const latMargin = 1 / 111.32
  const lonMargin = latMargin / Math.cos(18.505 * Math.PI / 180)
  assert.ok(Math.abs(ring[0][0] - (-88.3 - lonMargin)) < 1e-12)
  assert.ok(Math.abs(ring[0][1] - (18.5 - latMargin)) < 1e-12)
  assert.ok(Math.abs(ring[2][0] - (-88.29 + lonMargin)) < 1e-12)
  assert.ok(Math.abs(ring[2][1] - (18.51 + latMargin)) < 1e-12)
  assert.ok(isInsideBoundary(area, -88.29, 18.51))
  assert.ok(!isInsideBoundary(area, -88.2, 18.5))
  assert.equal(approximateCityArea([sample(0, 0), sample(1, 1), { latitude: null, longitude: null }]), null)
})
