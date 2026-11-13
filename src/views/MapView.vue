<script setup>
import { computed, nextTick, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { getReadingsRange, getStations, userErrorMessage } from '@/services/api'
import { parseScaleBounds } from '@/services/mapScale'
import { buildTemperatureTimeline, timelineQueryDates } from '@/services/mapTimeline'
import { loadExternalScript } from '@/utils/externalScript'

const route = useRoute()
const mapElement = ref(null)
const stations = ref([])
const temperatureByStation = ref(new Map())
const temperatureTimeline = ref([])
const selectedHour = ref(23)
const selectedFrame = computed(() => temperatureTimeline.value[selectedHour.value])
const windByStation = ref(new Map())
const temperatureRange = ref({ minimum: null, maximum: null })
const dailyReadingCount = ref(0)
const loading = ref(true)
const readingsLoading = ref(true)
const mapError = ref('')
const readingsError = ref('')
const layerError = ref('')
const activeWeatherLayer = ref('none')
let leafletMap = null
let temperatureFieldLayer = null
let windHeatLayer = null
const markers = new Map()
const TARGET_CITY = 'chetumal'
const MAX_WIND_SPEED = 10
const scaleRanges = reactive({
  temperature: { minimum: null, maximum: null },
  wind: { minimum: 0, maximum: MAX_WIND_SPEED },
})
const scaleInputs = reactive({
  temperature: { minimum: '', maximum: '' },
  wind: { minimum: 0, maximum: MAX_WIND_SPEED },
})
const scaleError = ref('')
let temperatureScaleInitialized = false
const TEMPERATURE_RASTER_SIZE = 256
const TEMPERATURE_GRADIENT = [
  { value: 0, color: [41, 16, 74] },
  { value: 0.125, color: [29, 61, 143] },
  { value: 0.25, color: [40, 104, 196] },
  { value: 0.375, color: [66, 183, 232] },
  { value: 0.5, color: [131, 213, 194] },
  { value: 0.625, color: [127, 196, 90] },
  { value: 0.75, color: [232, 230, 74] },
  { value: 0.875, color: [247, 165, 56] },
  { value: 1, color: [163, 19, 53] },
]

function isChetumalStation(station) {
  return typeof station.city === 'string' && station.city.trim().toLocaleLowerCase('es-MX') === TARGET_CITY
}

/** Centra el mapa y abre el popup del marcador correspondiente. */
function selectStation(station) {
  const marker = markers.get(Number(station.id_station))
  if (!marker || !leafletMap) return
  const position = [Number(station.latitude), Number(station.longitude)]
  leafletMap.setView(position, 14)
  marker.openPopup()
}

function temperatureFor(stationId) {
  return temperatureByStation.value.get(Number(stationId))
}

function averageTemperatureFor(stationId) {
  return selectedFrame.value?.temperatures.get(Number(stationId))
}

function windFor(stationId) {
  return windByStation.value.get(Number(stationId))
}

function formatTemperature(stationId) {
  if (activeWeatherLayer.value === 'temperature') {
    const temperature = averageTemperatureFor(stationId)
    return Number.isFinite(temperature) ? `${temperature.toFixed(1)} °C` : 'Sin lectura'
  }
  const temperature = temperatureFor(stationId)?.tempf
  return Number.isFinite(temperature) ? `${temperature.toFixed(1)} °C` : 'Sin lectura'
}

function formatWindSpeed(stationId) {
  const speed = windFor(stationId)?.windspeedmph
  return Number.isFinite(speed) ? `${speed.toFixed(1)} m/s` : 'Sin lectura'
}

function stationPopup(station, position) {
  const popup = document.createElement('div')
  const name = document.createElement('strong')
  name.textContent = station.nombre || `Estación ${station.id_station}`
  const city = document.createElement('div')
  city.textContent = station.city || 'Sin ciudad'
  const temperature = document.createElement('div')
  temperature.textContent = `${activeWeatherLayer.value === 'temperature' ? 'Temperatura media del intervalo' : 'Temperatura'}: ${formatTemperature(station.id_station)}`
  const wind = document.createElement('div')
  wind.textContent = `Viento: ${formatWindSpeed(station.id_station)}`
  const date = document.createElement('small')
  const reading = temperatureFor(station.id_station) || windFor(station.id_station)
  date.textContent = activeWeatherLayer.value === 'temperature' && selectedFrame.value
    ? `Temperatura: ${formatFrame(selectedFrame.value)} · Viento: última lectura del día UTC`
    : reading
    ? reading.date.toLocaleString('es-MX')
    : `${position[0].toFixed(4)}°, ${position[1].toFixed(4)}°`
  popup.append(name, city, temperature, wind, date)
  return popup
}

/** Inicializa Leaflet y limita la vista a la cobertura de las estaciones de Chetumal. */
function createMap() {
  const leaflet = window.L
  if (!leaflet || !mapElement.value) throw new Error('No se pudo inicializar el mapa.')

  leafletMap = leaflet.map(mapElement.value, { preferCanvas: true }).setView([18.53, -88.29], 12)
  leaflet.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; OpenStreetMap contributors',
    className: 'map-base-monochrome',
    maxZoom: 18,
  }).addTo(leafletMap)
  leaflet.control.scale({ imperial: false }).addTo(leafletMap)

  const bounds = []
  for (const station of stations.value) {
    const position = [Number(station.latitude), Number(station.longitude)]
    bounds.push(position)

    const marker = leaflet.circleMarker(position, {
      radius: 7,
      color: '#0f5d5b',
      weight: 2,
      fillColor: '#d9ed72',
      fillOpacity: 0.95,
    }).addTo(leafletMap)
    markers.set(Number(station.id_station), marker)
    marker.bindPopup(stationPopup(station, position))
  }

  if (bounds.length) {
    const stationBounds = leaflet.latLngBounds(bounds)
    leafletMap.fitBounds(stationBounds, { padding: [30, 30] })
    leafletMap.setMaxBounds(stationBounds)
    leafletMap.setMinZoom(leafletMap.getZoom())
  }
  leafletMap.on('moveend', renderWeatherLayers)
}

