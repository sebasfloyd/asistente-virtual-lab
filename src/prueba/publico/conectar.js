// Página de conexión: pestañas, copiar y el indicador en vivo (consulta /conectar/<token>/estado cada 3 s).
(function () {
  var main = document.querySelector('main')
  var token = main.getAttribute('data-token')
  var asistente = main.getAttribute('data-asistente')

  function copiar(texto, boton) {
    var listo = function () { var t = boton.textContent; boton.textContent = 'Copiado'; setTimeout(function () { boton.textContent = t }, 1500) }
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(texto).then(listo, function () { manual(texto); listo() })
    manual(texto); listo()
  }
  function manual(texto) {
    var a = document.createElement('textarea'); a.value = texto; document.body.appendChild(a); a.select()
    try { document.execCommand('copy') } catch (e) {}
    a.remove()
  }

  document.addEventListener('click', function (e) {
    var b = e.target.closest('button')
    if (!b) return
    if (b.dataset.copiar) copiar(document.querySelector(b.dataset.copiar).textContent.trim(), b)
    if (b.dataset.texto) copiar(b.dataset.texto, b)
    if (b.dataset.tab) {
      document.querySelectorAll('[data-tab]').forEach(function (x) { x.setAttribute('aria-selected', String(x === b)) })
      document.querySelectorAll('[data-panel]').forEach(function (p) { p.hidden = p.dataset.panel !== b.dataset.tab })
    }
  })

  function pintarPedidos(pedidos) {
    var lista = document.getElementById('lista-pedidos')
    lista.textContent = ''
    pedidos.forEach(function (p) {
      var d = document.createElement('div'); d.className = 'pedido'
      var t = document.createElement('p'); t.textContent = p.texto; d.appendChild(t)
      if (p.nota) { var n = document.createElement('small'); n.textContent = p.nota; d.appendChild(n) }
      var b = document.createElement('button'); b.type = 'button'; b.className = 'cop'; b.textContent = 'Copiar'; b.dataset.texto = p.texto; d.appendChild(b)
      lista.appendChild(d)
    })
  }

  function revisar() {
    fetch('/conectar/' + encodeURIComponent(token) + '/estado', { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null }).then(function (v) {
      if (!v) return setTimeout(revisar, 10000)
      if (v.conectado) {
        var ia = !v.ia || v.ia === 'Otra IA' ? 'IA' : v.ia
        document.getElementById('estado').classList.add('ok')
        document.getElementById('estado-texto').textContent = 'Tu ' + ia + ' ya habla con ' + asistente + ' ✅'
        pintarPedidos(v.pedidos || [])
        document.getElementById('pedidos').hidden = false
        if (ia === 'Claude' || ia === 'Grok') document.querySelector('[data-tab="' + ia.toLowerCase() + '"]').click()
        return
      }
      setTimeout(revisar, 3000)
    }).catch(function () { setTimeout(revisar, 10000) })
  }
  revisar()
})()
