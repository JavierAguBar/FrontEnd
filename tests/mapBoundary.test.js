import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'

let server
let boundary

before(async () => {
  server = await createServer({ server: { middlewareMode: true, ws: false }, appType: 'custom' })
  boundary = await server.ssrLoadModule('/src/services/mapBoundary.js')
})

after(async () => {
  await server?.close()
})

test('el cálculo de pertenencia respeta polígonos, huecos y bordes', () => {
  const feature = { geometry: { type: 'MultiPolygon', coordinates: [
    [[[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]], [[2, 2], [4, 2], [4, 4], [2, 4], [2, 2]]],
    [[[20, 20], [22, 20], [22, 22], [20, 22], [20, 20]]],
  ] } }
  assert.ok(boundary.isInsideBoundary(feature, 1, 1))
  assert.ok(boundary.isInsideBoundary(feature, 0, 5))
  assert.ok(!boundary.isInsideBoundary(feature, 3, 3))
  assert.ok(!boundary.isInsideBoundary(feature, 2, 3))
  assert.ok(boundary.isInsideBoundary(feature, 21, 21))
  assert.ok(!boundary.isInsideBoundary(feature, 15, 15))
})

test('el recorte conserva todos los polígonos y huecos con la proyección proporcionada', () => {
  const calls = []
  const context = Object.fromEntries(['beginPath', 'moveTo', 'lineTo', 'closePath', 'clip'].map(
    method => [method, (...args) => calls.push([method, ...args])],
  ))
  const feature = { geometry: { type: 'MultiPolygon', coordinates: [
    [[[1, 2], [3, 4], [1, 2]], [[5, 6], [7, 8], [5, 6]]],
    [[[9, 10], [11, 12], [9, 10]]],
  ] } }
  boundary.clipToBoundary(context, feature, ([x, y]) => [x * 2, y * 3])
  assert.deepEqual(calls, [
    ['beginPath'],
    ['moveTo', 2, 6], ['lineTo', 6, 12], ['lineTo', 2, 6], ['closePath'],
    ['moveTo', 10, 18], ['lineTo', 14, 24], ['lineTo', 10, 18], ['closePath'],
    ['moveTo', 18, 30], ['lineTo', 22, 36], ['lineTo', 18, 30], ['closePath'],
    ['clip', 'evenodd'],
  ])
})

test('los rásteres se dibujan después de aplicar el recorte', () => {
  const calls = []
  const context = Object.fromEntries(['save', 'beginPath', 'moveTo', 'lineTo', 'closePath', 'clip', 'drawImage', 'restore'].map(
    method => [method, (...args) => calls.push([method, ...args])],
  ))
  const image = { width: 10, height: 20 }
  const source = { getContext: () => ({ putImageData: (...args) => calls.push(['putImageData', ...args]) }) }
  const originalDocument = globalThis.document
  globalThis.document = { createElement: () => source }
  try {
    const feature = { geometry: { type: 'Polygon', coordinates: [[[0, 0], [1, 0], [0, 0]]] } }
    boundary.drawClippedImage(context, image, [feature, feature], point => point)
  } finally {
    globalThis.document = originalDocument
  }
  assert.equal(source.width, 10)
  assert.equal(source.height, 20)
  assert.deepEqual(calls.map(call => call[0]), [
    'putImageData', 'save', 'beginPath', 'moveTo', 'lineTo', 'lineTo', 'closePath', 'clip',
    'beginPath', 'moveTo', 'lineTo', 'lineTo', 'closePath', 'clip', 'drawImage', 'restore',
  ])
  assert.deepEqual(calls.find(call => call[0] === 'clip'), ['clip', 'evenodd'])
  assert.equal(calls.find(call => call[0] === 'drawImage')[1], source)
})

test('el recorte exterior excluye la envolvente interior', () => {
  const calls = []
  const methods = ['beginPath', 'moveTo', 'lineTo', 'closePath', 'clip', 'rect']
  const context = Object.fromEntries(methods.map(method => [method, (...args) => calls.push([method, ...args])]))
  const coverage = { geometry: { type: 'Polygon', coordinates: [[[2, 2], [5, 2], [2, 5], [2, 2]]] } }
  boundary.clipOutsideBoundary(context, 20, 20, coverage, point => point)
  assert.deepEqual(calls, [
    ['beginPath'], ['rect', 0, 0, 20, 20],
    ['moveTo', 2, 2], ['lineTo', 5, 2], ['lineTo', 2, 5], ['lineTo', 2, 2], ['closePath'],
    ['clip', 'evenodd'],
  ])
})
