import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'

let server
let api
let requestedUrl

before(async () => {
  globalThis.localStorage = { getItem: () => null }
  globalThis.window = { dispatchEvent() {} }
  globalThis.CustomEvent = class CustomEvent {}
  globalThis.fetch = async url => {
    requestedUrl = new URL(url)
    return {
      ok: true,
      status: 200,
      json: async () => [
        {
          date: { $date: '2026-11-11T00:00:00Z' }, id_station: 1,
          tempf: 77, tempinf: 32, dewPoint: 68, feelsLike: 86,
          humidity: 95, windspeedmph: 10, windgustmph: 0,
          hourlyrainin: 1, baromrelin: 30,
        },
        {
          date: '2026-11-11T00:01:00Z', id_station: 2,
          temperatura: { 11: 25 }, viento: { 21: 4.4704 },
        },
      ],
    }
  }
  server = await createServer({ server: { middlewareMode: true, ws: false }, appType: 'custom' })
  api = await server.ssrLoadModule('/src/services/api.js')
})

after(async () => {
  await server?.close()
})

test('solicita y convierte lecturas crudas a las unidades base de la interfaz', async () => {
  const readings = await api.getReadingsRange({
    startDate: '2026-11-11', endDate: '2026-11-11', stationIds: [1, 2],
  })
  assert.equal(requestedUrl.pathname, '/api/consulta_crudos/busqueda')
  assert.equal(requestedUrl.searchParams.get('estaciones'), '1,2')
  assert.ok(requestedUrl.searchParams.get('columnas').split(',').includes('tempf'))
  assert.equal(readings.length, 2)
  assert.equal(readings[0].tempf, 25)
  assert.equal(readings[0].tempinf, 0)
  assert.equal(readings[0].dewPoint, 20)
  assert.equal(readings[0].feelsLike, 30)
  assert.equal(readings[0].humidity, 95)
  assert.equal(readings[0].windspeedmph, 4.4704)
  assert.equal(readings[0].windgustmph, 0)
  assert.equal(readings[0].hourlyrainin, 25.4)
  assert.equal(readings[0].baromrelin, 1015.917)
  assert.equal(readings[0].humidityin, null)
  assert.equal(readings[1].tempf, 25)
  assert.equal(readings[1].windspeedmph, 4.4704)
})
