// La línea de prueba compartida, detrás de una interfaz mínima para que el motor no dependa de Baileys:
//   { numero(): string, estado(): {conectado, numero, qr}, enviar(numero, texto): Promise, alRecibir(fn({numero, texto})) }
// crearLineaSimulada: para tests y para probar en la compu sin chip. crearLineaBaileys: WhatsApp real por QR.
import { crearWhatsapp } from '../canales/whatsapp.js'
import { anexarJsonl } from '../panel.js'

export function crearLineaSimulada({ numero = '5491100000000', falla = null } = {}) {
  let receptor = async () => {}
  const enviados = []
  return {
    nombre: 'simulada',
    enviados,
    numero: () => numero,
    estado: () => ({ conectado: true, numero, qr: '' }),
    alRecibir(fn) { receptor = fn },
    async enviar(destino, texto) {
      if (falla && falla(destino, texto, enviados.length)) throw new Error('falla simulada')
      enviados.push({ numero: String(destino), texto: String(texto), ts: Date.now() })
    },
    // Simula que alguien le escribe a la línea.
    entrar(desde, texto) { return receptor({ numero: String(desde), texto: String(texto) }) },
    para(destino) { return enviados.filter((e) => e.numero === String(destino)).map((e) => e.texto) },
    cerrar() {},
  }
}

// envioReal=false: no sale nada por WhatsApp; cada envío queda en rutaSeco (jsonl) para revisarlo.
export async function crearLineaBaileys({ dirSesion, envioReal = false, rutaSeco, log = () => {} }) {
  let receptor = async () => {}
  let wa = null
  wa = await crearWhatsapp({
    dirSesion,
    clientes: 'todos',
    log,
    onMensaje: async (entrada) => {
      const numero = wa?.numeroDe(entrada.senderId) || ''
      try { await receptor({ numero, texto: entrada.texto }) } catch (error) { log(`prueba: error al procesar un entrante: ${error.message}`) }
    },
  })
  if (!wa) throw new Error('Falta Baileys. Instalá: npm install --no-save @whiskeysockets/baileys@6.7.24 qrcode-terminal pino@9')
  return {
    nombre: 'baileys',
    numero: () => wa.estado().numero,
    estado: () => wa.estado(),
    alRecibir(fn) { receptor = fn },
    async enviar(destino, texto) {
      if (!envioReal) {
        if (rutaSeco) anexarJsonl(rutaSeco, { t: new Date().toISOString(), numero: destino, texto })
        return
      }
      if (!wa.estado().conectado) throw new Error('la línea de prueba no está conectada')
      await wa.enviar(`${destino}@s.whatsapp.net`, texto)
    },
    cerrar() { wa.cerrar() },
  }
}
