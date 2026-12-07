// npm run prueba:alta -- "Lucas Pérez" Max "11 2345-6789" [--hace "..."] [--precios "..."] [--tono "..."]
// Da de alta una prueba en el servidor que está corriendo (npm run prueba) y muestra el mensaje que la persona tiene que mandar.
// --hace, --precios y --tono son la memoria chica del negocio (opcionales; después se completan charlando con mi_negocio).
import { parseArgs } from 'node:util'
import { pedirAdmin } from './admin-cliente.js'

const { values, positionals } = parseArgs({ allowPositionals: true, options: { hace: { type: 'string' }, precios: { type: 'string' }, tono: { type: 'string' } } })
const [nombre, asistente, whatsapp] = positionals
if (!nombre || !asistente || !whatsapp) {
  console.log('Uso: npm run prueba:alta -- "<nombre>" <asistente> "<whatsapp>" [--hace "..."] [--precios "..."] [--tono "..."]')
  process.exit(1)
}
const { ok, datos } = await pedirAdmin('/admin/alta', { metodo: 'POST', cuerpo: { nombre, asistente, whatsapp, que_hace: values.hace, precios: values.precios, como_hablo: values.tono } })
if (!ok) {
  console.log(`No se pudo: ${datos.error}`)
  process.exit(1)
}
console.log(`Alta lista para ${datos.numero}. Tiene que mandar a la línea de prueba: "${datos.mensaje_de_alta}"`)
