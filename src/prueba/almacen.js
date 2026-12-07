// Persistencia de la prueba gratis: un archivo JSON con escritura atómica (tmp + fsync + rename).
// Un solo proceso escribe; los datos viven en memoria y cada cambio se baja a disco al momento.
// Sin archivo (tests), queda solo en memoria.
import fs from 'node:fs'
import path from 'node:path'

const VACIO = () => ({ version: 1, cuentas: {}, desconocidos: [], linea: { uso: {} } })

export function crearAlmacen(archivo = null) {
  let datos = VACIO()
  if (archivo) {
    fs.mkdirSync(path.dirname(archivo), { recursive: true, mode: 0o700 })
    try {
      datos = { ...VACIO(), ...JSON.parse(fs.readFileSync(archivo, 'utf8')) }
    } catch (error) {
      if (error.code !== 'ENOENT') throw new Error(`No pude leer ${archivo}: ${error.message}. No arranco para no pisar datos.`)
    }
  }
  return {
    get datos() { return datos },
    guardar() {
      if (!archivo) return
      const tmp = `${archivo}.tmp`
      const fd = fs.openSync(tmp, 'w', 0o600)
      try {
        fs.writeSync(fd, JSON.stringify(datos))
        fs.fsyncSync(fd)
      } finally {
        fs.closeSync(fd)
      }
      fs.renameSync(tmp, archivo)
    },
  }
}