function temperatureColor(value) {
  const upperIndex = TEMPERATURE_GRADIENT.findIndex(stop => stop.value >= value)
  const upper = TEMPERATURE_GRADIENT[upperIndex === -1 ? TEMPERATURE_GRADIENT.length - 1 : upperIndex]
  const lower = TEMPERATURE_GRADIENT[Math.max(upperIndex - 1, 0)]
  const ratio = upper.value === lower.value ? 0 : (value - lower.value) / (upper.value - lower.value)
  return lower.color.map((channel, index) =>
    Math.round(channel + (upper.color[index] - channel) * ratio),
  )
}

function renderTemperatureField() {
  const { minimum, maximum } = scaleRanges.temperature
  if (!leafletMap || minimum == null || maximum == null) return

  const bounds = leafletMap.getBounds()
  const north = bounds.getNorth()
  const south = bounds.getSouth()
  const west = bounds.getWest()
  const east = bounds.getEast()
  const canvas = document.createElement('canvas')
  canvas.width = TEMPERATURE_RASTER_SIZE
  canvas.height = TEMPERATURE_RASTER_SIZE
  const context = canvas.getContext('2d')
  if (!context) throw new Error('No se pudo crear la capa de temperatura.')

  const image = context.createImageData(canvas.width, canvas.height)
  const validStations = stations.value.flatMap(station => {
    const value = averageTemperatureFor(station.id_station)
    if (!Number.isFinite(value)) return []
    return [{
      latitude: Number(station.latitude),
      longitude: Number(station.longitude),
      value,
    }]
  })

  for (let y = 0; y < canvas.height; y += 1) {
    const latitude = north - (y / (canvas.height - 1)) * (north - south)
    for (let x = 0; x < canvas.width; x += 1) {
      const longitude = west + (x / (canvas.width - 1)) * (east - west)
      let totalWeight = 0
      let weightedTemperature = 0
      let stationValue = null

      for (const station of validStations) {
        const latitudeDistanceKm = (station.latitude - latitude) * 111.32
        const longitudeDistanceKm = (station.longitude - longitude) * 111.32 * Math.cos(latitude * Math.PI / 180)
        const distanceSquared = latitudeDistanceKm ** 2 + longitudeDistanceKm ** 2
        if (distanceSquared < 0.000001) {
          stationValue = station.value
          break
        }

        const weight = 1 / distanceSquared
        totalWeight += weight
        weightedTemperature += station.value * weight
      }

      const temperature = stationValue ?? (totalWeight ? weightedTemperature / totalWeight : null)
      if (temperature == null) continue

      const normalized = maximum === minimum ? 0.5 : (temperature - minimum) / (maximum - minimum)
      const color = temperatureColor(Math.min(Math.max(normalized, 0), 1))
      const pixelIndex = (y * canvas.width + x) * 4
      image.data[pixelIndex] = color[0]
      image.data[pixelIndex + 1] = color[1]
      image.data[pixelIndex + 2] = color[2]
      image.data[pixelIndex + 3] = 210
    }
  }

  context.putImageData(image, 0, 0)
  temperatureFieldLayer = window.L.imageOverlay(canvas.toDataURL(), bounds, {
    opacity: 0.9,
    interactive: false,
  }).addTo(leafletMap)
  for (const marker of markers.values()) marker.bringToFront()
}

