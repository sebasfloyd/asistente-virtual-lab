// Herramientas MCP de la prueba gratis. La cuenta SIEMPRE sale del token (authInfo.extra.user_id), nunca de un argumento.
import { ErrorPrueba } from './motor.js'

export const INSTRUCCIONES = 'Sos el panel del asistente de WhatsApp de esta persona, en su prueba gratis de 7 días. '
  + 'Empezá con estado. El asistente solo le puede escribir a la persona misma ("yo") y a hasta 3 contactos que sume con sumar_contacto. '
  + 'Para mandar un WhatsApp son dos pasos: preparar_mensaje arma el borrador y muestra la vista previa (no envía nada); '
  + 'mostrásela a la persona y, solo si dice que sí, llamá a enviar_mensaje con el borrador_id. '
  + 'No saludes ni presentes al asistente en el texto: el sistema agrega solo "Hola, soy <asistente>, el asistente de <nombre>." a los mensajes a contactos. '
  + 'Escribí en el tono de la persona, corto, un WhatsApp por renglón. Para ver qué contestaron, ver_respuestas.'

export function registrarHerramientasPrueba(servidor, { motor, z, auditar = () => {} }) {
  const envolver = (nombre, fn) => async (args, extra) => {
    const cuenta = extra?.authInfo?.extra?.user_id
    const reg = { herramienta: nombre, cuenta, cliente: extra?.authInfo?.extra?.client }
    try {
      if (!cuenta) throw new ErrorPrueba('Sin cuenta: volvé a conectar el asistente.')
      const r = await fn(cuenta, args || {})
      auditar({ ...reg, ok: true })
      return { content: [{ type: 'text', text: r.texto }] }
    } catch (error) {
      const conocido = error instanceof ErrorPrueba
      auditar({ ...reg, ok: false, error: conocido ? error.message.slice(0, 160) : 'interno' })
      if (!conocido) console.error('prueba', nombre, error)
      return { content: [{ type: 'text', text: conocido ? error.message : 'Error interno. Probá de nuevo en un rato.' }], isError: true }
    }
  }
  const lectura = { readOnlyHint: true, destructiveHint: false, openWorldHint: false }
  const contacto = z.string().min(1).max(60)

  servidor.registerTool('estado', {
    title: 'Estado de mi asistente',
    description: 'Muestra el estado de la prueba gratis: nombre del asistente, días que quedan y cuándo vence, contactos sumados (máximo 3), cuántos WhatsApp mandó hoy (tope 20), el horario permitido y cuántas respuestas hay sin ver. Llamala primero.',
    inputSchema: {},
    annotations: lectura,
  }, envolver('estado', (cuenta) => motor.estado(cuenta)))

  servidor.registerTool('sumar_contacto', {
    title: 'Sumar un contacto',
    description: 'Suma a alguien a quien el asistente le va a poder escribir por WhatsApp (máximo 3 a la vez durante la prueba). Pedile a la persona el nombre y el número con característica. Si ese número ya está en otra prueba, no se puede sumar.',
    inputSchema: {
      nombre: z.string().min(2).max(40).describe('Cómo se llama el contacto, por ejemplo "Martín"'),
      numero: z.string().min(6).max(30).describe('Su WhatsApp con característica: 11 2345-6789, +54 9 351 123-4567 o internacional con +'),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, envolver('sumar_contacto', (cuenta, a) => motor.sumarContacto(cuenta, a)))

  servidor.registerTool('quitar_contacto', {
    title: 'Quitar un contacto',
    description: 'Saca a un contacto de la lista: el asistente ya no le puede escribir y sus respuestas dejan de llegar. Libera un lugar de los 3.',
    inputSchema: { contacto: contacto.describe('Nombre o número del contacto, como figura en estado') },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
  }, envolver('quitar_contacto', (cuenta, a) => motor.quitarContacto(cuenta, a)))

  servidor.registerTool('preparar_mensaje', {
    title: 'Preparar un WhatsApp (borrador)',
    description: 'Arma un borrador de WhatsApp y devuelve la vista previa exacta y un borrador_id. NO envía nada. Cada renglón del texto sale como un WhatsApp aparte (máximo 300 caracteres por renglón y 5 renglones). A los contactos, el sistema agrega al principio la presentación del asistente: no la escribas vos. El borrador vence en 10 minutos y sirve una sola vez.',
    inputSchema: {
      para: z.string().min(1).max(60).describe('"yo" para escribirle a la persona misma, o el nombre (o número) de un contacto sumado'),
      texto: z.string().min(1).max(2000).describe('El mensaje; un renglón por WhatsApp'),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, envolver('preparar_mensaje', (cuenta, a) => motor.preparar(cuenta, a)))

  servidor.registerTool('enviar_mensaje', {
    title: 'Enviar el WhatsApp',
    description: 'Manda por WhatsApp el borrador armado con preparar_mensaje, exactamente como se mostró. Usala solo después de que la persona vio la vista previa y dijo que sí.',
    inputSchema: { borrador_id: z.string().min(4).max(64).describe('El borrador_id que devolvió preparar_mensaje') },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
  }, envolver('enviar_mensaje', (cuenta, a) => motor.enviar(cuenta, a)))

  servidor.registerTool('ver_respuestas', {
    title: 'Ver respuestas',
    description: 'Muestra lo que contestaron por WhatsApp. Sin contacto: las últimas respuestas de todos. Con contacto: la charla completa con esa persona (lo que mandó el asistente y lo que respondió).',
    inputSchema: {
      contacto: z.string().max(60).optional().describe('Nombre o número de un contacto, o "yo". Vacío = todas las respuestas'),
      limite: z.number().int().min(1).max(100).optional().describe('Cuántos mensajes (20 por defecto)'),
    },
    annotations: lectura,
  }, envolver('ver_respuestas', (cuenta, a) => motor.verRespuestas(cuenta, a)))
}
