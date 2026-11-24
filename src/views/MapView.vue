<script setup>
import { computed, nextTick, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { apiPost, getReadingsRange, getStations, userErrorMessage } from '@/services/api'
import { parseScaleBounds } from '@/services/mapScale'
import { buildTemperatureTimeline, timelineQueryDates } from '@/services/mapTimeline'
import { interpolateWind, windSamples } from '@/services/windField'
import { advanceWindParticle, drawWindSymbols, windSymbolSeeds } from '@/services/windSymbols'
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
const temperatureFieldError = ref('')
const temperatureFieldLoading = ref(false)
const activeWeatherLayer = ref('none')
const windRepresentation = ref('arrows')
const animateWindSymbols = ref(false)
const reducedMotion = ref(false)
const timelinePlaying = ref(false)
let leafletMap = null
let temperatureFieldLayer = null
let windFieldLayer = null
let windDirectionCanvas = null
let particleFrame = null
let motionPreference = null
let timelineTimer = null
let temperatureRenderId = 0
const temperatureGridCache = new Map()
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
const WIND_RASTER_SIZE = 640
const TIMELINE_INTERVAL_MS = 2000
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
const WIND_GRADIENT = [
  { value: 0, color: [117, 201, 232] },
  { value: 0.33, color: [87, 167, 115] },
  { value: 0.66, color: [243, 193, 78] },
  { value: 1, color: [208, 74, 53] },
]
const windObservationSamples = computed(() => windSamples(stations.value, selectedFrame.value?.winds || new Map()))
const windRepresentationNotes = {
  arrows: 'Las flechas apuntan hacia donde sopla el viento.',
  barbs: 'Las barbas apuntan de donde viene el viento: media pluma = 5 nudos, pluma = 10 nudos y banderín = 50 nudos.',
  lines: 'Las líneas muestran la trayectoria estimada; la punta indica hacia dónde sopla.',
  particles: 'Las partículas muestran hacia dónde sopla; su velocidad visual es ilustrativa.',
  none: 'Solo se muestran los colores de velocidad.',
}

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
  const readings = activeWeatherLayer.value === 'wind' ? selectedFrame.value?.winds : windByStation.value
  return readings?.get(Number(stationId))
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
  temperature.textContent = `${activeWeatherLayer.value === 'temperature' ? 'Temperatura interpolada' : 'Temperatura'}: ${formatTemperature(station.id_station)}`
  const wind = document.createElement('div')
  wind.textContent = `${activeWeatherLayer.value === 'wind' ? 'Viento medio del intervalo' : 'Viento'}: ${formatWindSpeed(station.id_station)}`
  const windReading = windFor(station.id_station)
  const direction = document.createElement('div')
  direction.textContent = Number.isFinite(windReading?.winddir) && windReading.winddir >= 0 && windReading.winddir <= 360
    ? `Dirección de procedencia${activeWeatherLayer.value === 'wind' ? ' media' : ''}: ${Math.round(windReading.winddir) % 360}°`
    : 'Dirección de procedencia: Sin lectura'
  const windDate = document.createElement('small')
  windDate.textContent = activeWeatherLayer.value === 'wind' && selectedFrame.value
    ? `Viento: ${formatFrame(selectedFrame.value)}`
    : windReading ? `Viento: ${windReading.date.toLocaleString('es-MX')}` : ''
  const date = document.createElement('small')
  const reading = temperatureFor(station.id_station)
  date.textContent = activeWeatherLayer.value === 'temperature' && selectedFrame.value
    ? `Temperatura: ${formatFrame(selectedFrame.value)}`
    : reading
    ? `Temperatura: ${reading.date.toLocaleString('es-MX')}`
    : `${position[0].toFixed(4)}°, ${position[1].toFixed(4)}°`
  popup.append(name, city, temperature, wind, direction, windDate, document.createElement('br'), date)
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
  leafletMap.on('movestart', stopWindDirection)
}

