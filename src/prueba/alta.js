// npm run prueba:alta -- "Lucas Pérez" Max "11 2345-6789"
// Da de alta una prueba en el servidor que está corriendo (npm run prueba) y muestra el mensaje que la persona tiene que mandar.
import fs from 'node:fs'
import path from 'node:path'

const [nombre, asistente, whatsapp] = process.argv.slice(2)
if (!nombre || !asistente || !whatsapp) {
  console.log('Uso: npm run prueba:alta -- "<nombre>" <asistente> "<whatsapp>"')
  process.exit(1)
}
const dirDatos = path.resolve(process.env.PRUEBA_DIR || 'data/prueba')
const clave = process.env.PRUEBA_CLAVE_ADMIN || fs.readFileSync(path.join(dirDatos, 'admin.key'), 'utf8').trim()
const puerto = Number(process.env.PRUEBA_PUERTO || 8820)
const r = await fetch(`http://127.0.0.1:${puerto}/admin/alta`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${clave}` },
  body: JSON.stringify({ nombre, asistente, whatsapp }),
})
const datos = await r.json()
if (!r.ok) {
  console.log(`No se pudo: ${datos.error}`)
  process.exit(1)
}
console.log(`Alta lista para ${datos.numero}. Tiene que mandar a la línea de prueba: "${datos.mensaje_de_alta}"`)
