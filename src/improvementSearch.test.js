import assert from 'node:assert/strict'
import { improvementLabel, searchImprovements } from './improvementSearch.js'

const rows = [
  { id: 12, requester_name: 'Ana Pérez', request_data: { target_area: 'Peletizadora 2', description: 'Cambiar guardas', improvement_proposal: 'Instalar protección de acero inoxidable' } },
  { id: 30, requester_name: 'Luis Mora', request_data: { target_area: 'Bodega de materia prima', description: 'Iluminación LED' } },
  { id: 45, request_data: { description: 'Sensor de nivel en tolva' } },
]
const ids = query => searchImprovements(rows, query).map(row => row.id)

assert.deepEqual(ids(''), [12, 30, 45], 'sin texto muestra todas')
assert.deepEqual(ids('peletizadora'), [12], 'busca por área')
assert.deepEqual(ids('iluminacion'), [30], 'ignora tildes')
assert.deepEqual(ids('inoxidable'), [12], 'busca en la propuesta')
assert.deepEqual(ids('tolva sensor'), [45], 'palabras en cualquier orden')
assert.deepEqual(ids('#30'), [30], 'busca por número con #')
assert.deepEqual(ids('luis'), [30], 'busca por solicitante')
assert.deepEqual(ids('guardas bodega'), [], 'todas las palabras deben coincidir')
assert.equal(improvementLabel(rows[2]), '#45 · Sensor de nivel en tolva')
console.log('improvementSearch OK')
