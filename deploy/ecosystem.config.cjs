// pm2 de la prueba gratis en el servidor: pm2 start /opt/asistente-prueba/app/deploy/ecosystem.config.cjs && pm2 save
// Corre como el usuario de sistema asistente-prueba; las variables salen de /opt/asistente-prueba/.env (600).
module.exports = {
  apps: [{
    name: 'asistente-prueba',
    script: '/opt/asistente-prueba/app/src/prueba/index.js',
    cwd: '/opt/asistente-prueba/app',
    interpreter: '/usr/bin/node',
    interpreter_args: '--env-file=/opt/asistente-prueba/.env',
    uid: 'asistente-prueba',
    gid: 'asistente-prueba',
    max_memory_restart: '400M',
    restart_delay: 5000,
    time: true,
  }],
}
