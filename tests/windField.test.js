import { test } from 'node:test'
import assert from 'node:assert/strict'
import { interpolateWind, windSamples } from '../src/services/windField.js'

const stations = [
  { id_station: 1, latitude: 0, longitude: 0 },
  { id_station: 2, latitude: 0, longitude: 2 },
]

test('convierte dirección meteorológica de procedencia en vector hacia donde sopla', () => {
  const samples = windSamples(stations, new Map([
    [1, { windspeedmph: 4, winddir: 0 }],
    [2, { windspeedmph: 2, winddir: 90 }],
  ]))
  assert.ok(Math.abs(samples[0].east) < 1e-10)
  assert.equal(samples[0].north, -4)
  assert.equal(samples[1].east, -2)
  assert.ok(Math.abs(samples[1].north) < 1e-10)
  const middle = interpolateWind(samples, 0, 1)
  assert.equal(middle.speed, 3)
  assert.equal(middle.east, -1)
  assert.equal(middle.north, -2)
})

test('interpola direcciones alrededor del norte y no promedia grados directamente', () => {
  const samples = windSamples(stations, new Map([
    [1, { windspeedmph: 2, winddir: 350 }],
    [2, { windspeedmph: 2, winddir: 10 }],
  ]))
  const middle = interpolateWind(samples, 0, 1)
  assert.ok(Math.abs(middle.east) < 1e-10)
  assert.ok(middle.north < -1.9)
})

test('maneja calma, dirección ausente, valores inválidos y ausencia de lecturas', () => {
  const samples = windSamples(stations, new Map([
    [1, { windspeedmph: 0, winddir: null }],
    [2, { windspeedmph: 4, winddir: null }],
  ]))
  assert.equal(samples[0].north, 0)
  assert.equal(samples[1].north, null)
  assert.equal(interpolateWind([samples[1]], 0, 2).east, null)
  assert.equal(interpolateWind([], 0, 0), null)
  assert.equal(windSamples(stations, new Map([
    [1, { windspeedmph: -1, winddir: 0 }],
    [2, { windspeedmph: NaN, winddir: 0 }],
  ])).length, 0)
  assert.equal(windSamples(stations, new Map([[1, { windspeedmph: 2, winddir: 361 }]]))[0].east, null)
})
