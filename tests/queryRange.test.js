import { test } from 'node:test'
import assert from 'node:assert/strict'
import { confirmLongQuery, inclusiveDayCount, numericExtremes } from '../src/services/queryRange.js'

test('cuenta días inclusivos y rechaza fechas inválidas o invertidas', () => {
  assert.equal(inclusiveDayCount('2026-01-01', '2026-01-31'), 31)
  assert.equal(inclusiveDayCount('2026-01-01', '2026-02-01'), 32)
  assert.equal(inclusiveDayCount('2024-02-28', '2024-03-01'), 3)
  assert.equal(inclusiveDayCount('2026-02-30', '2026-03-01'), null)
  assert.equal(inclusiveDayCount('2026-02-01', '2026-01-31'), null)
  assert.equal(inclusiveDayCount('', ''), null)
})

test('solicita confirmación únicamente para más de 31 días y respeta la cancelación', () => {
  let calls = 0
  const cancel = message => {
    calls += 1
    assert.match(message, /32 días/)
    assert.match(message, /memoria/)
    return false
  }
  assert.equal(confirmLongQuery(31, cancel), true)
  assert.equal(calls, 0)
  assert.equal(confirmLongQuery(32, cancel), false)
  assert.equal(calls, 1)
  assert.equal(confirmLongQuery(365, () => true), true)
})

test('calcula extremos con más valores que el límite de argumentos del motor', () => {
  const values = Array.from({ length: 200_000 }, (_, i) => i - 100_000)
  assert.deepEqual(numericExtremes(values), { minimum: -100_000, maximum: 99_999 })
  assert.deepEqual(numericExtremes([]), { minimum: null, maximum: null })
})
