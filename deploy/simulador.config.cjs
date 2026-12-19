// pm2 del simulador de WhatsApp (src/prueba/simulador-web.js), aparte de la prueba gratis:
//   pm2 start /opt/asistente-prueba/app/deploy/simulador.config.cjs && pm2 save
// Mismo usuario y mismo .env que asistente-prueba (usa PRUEBA_CLAVE_ADMIN y la IA de la charla), pero no lee PRUEBA_DIR
// ni la línea: datos en memoria, línea simulada, puerto 8831 solo en 127.0.0.1. nginx lo sirve en /simulador/.
module.exports = {
  apps: [{
    name: 'asistente-simulador',
    script: '/opt/asistente-prueba/app/src/prueba/simulador-web.js',
    cwd: '/opt/asistente-prueba/app',
    interpreter: '/usr/bin/node',
    interpreter_args: '--env-file=/opt/asistente-prueba/.env',
    uid: 'asistente-prueba',
    gid: 'asistente-prueba',
    env: { SIMULADOR_PUERTO: '8831', SIMULADOR_HOST: '127.0.0.1', SIMULADOR_ARRANCAR: '1' },
    max_memory_restart: '200M',
    restart_delay: 5000,
    time: true,
  }],
}