function gradientColor(value, gradient) {
  const upperIndex = gradient.findIndex(stop => stop.value >= value)
  const upper = gradient[upperIndex === -1 ? gradient.length - 1 : upperIndex]
  const lower = gradient[Math.max(upperIndex - 1, 0)]
  const ratio = upper.value === lower.value ? 0 : (value - lower.value) / (upper.value - lower.value)
  return lower.color.map((channel, index) =>
    Math.round(channel + (upper.color[index] - channel) * ratio),
  )
}

async function renderTemperatureField(renderId) {
  const { minimum, maximum } = scaleRanges.temperature
  const frame = selectedFrame.value
  if (!leafletMap || minimum == null || maximum == null || !frame) return
  const validStations = stations.value.flatMap(station => {
    const value = frame.temperatures.get(Number(station.id_station))
    if (!Number.isFinite(value)) return []
    return [{
      latitude: Number(station.latitude),
      longitude: Number(station.longitude),
      temperature: value,
    }]
  })
  if (validStations.length < 3) {
    temperatureFieldError.value = 'Se necesitan al menos tres estaciones con temperatura interpolada para mostrar el mapa.'
    return
  }
  temperatureFieldLoading.value = true
  try {
    // Compartir la petición evita recalcular al mover el mapa o cambiar la escala.
    let request = temperatureGridCache.get(frame)
    if (!request) {
      request = apiPost('/heatmap/temperatura/grid', { stations: validStations })
      temperatureGridCache.set(frame, request)
    }
    let grid
    try {
      grid = await request
    } catch (error) {
      if (temperatureGridCache.get(frame) === request) temperatureGridCache.delete(frame)
      throw error
    }
    // Una respuesta de otra hora o capa no debe sustituir la selección actual.
    if (renderId !== temperatureRenderId || !leafletMap) return
    const { lon, lat, values } = grid
    if (!Array.isArray(lon) || !Array.isArray(lat) || lon.length < 2 || lat.length < 2
      || !Array.isArray(values) || values.length !== lat.length
      || !lon.every(Number.isFinite) || !lat.every(Number.isFinite)
      || !values.every(row => Array.isArray(row) && row.length === lon.length && row.every(Number.isFinite))) {
      throw new Error('La cuadrícula de temperatura no tiene un formato válido.')
    }
    const canvas = document.createElement('canvas')
    canvas.width = lon.length
    canvas.height = lat.length
    const context = canvas.getContext('2d')
    if (!context) throw new Error('No se pudo crear la capa de temperatura.')
    const image = context.createImageData(canvas.width, canvas.height)
    for (let y = 0; y < canvas.height; y += 1) {
      for (let x = 0; x < canvas.width; x += 1) {
        // La malla de la API crece de sur a norte; el canvas de arriba abajo.
        const temperature = values[canvas.height - 1 - y][x]
        const normalized = maximum === minimum ? 0.5 : (temperature - minimum) / (maximum - minimum)
        const color = gradientColor(Math.min(Math.max(normalized, 0), 1), TEMPERATURE_GRADIENT)
        const index = (y * canvas.width + x) * 4
        image.data.set([...color, 210], index)
      }
    }
    context.putImageData(image, 0, 0)
    const bounds = [[lat[0], lon[0]], [lat.at(-1), lon.at(-1)]]
    temperatureFieldLayer = window.L.imageOverlay(canvas.toDataURL(), bounds, { opacity: 0.9, interactive: false }).addTo(leafletMap)
    for (const marker of markers.values()) marker.bringToFront()
  } catch (error) {
    if (renderId !== temperatureRenderId) return
    temperatureFieldError.value = `No se pudo generar el mapa de temperatura. ${userErrorMessage(error)}`
    console.error('Error al interpolar la temperatura', error)
  } finally {
    if (renderId === temperatureRenderId) temperatureFieldLoading.value = false
  }
}

