// La URL puede definirse en el build de Vite o por configuración global antes
// de cargar la aplicación; el valor por defecto es para desarrollo local.
const configuredBase = import.meta.env.VITE_API_BASE_URL || window.APP_CONFIG?.apiBase
// Dirección suministrada por configuración del despliegue; no debe contener
// secretos y las rutas de API deben validar toda entrada recibida del cliente.
const API_BASE = (configuredBase || 'http://192.168.3.41:8001/api').replace(/\/+$/, '')
const API_REQUEST_TIMEOUT_MS = 15_000
const API_RETRY_DELAY_MS = 2_000

export class ApiError extends Error {
  /** Error HTTP que conserva el estado y el cuerpo recibido del backend. */
  constructor(message, { status, detail, payload } = {}) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.detail = detail
    this.payload = payload
  }
}

const SAFE_USER_ERRORS = new Set([
  'El nombre de usuario ya está registrado',
  'El correo electrónico ya está registrado',
  'El nombre de usuario o correo electrónico ya está registrado',
  'El usuario no debe contener espacios ni el símbolo @',
  'Usuario o contraseña incorrectos',
])

/** Presenta errores conocidos sin mostrar detalles internos recibidos del servidor. */
export function userErrorMessage(error) {
  if (error instanceof ApiError && error.status < 500 && SAFE_USER_ERRORS.has(error.message)) return error.message
  if (error?.status === 401) return 'La sesión no es válida o ha caducado.'
  if (error?.status === 403) return 'No tienes permiso para realizar esta operación.'
  if (error?.status === 422) return 'Revisa los datos introducidos.'
  return 'Inténtalo de nuevo más tarde.'
}

function notifyConnection(connected) {
  // El layout escucha este evento para actualizar el indicador del encabezado.
  window.dispatchEvent(new CustomEvent('api-status', { detail: { connected } }))
}

const TOKEN_KEY = 'auth.accessToken'

/** Cabecera Authorization con el token de la sesión, si existe. */
function authHeaders() {
  // El token del almacenamiento del navegador puede ser alterado; el backend
  // debe verificar firma, vencimiento y permisos en cada solicitud protegida.
  const token = localStorage.getItem(TOKEN_KEY)
  return token ? { Authorization: `Bearer ${token}` } : {}
}

