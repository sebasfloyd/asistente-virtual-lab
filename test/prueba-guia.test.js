// Guía en PDF: al quedar activa la cuenta (por "hola" o por el código de la IA) sale una vez como documento adjunto,
// en horario de la línea. Sin el archivo no sale nada y no se rompe nada. Las cuentas viejas no la reciben.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { crearAlmacen } from '../src/prueba/almacen.js'
import { crearMotor } from '../src/prueba/motor.js'
import { crearLineaSimulada } from '../src/prueba/linea.js'

const LUCAS = '5491122223333'
const ANA = '5491144445555'
const HORA = 3_600_000

function armar({ desde = '2026-12-08T12:00:00-03:00', conPdf = true } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prueba-guia-'))
  const guiaPdf = path.join(dir, 'guia-asistente.pdf')
  if (conPdf) fs.writeFileSync(guiaPdf, '%PDF-1.4 guía de prueba')
  let t = Date.parse(desde)
  const linea = crearLineaSimulada()
  const almacen = crearAlmacen()
  const motor = crearMotor({ almacen, linea, config: { pausaMs: [0, 0], guiaPdf }, ahora: () => t, dormir: async () => {} })
  linea.alRecibir((m) => motor.recibir(m))
  return { motor, linea, almacen, guiaPdf, avanzar: (ms) => { t += ms } }
}

test('guía: sale una vez, como documento, junto con la bienvenida', async () => {
  const h = armar()
  const r = await h.motor.altaWeb({ nombre: 'Lucas', whatsapp: LUCAS })
  assert.equal(h.linea.documentos.length, 0, 'no antes de verificar')
  await h.linea.entrar(LUCAS, 'hola')
  assert.match(h.linea.para(LUCAS).at(-1), /Soy Max/)
  assert.equal(h.linea.documentos.length, 1)
  assert.deepEqual({ ...h.linea.documentos[0], ts: 0 }, { numero: LUCAS, archivo: h.guiaPdf, nombre: 'Guía de tu asistente.pdf', caption: 'Te dejo la guía de Max: qué puede hacer por vos y cómo pedírselo.', ts: 0 })
  await h.motor.tareasPeriodicas()
  assert.equal(await h.motor.mandarGuia(r.cuenta), false)
  assert.equal(h.linea.documentos.length, 1, 'una sola vez por cuenta')
})

test('guía: por el código de la IA también, y fuera de horario sale en el próximo ciclo', async () => {
  const h = armar({ desde: '2026-12-08T22:30:00-03:00' })
  const a = await h.motor.altaWeb({ nombre: 'Ana', whatsapp: ANA })
  h.motor.activarPorIngreso(a.cuenta)
  assert.equal(await h.motor.mandarGuia(a.cuenta), false, 'a las 22:30 no sale')
  const b = h.motor.altaDesdeIA({ nombre: 'Lucas', asistente: 'Lola', whatsapp: LUCAS })
  await h.motor.tareasPeriodicas()
  assert.equal(h.linea.documentos.length, 0)
  h.avanzar(11 * HORA) // 9:30
  await h.motor.tareasPeriodicas()
  assert.deepEqual(h.linea.documentos.map((d) => d.numero).sort(), [ANA, LUCAS].sort())
  assert.match(h.linea.documentos.find((d) => d.numero === LUCAS).caption, /guía de Lola/)
  await h.motor.tareasPeriodicas()
  assert.equal(h.linea.documentos.length, 2)
  assert.ok(b)
})

test('guía: sin el PDF no se manda ni se rompe; cuentas activas de antes la reciben una vez', async () => {
  const h = armar({ conPdf: false })
  const r = h.motor.alta({ nombre: 'Lucas', asistente: 'Max', whatsapp: LUCAS })
  assert.equal((await h.linea.entrar(LUCAS, `hola ${r.codigo}`)).tipo, 'alta')
  await h.motor.tareasPeriodicas()
  assert.equal(h.linea.documentos.length, 0)
  // aparece el PDF dentro de las 24 h: sale en el próximo ciclo
  fs.writeFileSync(h.guiaPdf, '%PDF-1.4')
  await h.motor.tareasPeriodicas()
  assert.equal(h.linea.documentos.length, 1)
  // una cuenta activa de antes de la guía (sin marcas) la recibe una vez en el primer ciclo, en horario
  const v = armar({ conPdf: false, desde: '2026-12-08T22:00:00-03:00' })
  const r2 = v.motor.alta({ nombre: 'Ana', asistente: 'Max', whatsapp: ANA })
  await v.linea.entrar(ANA, `hola ${r2.codigo}`)
  delete v.almacen.datos.cuentas[r2.cuenta].guiaPendiente
  fs.writeFileSync(v.guiaPdf, '%PDF-1.4')
  await v.motor.tareasPeriodicas()
  assert.equal(v.linea.documentos.length, 0, 'fuera de horario no sale')
  v.avanzar(12 * HORA) // al otro día a las 10
  await v.motor.tareasPeriodicas()
  assert.deepEqual(v.linea.documentos.map((x) => x.numero), [ANA])
  await v.motor.tareasPeriodicas()
  assert.equal(v.linea.documentos.length, 1, 'una sola vez')
})
