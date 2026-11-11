import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'

const storage = new Map()
const tokenFor = payload => `header.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.signature`
let nextToken
let server
let auth

before(async () => {
  globalThis.localStorage = {
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, String(value)),
    removeItem: key => storage.delete(key),
  }
  globalThis.window = { dispatchEvent() {} }
  globalThis.CustomEvent = class CustomEvent {}
  globalThis.fetch = async url => {
    if (url.endsWith('/login')) {
      return { ok: true, json: async () => ({ access_token: nextToken }) }
    }
    return { ok: false, status: 404, json: async () => ({ detail: 'No encontrado' }) }
  }
  storage.set('auth.accessToken', tokenFor({ rol: 1, nombrerol: 'SinRol' }))
  server = await createServer({ server: { middlewareMode: true, ws: false }, appType: 'custom' })
  auth = await server.ssrLoadModule('/src/services/auth.js')
})

after(async () => {
  await server?.close()
})

test('restaura los permisos del administrador desde una sesión existente', () => {
  assert.equal(auth.isLoggedIn.value, true)
  assert.equal(auth.userRole.value, 'Administrador')
  assert.equal(auth.isAdmin.value, true)
  assert.equal(auth.isResearcher.value, true)
})

test('reconoce los roles tras iniciar y cerrar sesión', async () => {
  for (const [id, name, admin, researcher] of [
    [1, 'Administrador', true, true],
    [2, 'Registrado', false, false],
    [3, 'Investigador', false, true],
    [99, '', false, false],
    ['constructor', '', false, false],
  ]) {
    nextToken = tokenFor({ rol: id, nombrerol: 'SinRol' })
    await auth.login('usuario', 'contraseña')
    assert.equal(auth.userRole.value, name)
    assert.equal(auth.isAdmin.value, admin)
    assert.equal(auth.isResearcher.value, researcher)
  }
  auth.logout()
  assert.equal(auth.isLoggedIn.value, false)
  assert.equal(auth.isAdmin.value, false)
  assert.equal(auth.isResearcher.value, false)
})

test('respeta el nombre de rol explícito de la API', async () => {
  nextToken = tokenFor({ rol: 1, nombrerol: 'Investigador' })
  await auth.login('usuario', 'contraseña')
  assert.equal(auth.isAdmin.value, false)
  assert.equal(auth.isResearcher.value, true)
})
