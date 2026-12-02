function ringPosition(ring, longitude, latitude) {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [x1, y1] = ring[j]
    const [x2, y2] = ring[i]
    const cross = (longitude - x1) * (y2 - y1) - (latitude - y1) * (x2 - x1)
    if (Math.abs(cross) < 1e-12
      && longitude >= Math.min(x1, x2) && longitude <= Math.max(x1, x2)
      && latitude >= Math.min(y1, y2) && latitude <= Math.max(y1, y2)) return 'edge'
    if ((y1 > latitude) !== (y2 > latitude)
      && longitude < (x2 - x1) * (latitude - y1) / (y2 - y1) + x1) inside = !inside
  }
  return inside ? 'inside' : 'outside'
}

export function isInsideBoundary(feature, longitude, latitude) {
  const { type, coordinates } = feature.geometry
  if (type !== 'Polygon' && type !== 'MultiPolygon') {
    throw new Error('El límite geográfico debe ser un polígono o multipolígono.')
  }
  const polygons = type === 'Polygon' ? [coordinates] : coordinates
  return polygons.some(([outer, ...holes]) =>
    ringPosition(outer, longitude, latitude) !== 'outside'
    && holes.every(ring => ringPosition(ring, longitude, latitude) === 'outside'),
  )
}

/** Adds every polygon and ring to the current canvas path in screen coordinates. */
export function traceBoundary(context, feature, project) {
  const { type, coordinates } = feature.geometry
  if (type !== 'Polygon' && type !== 'MultiPolygon') {
    throw new Error('El límite geográfico debe ser un polígono o multipolígono.')
  }
  const polygons = type === 'Polygon' ? [coordinates] : coordinates
  context.beginPath()
  for (const polygon of polygons) {
    for (const ring of polygon) {
      for (const [index, coordinate] of ring.entries()) {
        const [x, y] = project(coordinate)
        if (index === 0) context.moveTo(x, y)
        else context.lineTo(x, y)
      }
      context.closePath()
    }
  }
}

export function clipToBoundary(context, feature, project) {
  traceBoundary(context, feature, project)
  context.clip('evenodd')
}

export function drawClippedImage(context, image, features, project) {
  const source = document.createElement('canvas')
  source.width = image.width
  source.height = image.height
  const sourceContext = source.getContext('2d')
  if (!sourceContext) throw new Error('No se pudo crear la máscara del mapa.')
  sourceContext.putImageData(image, 0, 0)
  context.save()
  for (const feature of features) clipToBoundary(context, feature, project)
  context.drawImage(source, 0, 0)
  context.restore()
}

export function clipOutsideBoundary(context, width, height, coverage, project) {
  context.beginPath()
  context.rect(0, 0, width, height)
  for (const ring of coverage.geometry.coordinates) {
    for (const [index, coordinate] of ring.entries()) {
      const [x, y] = project(coordinate)
      if (index === 0) context.moveTo(x, y)
      else context.lineTo(x, y)
    }
    context.closePath()
  }
  context.clip('evenodd')
}
