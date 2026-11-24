export function windSamples(stations, readings) {
  return stations.flatMap(station => {
    const reading = readings.get(Number(station.id_station))
    const speed = reading?.windspeedmph
    const latitude = Number(station.latitude)
    const longitude = Number(station.longitude)
    if (!Number.isFinite(speed) || speed < 0 || !Number.isFinite(latitude) || !Number.isFinite(longitude)) return []

    const direction = reading.winddir
    const hasDirection = Number.isFinite(direction) && direction >= 0 && direction <= 360
    const radians = direction * Math.PI / 180
    return [{
      latitude,
      longitude,
      speed,
      east: 'east' in reading ? reading.east : speed === 0 ? 0 : hasDirection ? -speed * Math.sin(radians) : null,
      north: 'north' in reading ? reading.north : speed === 0 ? 0 : hasDirection ? -speed * Math.cos(radians) : null,
    }]
  })
}

export function interpolateWind(samples, latitude, longitude) {
  let speedSum = 0
  let speedWeight = 0
  let eastSum = 0
  let northSum = 0
  let directionWeight = 0
  for (const sample of samples) {
    const latKm = (sample.latitude - latitude) * 111.32
    const lonKm = (sample.longitude - longitude) * 111.32 * Math.cos(latitude * Math.PI / 180)
    const distanceSquared = latKm ** 2 + lonKm ** 2
    const weight = 1 / Math.max(distanceSquared, 0.000001)
    speedSum += sample.speed * weight
    speedWeight += weight
    if (sample.east != null && sample.north != null) {
      eastSum += sample.east * weight
      northSum += sample.north * weight
      directionWeight += weight
    }
  }
  if (!speedWeight) return null
  return {
    speed: speedSum / speedWeight,
    east: directionWeight ? eastSum / directionWeight : null,
    north: directionWeight ? northSum / directionWeight : null,
  }
}
