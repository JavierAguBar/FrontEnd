import { test } from 'node:test'
import assert from 'node:assert/strict'
import { interpolateTemperature, temperatureSamples } from '../src/services/temperatureField.js'

test('usa las estaciones con temperaturas válidas y el mismo cálculo para cualquier punto', () => {
  const samples = temperatureSamples([
    { id_station: 1, latitude: 0, longitude: 0 },
    { id_station: 2, latitude: 0, longitude: 2 },
    { id_station: 3, latitude: 0, longitude: 1 },
    { id_station: 4, latitude: 'inválida', longitude: 1 },
  ], new Map([[1, 10], [2, 20], [3, 30], [4, 40]]))
  assert.equal(samples.length, 3)
  assert.equal(interpolateTemperature(samples, 0, 1), 30)
  assert.ok(Math.abs(interpolateTemperature(samples, 0, 0.5) - 20) < 1e-10)
  assert.equal(interpolateTemperature(samples.slice(0, 2), 0, 1), null)
  assert.deepEqual(temperatureSamples([], undefined), [])
})
