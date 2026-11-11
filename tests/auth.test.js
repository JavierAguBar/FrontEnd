import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'

const storage = new Map()
const tokenFor = payload => `header.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.signature`
let nextToken
let server
let auth
let loginRequest
let loginStatus = 200
let signupRequest
let signupStatus = 201

before(async () => {
  globalThis.localStorage = {
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, String(value)),
    removeItem: key => storage.delete(key),
  }
  globalThis.window = { dispatchEvent() {} }
  globalThis.CustomEvent = class CustomEvent {}
  globalThis.fetch = async (url, options) => {
    if (url.endsWith('/signup')) {
      signupRequest = JSON.parse(options.body)
      return signupStatus === 201
        ? { ok: true, status: 201, json: async () => ({ msg: 'Usuario Registrado' }) }
        : { ok: false, status: signupStatus, json: async () => ({ detail: 'El correo electrónico ya está registrado' }) }
    }
    if (url.endsWith('/login')) {
      loginRequest = JSON.parse(options.body)
      return loginStatus === 200
        ? { ok: true, status: 200, json: async () => ({ access_token: nextToken }) }
        : { ok: false, status: loginStatus, json: async () => ({ detail: 'Usuario o contraseña incorrectos' }) }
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

test('envía el correo o el nombre de usuario en el campo correspondiente', async () => {
  nextToken = tokenFor({ rol: 2, nombrerol: 'Registrado' })
  await auth.login('  persona@ejemplo.com  ', 'clave')
  assert.deepEqual(loginRequest, { correo: 'persona@ejemplo.com', password: 'clave' })
  await auth.login('  persona  ', 'clave')
  assert.deepEqual(loginRequest, { username: 'persona', password: 'clave' })
})

test('propaga errores de autenticación sin iniciar sesión', async () => {
  auth.logout()
  loginStatus = 401
  await assert.rejects(auth.login('persona@ejemplo.com', 'incorrecta'), { status: 401 })
  assert.deepEqual(loginRequest, { correo: 'persona@ejemplo.com', password: 'incorrecta' })
  assert.equal(auth.isLoggedIn.value, false)
  loginStatus = 200
})

test('registra el nombre de usuario separado del correo e inicia sesión', async () => {
  nextToken = tokenFor({ rol: 2, nombrerol: 'Registrado' })
  await auth.register({ email: '  Persona@Ejemplo.com ', username: '  persona  ', name: ' Ana ', lastname: ' Ruiz ', password: 'clave' })
  assert.deepEqual(signupRequest, { correo: 'persona@ejemplo.com', username: 'persona', name: 'Ana', lastname: 'Ruiz', password: 'clave' })
  assert.deepEqual(loginRequest, { username: 'persona', password: 'clave' })
  assert.equal(auth.username.value, 'persona')
  assert.equal(auth.userEmail.value, 'persona@ejemplo.com')
})

test('informa el error de registro duplicado y no inicia sesión', async () => {
  auth.logout()
  signupStatus = 400
  loginRequest = undefined
  await assert.rejects(
    auth.register({ email: 'persona@ejemplo.com', username: 'persona', name: 'Ana', lastname: 'Ruiz', password: 'clave' }),
    { status: 400, message: 'El correo electrónico ya está registrado' },
  )
  assert.equal(loginRequest, undefined)
  assert.equal(auth.isLoggedIn.value, false)
  signupStatus = 201
})
