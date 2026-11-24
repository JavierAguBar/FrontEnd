import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildTemperatureTimeline, timelineQueryDates } from '../src/services/mapTimeline.js'

const reading = (date, id_station, tempf) => ({ date: new Date(date), id_station, tempf })

test('interpola el punto medio con lecturas válidas sin extrapolar ni incluir la estación 10', () => {
  const end = new Date('2026-01-01T10:30:00Z')
  const frames = buildTemperatureTimeline([
    reading('2025-12-31T10:30:00Z', 1, 10),
    reading('2025-12-31T11:30:00Z', 1, 20),
    reading('2025-12-31T12:00:00Z', 2, 0),
    reading('2025-12-31T11:29:59Z', 3, 1),
    reading('2025-12-31T12:30:01Z', 3, 3),
    reading('2025-12-31T11:00:00Z', 10, 99),
    reading('2025-12-31T11:00:00Z', 1, null),
    reading('2025-12-31T11:00:00Z', 1, NaN),
    reading('invalid', 1, 100),
  ], [1, 2, 3, 10], end)

  assert.equal(frames.length, 24)
  assert.equal(frames[0].start.toISOString(), '2025-12-31T10:30:00.000Z')
  assert.equal(frames[0].end.toISOString(), '2025-12-31T11:30:00.000Z')
  assert.equal(frames[0].temperatures.get(1), 15)
  assert.equal(frames[0].temperatureTime.toISOString(), '2025-12-31T11:00:00.000Z')
  assert.equal(frames[0].readingCount, 3)
  assert.equal(frames[1].temperatures.has(1), false)
  assert.equal(frames[1].temperatures.get(2), 0)
  assert.equal(frames[1].temperatures.has(3), false)
  assert.equal(frames[0].temperatures.has(10), false)
  assert.equal(frames[23].temperatures.size, 0)
  assert.equal(frames[23].end.toISOString(), end.toISOString())
})

test('incluye una hora anterior para interpolar incluso al cambiar de año', () => {
  assert.deepEqual(timelineQueryDates(new Date('2026-01-01T00:15:00Z')), {
    startDate: '2025-12-30', endDate: '2026-01-01',
  })
})

test('agrupa velocidad y dirección vectorial por hora sin mezclar estaciones ni intervalos', () => {
    const end = new Date('2026-01-01T10:30:00Z')
    const wind = (date, id_station, windspeedmph, winddir) => ({ date: new Date(date), id_station, windspeedmph, winddir })
    const frames = buildTemperatureTimeline([
      wind('2025-12-31T10:29:59Z', 1, 100, 0),
      wind('2025-12-31T10:30:00Z', 1, 4, 350),
      wind('2025-12-31T11:29:59Z', 1, 4, 10),
      wind('2025-12-31T11:29:59Z', 1, 1, null),
      wind('2025-12-31T11:29:59Z', 2, 0, NaN),
      wind('2025-12-31T11:29:59Z', 2, -1, 0),
      wind('2025-12-31T11:29:59Z', 3, 5, 0),
      wind('2025-12-31T11:30:00Z', 1, 2, 90),
      wind('2026-01-01T10:30:00Z', 2, 3, null),
      wind('2026-01-01T10:30:00.001Z', 2, 100, 0),
    ], [1, 2], end)
    const first = frames[0].winds.get(1)
    assert.equal(first.windspeedmph, 3)
    assert.ok(Math.abs(first.east) < 1e-10)
    assert.ok(first.north < -3.9)
    assert.ok(first.winddir < 0.001 || first.winddir > 359.999)
    assert.equal(frames[0].windReadingCount, 4)
    assert.equal(frames[0].winds.get(2).north, 0)
    assert.equal(frames[0].winds.get(2).winddir, null)
    assert.equal(frames[1].winds.get(1).windspeedmph, 2)
    assert.equal(frames[2].winds.size, 0)
    assert.equal(frames[23].winds.get(2).east, null)
})

test('direcciones opuestas anulan el vector sin inventar una dirección', () => {
    const frames = buildTemperatureTimeline([
      { date: new Date('2026-01-01T09:35:00Z'), id_station: 1, windspeedmph: 2, winddir: 0 },
      { date: new Date('2026-01-01T09:40:00Z'), id_station: 1, windspeedmph: 2, winddir: 180 },
    ], [1], new Date('2026-01-01T10:30:00Z'))
    const value = frames[23].winds.get(1)
    assert.equal(value.windspeedmph, 2)
    assert.equal(value.winddir, null)
    assert.ok(Math.hypot(value.east, value.north) < 1e-10)
})
