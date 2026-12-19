// npm run prueba:simular-bienvenida: la bienvenida paso a paso de punta a punta, en la compu, con números falsos.
// Sin WhatsApp real (línea simulada), sin servidor y sin IA de verdad: la charla es un guion fijo que hace lo mismo que
// haría la IA (armar el borrador, mandarlo con el sí, contestar una pregunta). Escribe la transcripción en la salida y,
// con un argumento, en ese archivo (markdown).
import fs from 'node:fs'
import { crearAlmacen } from './almacen.js'
import { crearMotor } from './motor.js'
import { crearLineaSimulada } from './linea.js'

const PERSONA = '5491100000001' // +54 9 11 0000-0001, falso
const CONTACTO = '5491100000002' // +54 9 11 0000-0002, falso
const MIN = 60_000

let t = Date.parse('2026-12-21T10:00:00-03:00')
const linea = crearLineaSimulada({ numero: '5491100000000' })
const filas = []
const hora = () => new Date(t).toLocaleTimeString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', hour: '2-digit', minute: '2-digit', hour12: false })
const enviar = linea.enviar.bind(linea)
linea.enviar = async (numero, texto) => {
  const id = await enviar(numero, texto)
  filas.push(numero === PERSONA ? `${hora()} Max → Ana: ${texto}` : numero === CONTACTO ? `${hora()} Max → Agus (contacto): ${texto}` : `${hora()} Max → ${numero}: ${texto}`)
  return id
}
const enviarDoc = linea.enviarDocumento.bind(linea)
linea.enviarDocumento = async (numero, d) => { await enviarDoc(numero, d); filas.push(`${hora()} Max → Ana: [PDF ${d.nombre}] ${d.caption}`) }

// Guion de la IA de la charla: una respuesta por cada vez que la bienvenida le pasa el mensaje.
const guion = [
  async () => 'Soy Max, el asistente que te tocó en la prueba: le escribo a tus contactos por WhatsApp y te aviso lo que contestan.',
  async ({ ejecutar }) => { await ejecutar('preparar_mensaje', { contacto: 'Agus', texto: 'Ana te pregunta si te queda bien juntarse el viernes a la tarde' }); return '' },
  async ({ ejecutar }) => { await ejecutar('enviar_borradores', {}); return '' },
]
const llamadas = []
const charla = async (x) => { llamadas.push(x.historial.at(-1)?.content); const f = guion.shift(); return f ? f(x) : 'ok' }

const motor = crearMotor({ almacen: crearAlmacen(), linea, config: { pausaMs: [0, 0], onboarding: true, urlBase: 'https://prueba.ruptiveai.com' }, ahora: () => t, dormir: async () => {}, charla, log: () => {} })
linea.alRecibir((m) => motor.recibir(m))

async function escribe(quien, numero, texto, pausaMin = 1) {
  t += pausaMin * MIN
  filas.push(`${hora()} ${quien}: ${texto}`)
  await linea.entrar(numero, texto)
}
async function pasa(min) {
  for (let i = 0; i < min * 2; i++) { t += 30_000; await motor.tareasPeriodicas() }
}

filas.push('(Ana se anota en ruptiveai.com/asistente)')
const alta = await motor.altaWeb({ nombre: 'Ana Gómez', whatsapp: PERSONA })
await escribe('Ana', PERSONA, 'hola')
await pasa(5) // no le manda nada más hasta que conteste
await escribe('Ana', PERSONA, 'dale')
await escribe('Ana', PERSONA, 'esperá, quién sos vos?')
await escribe('Ana', PERSONA, 'Agus')
await escribe('Ana', PERSONA, '11 0000-0002')
await escribe('Ana', PERSONA, 'preguntale si le queda bien juntarnos el viernes a la tarde')
await escribe('Ana', PERSONA, 'sí')
await pasa(6)
await escribe('Agus', CONTACTO, 'Hola! sí, el viernes tipo 18 me viene bárbaro', 0)
await pasa(5)
await escribe('Ana', PERSONA, 'claude')
await escribe('Ana', PERSONA, 'listo')
await escribe('Ana', PERSONA, 'no encuentro conectores')
await escribe('Ana', PERSONA, 'ya está')
filas.push(`${hora()} (Ana pone su WhatsApp y el código en Claude: el conector queda andando)`)
motor.registrarActividad(alta.cuenta, 'claude-ai')
await new Promise((r) => setTimeout(r, 5))
await pasa(5)
await escribe('Ana', PERSONA, 'me pasás la guía?', 2)

const e = motor.metricas().embudo
filas.push('', `Embudo: ${e.altas} alta → ${e.verificaron} verificó → ${e.conectaron_ia} conectó IA → ${e.primer_envio} primer envío → ${e.primera_respuesta} primera respuesta`)
filas.push(`Mensajes que pasaron por la IA de la charla: ${llamadas.length} (${llamadas.map((x) => `"${x}"`).join(', ')})`)
const texto = filas.join('\n')
console.log(texto)
if (process.argv[2]) fs.writeFileSync(process.argv[2], `# Simulación de la bienvenida paso a paso\n\nGenerada con \`node src/prueba/simular-onboarding.js\` (línea simulada, números falsos, IA con guion fijo). Hora argentina.\n\n\`\`\`\n${texto}\n\`\`\`\n`)
