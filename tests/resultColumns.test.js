import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_RESULT_COLUMNS, RESULT_COLUMNS } from '../src/services/resultColumns.js'

test('incluye los datos meteorológicos registrados sin metadatos técnicos', () => {
  const fields = RESULT_COLUMNS.map(column => column.field).filter(Boolean)
  assert.deepEqual(new Set(fields), new Set([
    'tempf', 'tempinf', 'dewPoint', 'dewPointin', 'feelsLike', 'feelsLikein',
    'humidity', 'humidityin', 'windspeedmph', 'windgustmph', 'maxdailygust',
    'winddir', 'winddir_avg10m', 'hourlyrainin', 'eventrainin', 'dailyrainin',
    'weeklyrainin', 'monthlyrainin', 'yearlyrainin', 'totalrainin',
    'baromrelin', 'baromabsin', 'lastRain',
  ]))
  assert.equal(new Set(RESULT_COLUMNS.map(column => column.key)).size, RESULT_COLUMNS.length)
  assert.equal(new Set(fields).size, fields.length)
  assert.deepEqual(DEFAULT_RESULT_COLUMNS, ['date', 'station', 'wind', 'direction', 'temperature', 'humidity'])
  assert.ok(DEFAULT_RESULT_COLUMNS.every(key => RESULT_COLUMNS.some(column => column.key === key)))
})