function buildInterpolatedHeatPoints(valueAccessor, { valueMin, valueMax, gridSize = 18 }) {
  if (!leafletMap || !stations.value.length) return []

  const bounds = leafletMap.getBounds()
  const north = bounds.getNorth()
  const south = bounds.getSouth()
  const west = bounds.getWest()
  const east = bounds.getEast()
  const latStep = (north - south) / gridSize
  const lngStep = (east - west) / gridSize
  const points = []

  for (let lat = south; lat <= north; lat += latStep) {
    for (let lng = west; lng <= east; lng += lngStep) {
      let totalWeight = 0
      let totalValue = 0

      for (const station of stations.value) {
        const value = valueAccessor(station)
        if (!Number.isFinite(value)) continue

        const latDiff = Number(station.latitude) - lat
        const lngDiff = Number(station.longitude) - lng
        const distance = Math.hypot(latDiff, lngDiff)
        if (distance <= 0.00001) {
          totalValue = value
          totalWeight = 1
          break
        }

        const weight = 1 / (distance * distance + 0.0001)
        totalWeight += weight
        totalValue += value * weight
      }

      if (!totalWeight) continue

      const interpolatedValue = totalValue / totalWeight
      const ratio = Math.min(Math.max((interpolatedValue - valueMin) / (valueMax - valueMin), 0), 1)
      const normalized = 0.15 + ratio * 0.85

      points.push([lat, lng, Math.min(Math.max(normalized, 0), 1)])
    }
  }

  return points
}

function renderWeatherLayers() {
  if (!leafletMap) return
  if (temperatureFieldLayer) leafletMap.removeLayer(temperatureFieldLayer)
  if (windHeatLayer) leafletMap.removeLayer(windHeatLayer)
  temperatureFieldLayer = null
  windHeatLayer = null

  if (activeWeatherLayer.value === 'temperature') {
    renderTemperatureField()
  }

  if (activeWeatherLayer.value === 'wind' && window.L.heatLayer) {
    const points = buildInterpolatedHeatPoints(
      station => windFor(station.id_station)?.windspeedmph,
      {
        valueMin: scaleRanges.wind.minimum,
        valueMax: scaleRanges.wind.maximum,
      },
    )

    if (points.length) {
      windHeatLayer = window.L.heatLayer(points, {
        radius: 52,
        blur: 38,
        maxZoom: 16,
        max: 1,
        minOpacity: 0.35,
        gradient: { 0.15: '#75c9e8', 0.45: '#57a773', 0.75: '#f3c14e', 1: '#d04a35' },
      }).addTo(leafletMap)
    }
  }
}

