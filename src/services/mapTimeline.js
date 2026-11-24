const HOUR_MS = 60 * 60 * 1000
const HOURS = 24
const MAX_TEMPERATURE_GAP_MS = HOUR_MS

export function buildTemperatureTimeline(readings, stationIds, endTime) {
  const end = endTime.getTime()
  const start = end - HOURS * HOUR_MS
  const allowedStations = new Set(stationIds)
  const frames = Array.from({ length: HOURS }, (_, index) => ({
    start: new Date(start + index * HOUR_MS),
    end: new Date(start + (index + 1) * HOUR_MS),
    temperatureTime: new Date(start + (index + 0.5) * HOUR_MS),
    temperatures: new Map(),
    readingCount: 0,
    winds: new Map(),
    windReadingCount: 0,
  }))

  const temperatureReadings = new Map()
  for (const reading of readings) {
    const time = reading.date.getTime()
    if (Number.isFinite(time) && allowedStations.has(reading.id_station)
      && reading.id_station !== 10 && Number.isFinite(reading.tempf)) {
      if (!temperatureReadings.has(reading.id_station)) temperatureReadings.set(reading.id_station, [])
      temperatureReadings.get(reading.id_station).push({ time, value: reading.tempf })
    }
    if (!Number.isFinite(time) || time < start || time > end
      || !allowedStations.has(reading.id_station)) continue
    const index = Math.min(Math.floor((time - start) / HOUR_MS), HOURS - 1)
    const frame = frames[index]
    if (Number.isFinite(reading.tempf)) {
      frame.readingCount += 1
    }
    if (Number.isFinite(reading.windspeedmph) && reading.windspeedmph >= 0) {
      const total = frame.winds.get(reading.id_station) || { sum: 0, count: 0, east: 0, north: 0, vectorCount: 0 }
      total.sum += reading.windspeedmph
      total.count += 1
      const direction = reading.winddir
      if (reading.windspeedmph === 0 || (Number.isFinite(direction) && direction >= 0 && direction <= 360)) {
        const radians = reading.windspeedmph === 0 ? 0 : direction * Math.PI / 180
        total.east -= reading.windspeedmph * Math.sin(radians)
        total.north -= reading.windspeedmph * Math.cos(radians)
        total.vectorCount += 1
      }
      frame.winds.set(reading.id_station, total)
      frame.windReadingCount += 1
    }
  }

  for (const [stationId, values] of temperatureReadings) {
    values.sort((a, b) => a.time - b.time)
    let index = 0
    for (const frame of frames) {
      // Dos puntos de Lagrange equivalen a interpolación lineal; no se extrapola.
      const target = frame.temperatureTime.getTime()
      while (index < values.length && values[index].time < target) index += 1
      if (index < values.length && values[index].time === target) {
        frame.temperatures.set(stationId, values[index].value)
      } else if (index > 0 && index < values.length) {
        const before = values[index - 1]
        const after = values[index]
        const gap = after.time - before.time
        if (gap <= MAX_TEMPERATURE_GAP_MS) {
          frame.temperatures.set(stationId, before.value + (target - before.time) / gap * (after.value - before.value))
        }
      }
    }
  }
  for (const frame of frames) {
    for (const [stationId, total] of frame.winds) {
      const east = total.vectorCount ? total.east / total.vectorCount : null
      const north = total.vectorCount ? total.north / total.vectorCount : null
      const winddir = east != null && Math.hypot(east, north) >= 0.05
        ? (Math.atan2(-east, -north) * 180 / Math.PI + 360) % 360
        : null
      frame.winds.set(stationId, { windspeedmph: total.sum / total.count, east, north, winddir })
    }
  }
  return frames
}

export function timelineQueryDates(endTime) {
  return {
    startDate: new Date(endTime.getTime() - (HOURS + 1) * HOUR_MS).toISOString().slice(0, 10),
    endDate: endTime.toISOString().slice(0, 10),
  }
}
