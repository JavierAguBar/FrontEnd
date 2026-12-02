import { inclusiveDayCount, numericExtremes } from './queryRange.js'

export function buildChartSeries(readings, field, convertValue, startDate, endDate) {
  const daySpan = inclusiveDayCount(startDate, endDate)
  if (daySpan == null) throw new Error('El periodo de la gráfica no es válido.')
  const bucketSize = daySpan > 2 ? 60 * 60 * 1000 : 10 * 60 * 1000
  const grouped = new Map()

  for (const reading of readings) {
    const value = convertValue(reading[field])
    if (!Number.isFinite(value)) continue
    const bucket = Math.floor(reading.date.getTime() / bucketSize) * bucketSize
    const key = `${reading.id_station}:${bucket}`
    const current = grouped.get(key) || { stationId: reading.id_station, bucket, total: 0, count: 0 }
    current.total += value
    current.count += 1
    grouped.set(key, current)
  }

  const points = [...grouped.values()].map(item => ({
    stationId: item.stationId,
    bucket: item.bucket,
    value: item.total / item.count,
  }))
  const values = points.map(point => point.value)
  return {
    daySpan,
    points,
    average: values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null,
    ...numericExtremes(values),
  }
}