/** Envía un cuerpo JSON por POST sin notificar el estado de conexión del encabezado. */
export async function apiPost(path, body) {
  // `body` puede contener valores de formularios; nunca se confía en la
  // validación del cliente como sustituto de la validación del endpoint.
  const endpoint = path.startsWith('/') ? path : `/${path}`
  const response = await fetch(`${API_BASE}${endpoint}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify(body),
  })
  let payload
  try {
    payload = await response.json()
  } catch {
    payload = undefined
  }
  if (!response.ok) {
    const detail = Array.isArray(payload?.detail) ? payload.detail.map(item => item.msg).join(', ') : payload?.detail
    throw new ApiError(detail || `HTTP ${response.status}`, { status: response.status, detail, payload })
  }
  return payload
}

/** Ejecuta una petición GET y mantiene el error HTTP accesible al consumidor. */
export async function apiGet(path, { signal, retries = 1 } = {}) {
  const endpoint = path.startsWith('/') ? path : `/${path}`
  try {
    const response = await fetch(`${API_BASE}${endpoint}`, {
      signal: signal || AbortSignal.timeout(API_REQUEST_TIMEOUT_MS),
      headers: authHeaders(),
    })
    // Una respuesta HTTP inferior a 500 indica que respondió la API; esto no
    // equivale a comprobar directamente la disponibilidad de MongoDB.
    notifyConnection(response.status < 500)
    if (!response.ok) {
      let payload
      try {
        payload = await response.json()
      } catch {
        payload = undefined
      }
      const detail = payload?.detail
      const message = detail || payload?.error || `HTTP ${response.status}`
      throw new ApiError(message, { status: response.status, detail, payload })
    }

    const data = await response.json()
    notifyConnection(true)
    return data
  } catch (error) {
    if (error.name === 'TimeoutError') {
      notifyConnection(false)
      throw new ApiError(`La API no respondió en ${API_REQUEST_TIMEOUT_MS / 1000} segundos.`)
    }
    if (!(error instanceof ApiError) || error.status >= 500) {
      notifyConnection(false)
      // Reintenta una vez tras un breve retraso: la conexión puede haberse
      // cerrado por inactividad y el backend ya la restableció.
      if (retries > 0) {
        await new Promise(resolve => setTimeout(resolve, API_RETRY_DELAY_MS))
        return apiGet(path, { signal, retries: retries - 1 })
      }
    }
    throw error
  }
}

/** Obtiene el inventario de estaciones desde la ruta pública del backend. */
export function getStations(options) {
  return apiGet('/Estaciones/estacion', options)
}

/** Centraliza columnas y filtro de estaciones para las búsquedas por fecha. */
function buildRangeParameters({ startDate, endDate, stationIds = [] }) {
  // Estos argumentos proceden del estado de las vistas y pueden modificarse
  // en el navegador; son parámetros de petición, no una política de acceso.
  const parameters = new URLSearchParams({
    columnas: 'date,id_station,tempf,tempinf,dewPoint,dewPointin,feelsLike,feelsLikein,humidity,humidityin,windspeedmph,windgustmph,maxdailygust,winddir,winddir_avg10m,hourlyrainin,eventrainin,dailyrainin,weeklyrainin,monthlyrainin,yearlyrainin,totalrainin,baromrelin,baromabsin,lastRain,battout',
  })
  if (stationIds.length) parameters.set('estaciones', stationIds.join(','))
  return { parameters, startDate, endDate }
}

/**
 * Adapta el documento meteorológico al modelo usado por las vistas Vue.
 * Las lecturas crudas usan °F, mph y pulgadas; el modelo de la vista usa SI.
 * Los valores agrupados del catálogo ya están estandarizados.
 */
function normalizeReading(reading) {
  // Los valores del servidor se convierten al modelo de la vista, no se asumen
  // confiables ni se usan para autorizar acciones en el cliente.
  const parseDate = value => {
    const raw = value?.$date ?? value
    if (raw == null || raw === '') return null
    const date = new Date(raw?.$numberLong != null ? Number(raw.$numberLong) : raw)
    return Number.isFinite(date.getTime()) ? date : null
  }
  const numberAt = (field, group, key, convertRaw = value => value) => {
    const raw = reading[field]
    const value = raw ?? reading[group]?.[key]
    if (value == null || value === '') return null
    const number = Number(value)
    return raw == null ? number : convertRaw(number)
  }
  const celsius = value => (value - 32) * 5 / 9
  const metersPerSecond = value => value * 0.44704
  const millimeters = value => value * 25.4
  const hectopascals = value => value * 33.8639

  return {
    ...reading,
    date: parseDate(reading.date),
    lastRain: parseDate(reading.lastRain),
    id_station: Number(reading.id_station),
    tempf: numberAt('tempf', 'temperatura', '11', celsius),
    tempinf: numberAt('tempinf', 'temperatura', '13', celsius),
    dewPoint: numberAt('dewPoint', 'temperatura', '15', celsius),
    dewPointin: numberAt('dewPointin', 'temperatura', '16', celsius),
    feelsLike: numberAt('feelsLike', 'temperatura', '17', celsius),
    feelsLikein: numberAt('feelsLikein', 'temperatura', '18', celsius),
    humidity: numberAt('humidity', 'humedad', '12'),
    humidityin: numberAt('humidityin', 'humedad', '14'),
    windspeedmph: numberAt('windspeedmph', 'viento', '21', metersPerSecond),
    windgustmph: numberAt('windgustmph', 'viento', '22', metersPerSecond),
    maxdailygust: numberAt('maxdailygust', 'viento', '23', metersPerSecond),
    winddir: numberAt('winddir', 'viento', '24'),
    winddir_avg10m: numberAt('winddir_avg10m', 'viento', '25'),
    hourlyrainin: numberAt('hourlyrainin', 'lluvia', '31', millimeters),
    eventrainin: numberAt('eventrainin', 'lluvia', '32', millimeters),
    dailyrainin: numberAt('dailyrainin', 'lluvia', '33', millimeters),
    weeklyrainin: numberAt('weeklyrainin', 'lluvia', '34', millimeters),
    monthlyrainin: numberAt('monthlyrainin', 'lluvia', '35', millimeters),
    yearlyrainin: numberAt('yearlyrainin', 'lluvia', '36', millimeters),
    totalrainin: numberAt('totalrainin', 'lluvia', '37', millimeters),
    baromrelin: numberAt('baromrelin', 'presion', '41', hectopascals),
    baromabsin: numberAt('baromabsin', 'presion', '42', hectopascals),
    battout: numberAt('battout', 'sistema', '51'),
  }
}

/** Consulta un solo día; un día sin lecturas no descarta el resto del periodo. */
async function getReadingsForDay(day, stationIds, options) {
  const { parameters } = buildRangeParameters({ stationIds })
  parameters.set('day', day)
  try {
    return await apiGet(`/consulta_crudos/busqueda?${parameters}`, options)
  } catch (error) {
    if (error.status === 404) return []
    throw error
  }
}

/**
 * Consulta las lecturas día por día, como hace la vista de gráficas: la ruta
 * de rango concentra varios días en una sola respuesta de decenas de MB que
 * tarda demasiado, mientras la ruta de día responde en fracciones de segundo.
 */
export async function getReadingsRange({ startDate, endDate, stationIds = [] }, options) {
  if (!startDate || !endDate) throw new Error('Debes indicar las fechas inicial y final.')
  if (startDate > endDate) throw new Error('La fecha inicial no puede ser posterior a la fecha final.')

  const days = []
  for (const day = new Date(`${startDate}T00:00:00Z`); day.toISOString().slice(0, 10) <= endDate; day.setUTCDate(day.getUTCDate() + 1)) {
    days.push(day.toISOString().slice(0, 10))
  }

  const CONCURRENCY = 2
  const readings = []
  for (let index = 0; index < days.length; index += CONCURRENCY) {
    const batch = await Promise.all(
      days.slice(index, index + CONCURRENCY).map(day => getReadingsForDay(day, stationIds, options)),
    )
    for (const dayReadings of batch) {
      for (const reading of dayReadings) readings.push(reading)
    }
  }
  return readings.map(normalizeReading).filter(reading => reading.date != null)
}
