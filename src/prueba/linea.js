// La línea de prueba compartida, detrás de una interfaz mínima para que el motor no dependa de Baileys:
//   { numero(): string, estado(): {conectado, numero, qr}, enviar(numero, texto): Promise, enviarDocumento(numero, {archivo, nombre, caption}): Promise, alRecibir(fn({numero, texto})) }
// crearLineaSimulada: para tests y para probar en la compu sin chip. crearLineaBaileys: WhatsApp real por QR.
import { crearWhatsapp } from '../canales/whatsapp.js'
import fs from 'node:fs'
import { anexarJsonl } from '../panel.js'

export function crearLineaSimulada({ numero = '5491100000000', falla = null, acusar = true } = {}) {
  let receptor = async () => {}
  let acuse = () => {}
  const enviados = []
  const documentos = [] // { numero, archivo, nombre, caption }: se registran, no salen
  return {
    nombre: 'simulada',
    enviados,
    documentos,
    numero: () => numero,
    estado: () => ({ conectado: true, numero, qr: '', envioReal: true }),
    puedeEnviar: () => true,
    alRecibir(fn) { receptor = fn },
    alEntregar(fn) { acuse = fn },
    entregar(id, estado = 'entregado') { acuse({ id, estado }) },
    async enviar(destino, texto) {
      if (falla && falla(destino, texto, enviados.length)) throw new Error('falla simulada')
      const id = `sim-${enviados.length + 1}`
      enviados.push({ id, numero: String(destino), texto: String(texto), ts: Date.now() })
      if (acusar) acuse({ id, estado: 'entregado' })
      return id
    },
    async enviarDocumento(destino, { archivo, nombre, caption = '' }) {
      if (falla && falla(destino, caption, enviados.length)) throw new Error('falla simulada')
      documentos.push({ numero: String(destino), archivo, nombre, caption, ts: Date.now() })
    },
    // Simula que alguien le escribe a la línea.
    entrar(desde, texto, audio) { return receptor({ numero: String(desde), texto: String(texto), ...(audio ? { audio } : {}) }) },
    para(destino) { return enviados.filter((e) => e.numero === String(destino)).map((e) => e.texto) },
    cerrar() {},
  }
}

// envioReal=false: no sale nada por WhatsApp; cada envío queda en rutaSeco (jsonl) para revisarlo.
// Si Baileys no está o falla al arrancar, devuelve una línea "sin conectar" (el servidor sigue andando).
export async function crearLineaBaileys({ dirSesion, envioReal = false, rutaSeco, log = () => {} }) {
  let receptor = async () => {}
  let acuse = () => {}
  let wa = null
  try {
    wa = await crearWhatsapp({
    dirSesion,
    clientes: 'todos',
    qrEnTerminal: false,
    adjuntos: true,
    onEntrega: (e) => acuse(e),
    log,
      onMensaje: async (entrada) => {
        const numero = wa?.numeroDe(entrada.senderId) || ''
        try { await receptor({ numero, texto: entrada.texto, ...(entrada.audio ? { audio: entrada.audio } : {}) }) } catch (error) { log(`prueba: error al procesar un entrante: ${error.message}`) }
      },
    })
  } catch (error) {
    log(`prueba: WhatsApp no arrancó (${error.message})`)
  }
  if (!wa) {
    log('prueba: sin Baileys, la línea queda desconectada. Instalá: npm install --no-save @whiskeysockets/baileys@7.0.0-rc.9 qrcode-terminal pino@9')
    return {
      nombre: 'sin-linea',
      numero: () => '',
      estado: () => ({ conectado: false, numero: '', qr: '', envioReal, error: 'Baileys no disponible' }),
      puedeEnviar: () => false,
      alRecibir() {},
      async enviar() { throw new Error('la línea de prueba no está disponible') },
      async enviarDocumento() { throw new Error('la línea de prueba no está disponible') },
      cerrar() {},
    }
  }
  return {
    nombre: 'baileys',
    numero: () => wa.estado().numero,
    estado: () => ({ ...wa.estado(), envioReal }),
    puedeEnviar: () => envioReal && wa.estado().conectado,
    alRecibir(fn) { receptor = fn },
    alEntregar(fn) { acuse = fn },
    existe: (numero) => wa.existe(numero),
    async enviar(destino, texto) {
      if (!envioReal) {
        if (rutaSeco) anexarJsonl(rutaSeco, { t: new Date().toISOString(), numero: destino, texto })
        return
      }
      if (!wa.estado().conectado) throw new Error('la línea de prueba no está conectada')
      return wa.enviar(`${destino}@s.whatsapp.net`, texto)
    },
    // PDF adjunto. En modo seco solo se registra (sin el archivo) en rutaSeco.
    async enviarDocumento(destino, { archivo, nombre, mimetype = 'application/pdf', caption = '' }) {
      if (!envioReal) {
        if (rutaSeco) anexarJsonl(rutaSeco, { t: new Date().toISOString(), numero: destino, documento: nombre, archivo, texto: caption })
        return
      }
      if (!wa.estado().conectado) throw new Error('la línea de prueba no está conectada')
      await wa.enviarDocumento(`${destino}@s.whatsapp.net`, { buffer: fs.readFileSync(archivo), fileName: nombre, mimetype, caption })
    },
    cerrar() { wa.cerrar() },
  }
}
