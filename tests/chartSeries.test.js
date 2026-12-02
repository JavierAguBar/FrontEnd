import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildChartSeries } from '../src/services/chartSeries.js'

const reading = (station, time, value) => ({
  id_station: station, date: new Date(`2026-01-01T${time}:00Z`), tempf: value,
})
const readings = [
  reading(1, '00:01', 0),
  reading(1, '00:02', 20),
  reading(1, '00:11', 30),
  reading(2, '00:01', 50),
  reading(2, '00:04', null),
  reading(2, '00:05', NaN),
]
const identity = value => value

test('resume los mismos promedios por estación e intervalo que se muestran en la gráfica', () => {
  const series = buildChartSeries(readings, 'tempf', identity, '2026-01-01', '2026-01-01')
  assert.deepEqual(series.points.map(point => point.value), [10, 30, 50])
  assert.equal(series.average, 30)
  assert.equal(series.minimum, 10)
  assert.equal(series.maximum, 50)
  assert.equal(series.daySpan, 1)
})

test('usa intervalos de una hora para periodos mayores de dos días y convierte unidades', () => {
  const series = buildChartSeries(readings, 'tempf', value => value == null ? value : value * 1.8 + 32, '2026-01-01', '2026-01-03')
  assert.deepEqual(series.points.map(point => point.value), [62, 122])
  assert.equal(series.average, 92)
  assert.equal(series.minimum, 62)
  assert.equal(series.maximum, 122)
  assert.equal(series.daySpan, 3)
})

test('distingue periodos de dos días y maneja datos ausentes y rangos inválidos', () => {
  const series = buildChartSeries(readings, 'tempf', identity, '2026-01-01', '2026-01-02')
  assert.equal(series.points.length, 3)
  assert.deepEqual(buildChartSeries([], 'tempf', identity, '2026-01-01', '2026-01-01'), {
    daySpan: 1, points: [], average: null, minimum: null, maximum: null,
  })
  assert.throws(() => buildChartSeries([], 'tempf', identity, '2026-01-02', '2026-01-01'), /periodo/)
})