function renderWindField() {
  const samples = windObservationSamples.value
  if (!leafletMap || !samples.length) return
  const bounds = leafletMap.getBounds()
  const size = leafletMap.getSize()
  if (!size.x || !size.y) return
  const canvas = document.createElement('canvas')
  const resolution = WIND_RASTER_SIZE / Math.max(size.x, size.y)
  canvas.width = Math.max(1, Math.round(size.x * resolution))
  canvas.height = Math.max(1, Math.round(size.y * resolution))
  const context = canvas.getContext('2d')
  if (!context) throw new Error('No se pudo crear la capa de viento.')
  const image = context.createImageData(canvas.width, canvas.height)
  const { minimum, maximum } = scaleRanges.wind
  const sampleAt = (x, y) => {
    const position = leafletMap.containerPointToLatLng([x * size.x / canvas.width, y * size.y / canvas.height])
    return interpolateWind(samples, position.lat, position.lng)
  }
  for (let y = 0; y < canvas.height; y += 1) {
    for (let x = 0; x < canvas.width; x += 1) {
      const wind = sampleAt(x, y)
      const ratio = Math.min(Math.max((wind.speed - minimum) / (maximum - minimum), 0), 1)
      const color = gradientColor(ratio, WIND_GRADIENT)
      const index = (y * canvas.width + x) * 4
      image.data[index] = color[0]
      image.data[index + 1] = color[1]
      image.data[index + 2] = color[2]
      image.data[index + 3] = 155
    }
  }
  context.putImageData(image, 0, 0)

  windFieldLayer = window.L.imageOverlay(canvas.toDataURL(), bounds, {
    opacity: 1,
    interactive: false,
  }).addTo(leafletMap)
  if (windRepresentation.value === 'particles') startWindParticles(samples, size)
  else if (['arrows', 'barbs', 'lines'].includes(windRepresentation.value)) {
    renderWindDirection(samples, size, windRepresentation.value)
  }
  for (const marker of markers.values()) marker.bringToFront()
}

function stopWindDirection() {
  if (particleFrame != null) cancelAnimationFrame(particleFrame)
  particleFrame = null
  windDirectionCanvas?.remove()
  windDirectionCanvas = null
}

function createWindDirectionCanvas(size) {
  const canvas = document.createElement('canvas')
  canvas.className = 'map-wind-direction'
  const pixelRatio = Math.min(window.devicePixelRatio || 1, 2)
  canvas.width = Math.round(size.x * pixelRatio)
  canvas.height = Math.round(size.y * pixelRatio)
  canvas.style.width = `${size.x}px`
  canvas.style.height = `${size.y}px`
  const context = canvas.getContext('2d')
  if (!context) throw new Error('No se pudo mostrar la dirección del viento.')
  context.scale(pixelRatio, pixelRatio)
  mapElement.value.append(canvas)
  windDirectionCanvas = canvas
  return context
}

function renderWindDirection(samples, size, mode) {
  if (!samples.some(sample => sample.east != null && sample.north != null && Math.hypot(sample.east, sample.north) >= 0.05)) return
  const context = createWindDirectionCanvas(size)
  const sampleAt = (x, y) => {
    const position = leafletMap.containerPointToLatLng([x, y])
    return interpolateWind(samples, position.lat, position.lng)
  }
  let seeds = windSymbolSeeds(mode, size.x, size.y)
  if (animateWindSymbols.value && !reducedMotion.value && seeds.length > 200) {
    const stride = Math.ceil(seeds.length / 200)
    seeds = seeds.filter((_, index) => index % stride === 0)
  }
  const draw = () => {
    context.clearRect(0, 0, size.x, size.y)
    drawWindSymbols(context, mode, size.x, size.y, 1, sampleAt, seeds)
  }
  draw()
  if (!animateWindSymbols.value || reducedMotion.value) return
  animateWindPoints(seeds, sampleAt, size, draw)
}

function animateWindPoints(points, sampleAt, size, draw) {
  let previousTime = null
  const animate = time => {
    if (document.hidden) {
      previousTime = null
    } else if (previousTime == null || time - previousTime >= 50) {
      const seconds = previousTime == null ? 0 : Math.min((time - previousTime) / 1000, 0.1)
      previousTime = time
      for (const point of points) {
        const valid = advanceWindParticle(point, sampleAt(point.x, point.y), seconds)
        if (!valid || point.age > 5 || point.x < 0 || point.y < 0 || point.x > size.x || point.y > size.y) {
          point.x = Math.random() * size.x
          point.y = Math.random() * size.y
          point.age = 0
        }
      }
      draw()
    }
    particleFrame = requestAnimationFrame(animate)
  }
  particleFrame = requestAnimationFrame(animate)
}

