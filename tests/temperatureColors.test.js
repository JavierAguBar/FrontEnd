import { test } from 'node:test'
import assert from 'node:assert/strict'
import { TEMPERATURE_BAND_COUNT, TEMPERATURE_COLORS, TEMPERATURE_LEGEND, TEMPERATURE_RASTER_SIZE, temperatureColor } from '../src/services/temperatureColors.js'

test('temperatura usa bandas más finas y limita valores fuera de escala', () => {
  assert.equal(TEMPERATURE_BAND_COUNT, 17)
  assert.equal(TEMPERATURE_COLORS.length, 17)
  assert.equal(TEMPERATURE_RASTER_SIZE, 300)
  assert.deepEqual(temperatureColor(-1), TEMPERATURE_COLORS[0])
  for (let index = 0; index < TEMPERATURE_BAND_COUNT; index++) {
    assert.deepEqual(temperatureColor((index + 0.1) / TEMPERATURE_BAND_COUNT), TEMPERATURE_COLORS[index])
    assert.deepEqual(temperatureColor((index + 0.9) / TEMPERATURE_BAND_COUNT), TEMPERATURE_COLORS[index])
  }
  assert.deepEqual(temperatureColor(1), TEMPERATURE_COLORS[16])
  assert.deepEqual(temperatureColor(2), TEMPERATURE_COLORS[16])
  assert.deepEqual(TEMPERATURE_COLORS[1], [35, 39, 109])
  assert.equal(new Set(TEMPERATURE_COLORS.map(color => color.join(','))).size, TEMPERATURE_BAND_COUNT)
})

test('la leyenda utiliza los mismos colores e intervalos que la capa', () => {
  for (const [index, color] of TEMPERATURE_COLORS.entries()) {
    assert.ok(TEMPERATURE_LEGEND.includes(`rgb(${color.join(', ')}) ${index * 100 / TEMPERATURE_BAND_COUNT}% ${(index + 1) * 100 / TEMPERATURE_BAND_COUNT}%`))
  }
})