async function loadWeatherReadings() {
  if (!stations.value.length) return
  readingsLoading.value = true
  readingsError.value = ''
  try {
    const now = new Date()
    const { startDate, endDate } = timelineQueryDates(now)
    const stationIds = stations.value.map(station => Number(station.id_station))
    const readings = await getReadingsRange({
      startDate,
      endDate,
      stationIds,
    })

    readings.sort((left, right) => right.date - left.date)
    const todayReadings = readings.filter(reading => reading.date.toISOString().slice(0, 10) === endDate)
    dailyReadingCount.value = todayReadings.length
    const chetumalStationIds = new Set(stationIds)
    const latestTemperature = new Map()
    const latestWind = new Map()
    for (const reading of todayReadings) {
      if (!chetumalStationIds.has(reading.id_station)) continue
      if (!latestTemperature.has(reading.id_station) && Number.isFinite(reading.tempf)) {
        latestTemperature.set(reading.id_station, reading)
      }
      if (!latestWind.has(reading.id_station) && Number.isFinite(reading.windspeedmph) && reading.windspeedmph >= 0) {
        latestWind.set(reading.id_station, reading)
      }
    }
    temperatureByStation.value = latestTemperature
    temperatureTimeline.value = buildTemperatureTimeline(readings, stationIds, now)
    windByStation.value = latestWind
    let minimumTemperature = Infinity
    let maximumTemperature = -Infinity
    for (const frame of temperatureTimeline.value) {
      for (const temperature of frame.temperatures.values()) {
        minimumTemperature = Math.min(minimumTemperature, temperature)
        maximumTemperature = Math.max(maximumTemperature, temperature)
      }
    }
    temperatureRange.value = Number.isFinite(minimumTemperature)
      ? { minimum: Math.floor(minimumTemperature * 100) / 100, maximum: Math.ceil(maximumTemperature * 100) / 100 }
      : { minimum: null, maximum: null }
    if (!temperatureScaleInitialized && minimumTemperature !== Infinity) {
      resetScale('temperature', false)
      temperatureScaleInitialized = true
    }
    updateStationPopups()
    renderWeatherLayers()
  } catch (error) {
    readingsError.value = error.status === 404
      ? 'No hay lecturas meteorológicas disponibles para este periodo.'
      : `No se pudieron cargar las lecturas meteorológicas: ${userErrorMessage(error)}`
    console.error('No se pudieron cargar las capas meteorológicas', error)
  } finally {
    readingsLoading.value = false
  }
}

async function setWeatherLayer(layer) {
  activeWeatherLayer.value = layer
  layerError.value = ''
  scaleError.value = ''
  updateStationPopups()
  renderWeatherLayers()
  if (layer !== 'wind') return
  try {
    await loadExternalScript('https://unpkg.com/leaflet.heat@0.2.0/dist/leaflet-heat.js', 'L.heatLayer')
    if (activeWeatherLayer.value === 'wind') renderWeatherLayers()
  } catch (error) {
    if (activeWeatherLayer.value === 'wind') {
      activeWeatherLayer.value = 'none'
      layerError.value = `No se pudo cargar la capa de viento: ${userErrorMessage(error)}`
      console.error('No se pudo cargar la capa de viento', error)
    }
  }
}

function formatFrame(frame) {
  const format = date => date.toLocaleString('es-MX', {
    day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
  })
  return `${format(frame.start)} – ${format(frame.end)}`
}

function updateStationPopups() {
  for (const [stationId, marker] of markers) {
    const station = stations.value.find(item => Number(item.id_station) === stationId)
    if (station) marker.setPopupContent(stationPopup(station, [Number(station.latitude), Number(station.longitude)]))
  }
}

watch(selectedHour, () => {
  if (activeWeatherLayer.value !== 'temperature') return
  updateStationPopups()
  renderWeatherLayers()
})

function resetScale(layer, redraw = true) {
  const range = layer === 'temperature'
    ? temperatureRange.value
    : { minimum: 0, maximum: MAX_WIND_SPEED }
  Object.assign(scaleRanges[layer], range)
  scaleInputs[layer].minimum = range.minimum ?? ''
  scaleInputs[layer].maximum = range.maximum ?? ''
  scaleError.value = ''
  if (redraw) renderWeatherLayers()
}