function startWindParticles(samples, size) {
  if (!samples.some(sample => sample.east != null && Math.hypot(sample.east, sample.north) >= 0.05)) return
  const context = createWindDirectionCanvas(size)
  const particles = Array.from({ length: Math.min(160, Math.max(30, Math.round(size.x * size.y / 5000))) }, () => ({
    x: Math.random() * size.x,
    y: Math.random() * size.y,
    age: Math.random() * 4,
  }))
  const draw = () => {
    context.clearRect(0, 0, size.x, size.y)
    context.fillStyle = 'rgba(25, 38, 42, 0.85)'
    for (const particle of particles) {
      context.beginPath()
      context.arc(particle.x, particle.y, 1.5, 0, Math.PI * 2)
      context.fill()
    }
  }
  draw()
  if (reducedMotion.value) return

  const sampleAt = (x, y) => {
    const point = leafletMap.containerPointToLatLng([x, y])
    return interpolateWind(samples, point.lat, point.lng)
  }
  animateWindPoints(particles, sampleAt, size, draw)
}

function renderWeatherLayers() {
  if (!leafletMap) return
  const renderId = ++temperatureRenderId
  temperatureFieldError.value = ''
  temperatureFieldLoading.value = false
  stopWindDirection()
  if (temperatureFieldLayer) leafletMap.removeLayer(temperatureFieldLayer)
  if (windFieldLayer) leafletMap.removeLayer(windFieldLayer)
  temperatureFieldLayer = null
  windFieldLayer = null

  if (activeWeatherLayer.value === 'temperature') {
    renderTemperatureField(renderId)
  }

  if (activeWeatherLayer.value === 'wind') renderWindField()
}

