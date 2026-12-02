export function stationCoverage(samples) {
  const points = samples
    .filter(sample => Number.isFinite(sample.longitude) && Number.isFinite(sample.latitude))
    .map(sample => [sample.longitude, sample.latitude])
    .sort((a, b) => a[0] - b[0] || a[1] - b[1])
    .filter((point, index, sorted) => index === 0 || point[0] !== sorted[index - 1][0] || point[1] !== sorted[index - 1][1])

  if (points.length < 3) return null
  const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
  const half = ordered => {
    const result = []
    for (const point of ordered) {
      while (result.length >= 2 && cross(result.at(-2), result.at(-1), point) <= 0) result.pop()
      result.push(point)
    }

    return result
  }
  const lower = half(points)
  const upper = half([...points].reverse())
  const ring = [...lower.slice(0, -1), ...upper.slice(0, -1)]
  if (ring.length < 3) return null
  ring.push(ring[0])
  return { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } }
}

export function approximateCityArea(stations) {
  const points = stations.flatMap(station => {
    if (station.latitude == null || station.latitude === '' || station.longitude == null || station.longitude === '') return []
    const latitude = Number(station.latitude)
    const longitude = Number(station.longitude)
    return Number.isFinite(latitude) && Number.isFinite(longitude) ? [{ latitude, longitude }] : []
  })
  if (!stationCoverage(points)) return null
  const latitudes = points.map(point => point.latitude)
  const longitudes = points.map(point => point.longitude)
  const latMin = Math.min(...latitudes)
  const latMax = Math.max(...latitudes)
  const lonMin = Math.min(...longitudes)
  const lonMax = Math.max(...longitudes)
  const latMargin = 1 / 111.32
  const lonMargin = latMargin / Math.cos((latMin + latMax) / 2 * Math.PI / 180)
  const west = lonMin - lonMargin
  const east = lonMax + lonMargin
  const south = latMin - latMargin
  const north = latMax + latMargin
  return {
    type: 'Feature',
    properties: {},
    geometry: { type: 'Polygon', coordinates: [[[west, south], [east, south], [east, north], [west, north], [west, south]]] },
  }
}
