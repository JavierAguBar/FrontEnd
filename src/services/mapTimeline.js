const HOUR_MS = 60 * 60 * 1000
const HOURS = 24

export function buildTemperatureTimeline(readings, stationIds, endTime) {
  const end = endTime.getTime()
  const start = end - HOURS * HOUR_MS
  const allowedStations = new Set(stationIds)
  const frames = Array.from({ length: HOURS }, (_, index) => ({
    start: new Date(start + index * HOUR_MS),
    end: new Date(start + (index + 1) * HOUR_MS),
    temperatures: new Map(),
    readingCount: 0,
  }))

  for (const reading of readings) {
    const time = reading.date.getTime()
    if (!Number.isFinite(time) || time < start || time > end
      || !allowedStations.has(reading.id_station) || !Number.isFinite(reading.tempf)) continue
    const index = Math.min(Math.floor((time - start) / HOUR_MS), HOURS - 1)
    const frame = frames[index]
    const total = frame.temperatures.get(reading.id_station) || { sum: 0, count: 0 }
    total.sum += reading.tempf
    total.count += 1
    frame.temperatures.set(reading.id_station, total)
    frame.readingCount += 1
  }

  for (const frame of frames) {
    for (const [stationId, total] of frame.temperatures) {
      frame.temperatures.set(stationId, total.sum / total.count)
    }
  }
  return frames
}

export function timelineQueryDates(endTime) {
  return {
    startDate: new Date(endTime.getTime() - HOURS * HOUR_MS).toISOString().slice(0, 10),
    endDate: endTime.toISOString().slice(0, 10),
  }
}
