import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseScaleBounds } from '../src/services/mapScale.js'

test('acepta escalas numéricas, incluidos cero y temperaturas negativas', () => {
  assert.deepEqual(parseScaleBounds({ minimum: '-5.5', maximum: '30.25' }, 'temperature'), { minimum: -5.5, maximum: 30.25 })
  assert.deepEqual(parseScaleBounds({ minimum: '0', maximum: '10' }, 'wind'), { minimum: 0, maximum: 10 })
})

test('rechaza valores vacíos, inválidos o rangos imposibles', () => {
  for (const bounds of [
    { minimum: '', maximum: '10' },
    { minimum: 'no', maximum: '10' },
    { minimum: '5', maximum: '5' },
    { minimum: '10', maximum: '5' },
    { minimum: '-1e308', maximum: '1e308' },
  ]) {
    assert.ok(parseScaleBounds(bounds, 'temperature').error)
  }
  assert.ok(parseScaleBounds({ minimum: '-1', maximum: '5' }, 'wind').error)
})
