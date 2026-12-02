import { isInsideBoundary } from './mapBoundary'
import { interpolateTemperature } from './temperatureField'
import { interpolateWind } from './windField'

export function interpolatedValueAt({ latitude, longitude, layer, loading, failed, layerAvailable, area, coverage, temperatureSamples, windSamples }) {
  if (layer === 'none') return { status: 'no-layer' }
  if (loading) return { status: 'loading' }
  if (failed || !layerAvailable) return { status: 'unavailable' }
  if (!area || !isInsideBoundary(area, longitude, latitude)) return { status: 'outside-area' }
  if (!coverage) return { status: 'unavailable' }
  const extrapolated = !isInsideBoundary(coverage, longitude, latitude)
  if (layer === 'temperature') {
    const value = interpolateTemperature(temperatureSamples, latitude, longitude)
    return Number.isFinite(value) ? { status: 'temperature', value, extrapolated } : { status: 'unavailable' }
  }
  if (layer === 'wind') {
    const wind = interpolateWind(windSamples, latitude, longitude)
    return Number.isFinite(wind?.speed) ? { status: 'wind', value: wind.speed, extrapolated } : { status: 'unavailable' }
  }
  return { status: 'unavailable' }
}
