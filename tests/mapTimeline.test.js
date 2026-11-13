import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildTemperatureTimeline, timelineQueryDates } from '../src/services/mapTimeline.js'

const reading = (date, id_station, tempf) => ({ date: new Date(date), id_station, tempf })

test('genera 24 intervalos de una hora y calcula promedios independientes por estación', () => {
  const end = new Date('2026-01-01T10:30:00Z')
  const frames = buildTemperatureTimeline([
    reading('2025-12-31T10:29:59.999Z', 1, 100),
    reading('2025-12-31T10:30:00Z', 1, 10),
    reading('2025-12-31T11:29:59.999Z', 1, 20),
    reading('2025-12-31T11:30:00Z', 1, 30),
    reading('2025-12-31T11:45:00Z', 2, 0),
    reading('2025-12-31T11:50:00Z', 1, null),
    reading('2025-12-31T11:51:00Z', 1, NaN),
    reading('2025-12-31T11:52:00Z', 3, 100),
    reading('2026-01-01T10:30:00Z', 2, -5),
    reading('2026-01-01T10:30:00.001Z', 2, 100),
    reading('invalid', 1, 100),
  ], [1, 2], end)

  assert.equal(frames.length, 24)
  assert.equal(frames[0].start.toISOString(), '2025-12-31T10:30:00.000Z')
  assert.equal(frames[0].end.toISOString(), '2025-12-31T11:30:00.000Z')
  assert.equal(frames[0].temperatures.get(1), 15)
  assert.equal(frames[0].readingCount, 2)
  assert.equal(frames[1].temperatures.get(1), 30)
  assert.equal(frames[1].temperatures.get(2), 0)
  assert.equal(frames[1].readingCount, 2)
  assert.equal(frames[2].temperatures.size, 0)
  assert.equal(frames[23].temperatures.get(2), -5)
  assert.equal(frames[23].end.toISOString(), end.toISOString())
})

test('solicita los dos días UTC que cubren la ventana, incluso al cambiar de año', () => {
  assert.deepEqual(timelineQueryDates(new Date('2026-01-01T00:15:00Z')), {
    startDate: '2025-12-31', endDate: '2026-01-01',
  })
})