function applyScale() {
  const layer = activeWeatherLayer.value
  if (layer === 'none') return
  const bounds = parseScaleBounds(scaleInputs[layer], layer)
  if (bounds.error) {
    scaleError.value = bounds.error
    return
  }
  Object.assign(scaleRanges[layer], bounds)
  scaleError.value = ''
  renderWeatherLayers()
}

onMounted(async () => {
  try {
    // El mapa externo y el inventario son independientes; se cargan a la vez.
    const [, response] = await Promise.all([
      loadExternalScript('https://unpkg.com/leaflet@1.9.4/dist/leaflet.js', 'L'),
      getStations(),
    ])
    if (!Array.isArray(response)) throw new Error('La API devolvió un formato de estaciones inválido.')
    stations.value = response.filter(station =>
      isChetumalStation(station)
      && Number.isFinite(Number(station.latitude))
      && Number.isFinite(Number(station.longitude))
      && Math.abs(Number(station.latitude)) <= 90
      && Math.abs(Number(station.longitude)) <= 180,
    )
    await nextTick()
    createMap()
    await loadWeatherReadings()
  } catch (error) {
    mapError.value = `No se pudo cargar el mapa: ${userErrorMessage(error)}`
    console.error('No se pudo inicializar el mapa', error)
  } finally {
    loading.value = false
    readingsLoading.value = false
  }
})

watch(
  () => route.name,
  async name => {
    // Leaflet necesita recalcular el tamaño si el mapa se visitó tras estar oculto.
    if (name === 'map' && leafletMap) {
      await nextTick()
      leafletMap.invalidateSize({ pan: false })
    }
  },
)

onUnmounted(() => {
  leafletMap?.remove()
  leafletMap = null
  markers.clear()
})
</script>

