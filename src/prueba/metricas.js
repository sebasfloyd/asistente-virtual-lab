// npm run prueba:metricas: embudo de la tanda (alta → verificó → conectó IA → primer envío → primera respuesta) y detalle por cuenta.
import { pedirAdmin } from './admin-cliente.js'

const { ok, datos } = await pedirAdmin('/admin/metricas')
if (!ok) {
  console.log(`No se pudo: ${datos.error}`)
  process.exit(1)
}
const e = datos.embudo
const pct = (n) => (e.altas ? ` (${Math.round((100 * n) / e.altas)}%)` : '')
console.log(`Embudo: ${e.altas} altas → ${e.verificaron} verificaron${pct(e.verificaron)} → ${e.conectaron_ia} conectaron IA${pct(e.conectaron_ia)} → ${e.primer_envio} primer envío${pct(e.primer_envio)} → ${e.primera_respuesta} primera respuesta${pct(e.primera_respuesta)}`)
const dia = (iso) => (iso ? new Date(iso).toLocaleString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }) : '-')
console.table(datos.cuentas.map((c) => ({
  persona: `${c.nombre} (${c.asistente})`,
  estado: c.estado,
  alta: dia(c.alta),
  verificó: dia(c.verifico),
  'conectó IA': c.conecto_ia ? `${dia(c.conecto_ia)} ${c.ia}` : '-',
  'primer envío': dia(c.primer_envio),
  '1ª respuesta': dia(c.primera_respuesta),
  'días activos': c.dias_activos,
  enviados: c.enviados ?? '-',
  respuestas: c.respuestas ?? '-',
  'le escribió a la línea': c.mensajes_a_la_linea,
})))