async function loadWeatherReadings() {
  if (!stations.value.length) return
  stopTimeline()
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
    temperatureGridCache.clear()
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

function setWeatherLayer(layer) {
  stopTimeline()
  activeWeatherLayer.value = layer
  scaleError.value = ''
  updateStationPopups()
  renderWeatherLayers()
}

function formatFrame(frame) {
  const format = date => date.toLocaleString('es-MX', {
    day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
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
  if (activeWeatherLayer.value === 'none') return
  updateStationPopups()
  renderWeatherLayers()
})

watch(windRepresentation, () => {
  if (activeWeatherLayer.value === 'wind') renderWeatherLayers()
})

watch(animateWindSymbols, () => {
  if (activeWeatherLayer.value === 'wind') renderWeatherLayers()
})

function updateMotionPreference(event) {
  reducedMotion.value = event.matches
  if (activeWeatherLayer.value === 'wind') renderWeatherLayers()
}

function stopTimeline() {
  if (timelineTimer != null) clearInterval(timelineTimer)
  timelineTimer = null
  timelinePlaying.value = false
}

function toggleTimeline() {
  if (timelinePlaying.value) {
    stopTimeline()
    return
  }
  if (!selectedFrame.value || readingsLoading.value || temperatureTimeline.value.length < 2) return
  if (selectedHour.value >= temperatureTimeline.value.length - 1) selectedHour.value = 0
  timelinePlaying.value = true
  timelineTimer = setInterval(() => {
    if (document.hidden || selectedHour.value >= temperatureTimeline.value.length - 1) {
      stopTimeline()
      return
    }
    selectedHour.value += 1
    if (selectedHour.value >= temperatureTimeline.value.length - 1) stopTimeline()
  }, TIMELINE_INTERVAL_MS)
}

function onVisibilityChange() {
  if (document.hidden) stopTimeline()
}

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
  if (layer === 'temperature') temperatureScaleInitialized = true
  scaleError.value = ''
  renderWeatherLayers()
}

onMounted(async () => {
  motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)')
  reducedMotion.value = motionPreference.matches
  motionPreference.addEventListener('change', updateMotionPreference)
  document.addEventListener('visibilitychange', onVisibilityChange)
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
  temperatureRenderId += 1
  stopTimeline()
  stopWindDirection()
  motionPreference?.removeEventListener('change', updateMotionPreference)
  document.removeEventListener('visibilitychange', onVisibilityChange)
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
      <details class="map-control-section map-disclosure">
        <summary><h2>Capa meteorológica</h2><span class="map-disclosure-status">{{ activeWeatherLayer === 'none' ? 'Sin capa' : activeWeatherLayer === 'temperature' ? 'Temperatura' : 'Viento' }}</span></summary>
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
      </details>

      <details v-if="activeWeatherLayer === 'wind'" class="map-control-section map-disclosure map-wind-options">
        <summary><h2>Representación de dirección</h2></summary>
        <label for="wind-representation">Símbolos de viento</label>
        <select id="wind-representation" v-model="windRepresentation" class="select">
          <option value="arrows">Flechas</option>
          <option value="barbs">Barbas de viento</option>
          <option value="lines">Líneas de flujo</option>
          <option value="particles">Partículas animadas</option>
          <option value="none">Solo colores</option>
        </select>
        <p class="map-sidebar-note">{{ windRepresentationNotes[windRepresentation] }}</p>
        <label v-if="['arrows', 'barbs', 'lines'].includes(windRepresentation)" class="map-wind-animation">
          <input v-model="animateWindSymbols" type="checkbox" :disabled="reducedMotion" />
          Animar símbolos
        </label>
        <p v-if="animateWindSymbols && !reducedMotion && ['arrows', 'barbs', 'lines'].includes(windRepresentation)" class="map-sidebar-note">El movimiento sigue la dirección del viento; la velocidad visual es ilustrativa.</p>
        <p v-if="windRepresentation !== 'none' && reducedMotion" class="map-sidebar-note" role="status">Animación desactivada por la preferencia de movimiento reducido del dispositivo.</p>
      </details>

      <details v-if="activeWeatherLayer !== 'none'" class="map-control-section map-disclosure">
        <summary><h2>Escala de {{ activeWeatherLayer === 'temperature' ? 'temperatura (°C)' : 'viento (m/s)' }}</h2></summary>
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
      </details>

      <details v-if="activeWeatherLayer !== 'none'" class="map-control-section map-disclosure map-timeline">
        <summary><h2>Línea de tiempo</h2><span v-if="timelinePlaying" class="map-disclosure-status">Reproduciendo</span></summary>
        <p class="map-sidebar-note">{{ activeWeatherLayer === 'temperature' ? 'Últimas 24 horas · temperatura interpolada en el punto medio · hora local' : 'Últimas 24 horas · promedio por estación · hora local' }}</p>
        <label for="weather-hour">Intervalo seleccionado</label>
        <output v-if="selectedFrame" for="weather-hour" :aria-live="timelinePlaying ? 'off' : 'polite'">{{ formatFrame(selectedFrame) }}</output>
        <p v-if="selectedFrame && activeWeatherLayer === 'temperature'" class="map-sidebar-note">Instante: {{ selectedFrame.temperatureTime.toLocaleString('es-MX') }}</p>
        <input id="weather-hour" v-model.number="selectedHour" type="range" min="0" max="23" step="1"
          :disabled="readingsLoading || !selectedFrame" :aria-valuetext="selectedFrame ? formatFrame(selectedFrame) : 'Sin datos'" @input="stopTimeline" />
        <div class="map-timeline-actions">
          <button class="button" type="button" :disabled="readingsLoading || selectedHour === 0" @click="stopTimeline(); selectedHour--">← Anterior</button>
          <button class="button button-primary" type="button" :disabled="readingsLoading || !selectedFrame || temperatureTimeline.length < 2" @click="toggleTimeline">{{ timelinePlaying ? '⏸ Pausar' : '▶ Reproducir' }}</button>
          <button class="button" type="button" :disabled="readingsLoading || selectedHour === 23" @click="stopTimeline(); selectedHour++">Siguiente →</button>
        </div>
        <p class="map-sidebar-note">Reproducción: un intervalo cada 2 segundos; se detiene al llegar al último.</p>
        <p v-if="!readingsLoading && selectedFrame && activeWeatherLayer === 'temperature' && !selectedFrame.temperatures.size" class="map-sidebar-note" role="status">No hay temperaturas interpolables para este instante.</p>
        <p v-if="!readingsLoading && selectedFrame && activeWeatherLayer === 'wind' && !selectedFrame.winds.size" class="map-sidebar-note" role="status">No hay velocidades de viento para este intervalo.</p>
      </details>

      <p v-if="readingsError" class="map-sidebar-note map-sidebar-error" role="alert">{{ readingsError }}</p>
      <p v-if="mapError" class="map-sidebar-note map-sidebar-error" role="alert">{{ mapError }}</p>
      <p v-if="temperatureFieldError && activeWeatherLayer === 'temperature'" class="map-sidebar-note map-sidebar-error" role="alert">{{ temperatureFieldError }}</p>
      <p v-if="temperatureFieldLoading && activeWeatherLayer === 'temperature'" class="map-sidebar-note" role="status">Calculando mapa de temperatura...</p>
      <details class="map-control-section map-disclosure">
        <summary><h2>Datos registrados</h2></summary>
        <p class="map-sidebar-note">
          {{ readingsLoading ? 'Cargando lecturas...' : readingsError || (activeWeatherLayer === 'temperature' ? 'Temperatura interpolada en el punto medio del intervalo.' : activeWeatherLayer === 'wind' ? 'Viento medio del intervalo seleccionado.' : 'Últimas lecturas del día UTC.') }}
        </p>
        <button class="button" type="button" :disabled="readingsLoading || !stations.length" @click="loadWeatherReadings">Actualizar lecturas</button>
        <dl class="map-data-summary">
          <div><dt>Estaciones</dt><dd>{{ stations.length }}</dd></div>
          <div><dt>{{ activeWeatherLayer === 'wind' ? 'Con viento' : 'Con temperatura' }}</dt><dd>{{ activeWeatherLayer === 'temperature' ? (selectedFrame?.temperatures.size || 0) : activeWeatherLayer === 'wind' ? (selectedFrame?.winds.size || 0) : temperatureByStation.size }}</dd></div>
          <div><dt>{{ activeWeatherLayer !== 'none' ? 'Lecturas del intervalo' : 'Lecturas del día UTC' }}</dt><dd>{{ (activeWeatherLayer === 'temperature' ? (selectedFrame?.readingCount || 0) : activeWeatherLayer === 'wind' ? (selectedFrame?.windReadingCount || 0) : dailyReadingCount).toLocaleString('es-MX') }}</dd></div>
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
          <p class="map-sidebar-note">Color: velocidad media interpolada. Estimación a partir de estaciones terrestres; puede extenderse sobre agua.</p>
          <p v-if="windObservationSamples.length && windObservationSamples.every(sample => sample.speed === 0)" class="map-sidebar-note" role="status">Las estaciones disponibles registran viento en calma.</p>
          <p v-else-if="windRepresentation !== 'none' && windObservationSamples.length && !windObservationSamples.some(sample => sample.east != null && Math.hypot(sample.east, sample.north) >= 0.05)" class="map-sidebar-note" role="status">No hay una dirección media definida para mostrar símbolos.</p>
        </div>
        <div v-if="!readingsLoading && !readingsError" class="map-legend"><span class="legend-dot"></span><span>Estación meteorológica</span></div>
      </details>

      <details class="map-control-section map-disclosure map-stations-section">
        <summary><h2>Estaciones</h2></summary>
        <ul class="map-list">
          <li v-if="loading">Cargando estaciones...</li>
          <li v-else-if="mapError" class="error">{{ mapError }}</li>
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
      </details>
    </aside>
  </main>
  <footer class="site-footer"><span>Chetuweather / Mapa</span></footer>
</template>