<template>
  <main class="map-page">
    <section class="map-panel map-panel-full">
      <div ref="mapElement" class="leaflet-map leaflet-map-full" aria-label="Mapa de estaciones"></div>
    </section>
    <aside class="map-sidebar map-sidebar-panel">
      <section class="map-control-section">
        <h2>Capa meteorológica</h2>
        <div class="map-button-group" aria-label="Seleccionar capa meteorológica">
          <button type="button" :aria-pressed="activeWeatherLayer === 'none'" @click="setWeatherLayer('none')">Sin capa</button>
          <button
            type="button"
            :aria-pressed="activeWeatherLayer === 'temperature'"
            :disabled="readingsLoading || Boolean(readingsError)"
            @click="setWeatherLayer('temperature')"
          >Temperatura</button>
          <button
            type="button"
            :aria-pressed="activeWeatherLayer === 'wind'"
            :disabled="readingsLoading || Boolean(readingsError)"
            @click="setWeatherLayer('wind')"
          >Viento</button>
        </div>
        <p v-if="layerError" class="error" role="alert">{{ layerError }}</p>
      </section>

      <section v-if="activeWeatherLayer !== 'none'" class="map-control-section">
        <h2>Escala de {{ activeWeatherLayer === 'temperature' ? 'temperatura (°C)' : 'viento (m/s)' }}</h2>
        <form class="map-scale-form" novalidate @submit.prevent="applyScale">
          <label>Mínimo
            <input v-model="scaleInputs[activeWeatherLayer].minimum" type="number" step="any" />
          </label>
          <label>Máximo
            <input v-model="scaleInputs[activeWeatherLayer].maximum" type="number" step="any" />
          </label>
          <div class="map-scale-actions">
            <button class="button button-primary" type="submit">Aplicar</button>
            <button class="button" type="button" @click="resetScale(activeWeatherLayer)">Restablecer</button>
          </div>
          <p v-if="scaleError" class="error" role="alert">{{ scaleError }}</p>
        </form>
        <p class="map-sidebar-note">Los valores fuera del rango usan los colores de los extremos.</p>
      </section>

      <section v-if="activeWeatherLayer === 'temperature'" class="map-control-section map-timeline">
        <h2>Línea de tiempo</h2>
        <p class="map-sidebar-note">Últimas 24 horas · promedio por estación · hora local</p>
        <label for="temperature-hour">Intervalo seleccionado</label>
        <output v-if="selectedFrame" for="temperature-hour" aria-live="polite">{{ formatFrame(selectedFrame) }}</output>
        <input id="temperature-hour" v-model.number="selectedHour" type="range" min="0" max="23" step="1"
          :disabled="readingsLoading || !selectedFrame" :aria-valuetext="selectedFrame ? formatFrame(selectedFrame) : 'Sin datos'" />
        <div class="map-timeline-actions">
          <button class="button" type="button" :disabled="readingsLoading || selectedHour === 0" @click="selectedHour--">← Anterior</button>
          <button class="button" type="button" :disabled="readingsLoading || selectedHour === 23" @click="selectedHour++">Siguiente →</button>
          <button class="button" type="button" :disabled="readingsLoading || !stations.length" @click="loadWeatherReadings">Actualizar</button>
        </div>
        <p v-if="!readingsLoading && selectedFrame && !selectedFrame.temperatures.size" class="map-sidebar-note" role="status">No hay temperaturas para este intervalo.</p>
      </section>

      <section class="map-control-section">
        <h2>Datos registrados</h2>
        <p class="map-sidebar-note">
          {{ readingsLoading ? 'Cargando lecturas...' : readingsError || (activeWeatherLayer === 'temperature' ? 'Temperatura media del intervalo seleccionado.' : 'Últimas lecturas del día UTC.') }}
        </p>
        <dl class="map-data-summary">
          <div><dt>Estaciones</dt><dd>{{ stations.length }}</dd></div>
          <div><dt>Con temperatura</dt><dd>{{ activeWeatherLayer === 'temperature' ? (selectedFrame?.temperatures.size || 0) : temperatureByStation.size }}</dd></div>
          <div><dt>{{ activeWeatherLayer === 'temperature' ? 'Lecturas del intervalo' : 'Lecturas del día UTC' }}</dt><dd>{{ (activeWeatherLayer === 'temperature' ? (selectedFrame?.readingCount || 0) : dailyReadingCount).toLocaleString('es-MX') }}</dd></div>
        </dl>
        <div v-if="activeWeatherLayer === 'temperature'" class="map-heat-legend">
          <h3>Escala de temperatura (°C)</h3>
          <div class="heat-gradient heat-gradient-temperature" aria-hidden="true"></div>
          <div class="heat-legend-labels">
            <span>{{ scaleRanges.temperature.minimum == null ? '—' : `${scaleRanges.temperature.minimum} °C` }}</span>
            <span>{{ scaleRanges.temperature.maximum == null ? '—' : `${scaleRanges.temperature.maximum} °C` }}</span>
          </div>
        </div>
        <div v-else-if="activeWeatherLayer === 'wind'" class="map-heat-legend">
          <h3>Viento (m/s)</h3>
          <div class="heat-gradient heat-gradient-wind" aria-hidden="true"></div>
          <div class="heat-legend-labels">
            <span>{{ scaleRanges.wind.minimum }} m/s</span>
            <span>{{ scaleRanges.wind.maximum }} m/s</span>
          </div>
        </div>
        <div v-if="!readingsLoading && !readingsError" class="map-legend"><span class="legend-dot"></span><span>Estación meteorológica</span></div>
      </section>

      <section class="map-control-section map-stations-section">
        <h2>Estaciones</h2>
        <ul class="map-list">
          <li v-if="loading">Cargando estaciones...</li>
          <li v-else-if="mapError" class="error" role="alert">{{ mapError }}</li>
          <li v-else-if="!stations.length" class="empty">No hay estaciones con coordenadas disponibles.</li>
          <li v-for="station in stations" v-else :key="station.id_station" class="map-station-item">
            <button class="map-station-button" type="button" @click="selectStation(station)">
              <span class="map-station-name">{{ station.nombre || `Estación ${station.id_station}` }}</span>
              <span class="map-station-reading">
                <small>{{ station.city || 'Sin ciudad' }}</small>
                <strong>{{ readingsLoading ? '...' : `${formatTemperature(station.id_station)} · ${formatWindSpeed(station.id_station)}` }}</strong>
              </span>
            </button>
          </li>
        </ul>
      </section>
    </aside>
  </main>
  <footer class="site-footer"><span>Chetuweather / Mapa</span></footer>
</template>
