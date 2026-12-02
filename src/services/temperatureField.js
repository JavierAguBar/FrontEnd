export function temperatureSamples(stations, temperatures) {
  return stations.flatMap(station => {
    const temperature = temperatures?.get(Number(station.id_station))
    const latitude = Number(station.latitude)
    const longitude = Number(station.longitude)
    if (!Number.isFinite(temperature) || !Number.isFinite(latitude) || !Number.isFinite(longitude)) return []
    return [{ latitude, longitude, temperature }]
  })
}

export function interpolateTemperature(samples, latitude, longitude) {
  if (samples.length < 3) return null
  let weightedTemperature = 0
  let totalWeight = 0
  const longitudeScale = Math.cos(latitude * Math.PI / 180)
  for (const sample of samples) {
    const latitudeDistance = (sample.latitude - latitude) * 111.32
    const longitudeDistance = (sample.longitude - longitude) * 111.32 * longitudeScale
    const distanceSquared = latitudeDistance ** 2 + longitudeDistance ** 2
    if (distanceSquared < 1e-12) return sample.temperature
    const weight = 1 / distanceSquared
    weightedTemperature += sample.temperature * weight
    totalWeight += weight
  }
  return weightedTemperature / totalWeight
}
