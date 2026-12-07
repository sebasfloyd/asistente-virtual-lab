// Llamadas al servidor de la prueba que está corriendo (npm run prueba), con la clave de admin.
import fs from 'node:fs'
import path from 'node:path'

export async function pedirAdmin(ruta, { metodo = 'GET', cuerpo } = {}) {
  const dirDatos = path.resolve(process.env.PRUEBA_DIR || 'data/prueba')
  const clave = process.env.PRUEBA_CLAVE_ADMIN || fs.readFileSync(path.join(dirDatos, 'admin.key'), 'utf8').trim()
  const puerto = Number(process.env.PRUEBA_PUERTO || 8820)
  const r = await fetch(`http://127.0.0.1:${puerto}${ruta}`, {
    method: metodo,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${clave}` },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
  })
  return { ok: r.ok, datos: await r.json() }
}
