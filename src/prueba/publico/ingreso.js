// Pantallas de ingreso: estado de carga en el botón (evita el doble envío) y el código solo con dígitos.
(function () {
  document.querySelectorAll('form').forEach(function (f) {
    f.addEventListener('submit', function (e) {
      if (f.dataset.enviando) return e.preventDefault()
      f.dataset.enviando = '1'
      var b = f.querySelector('button[data-cargando]')
      if (!b) return
      b.dataset.texto = b.textContent
      b.disabled = true
      b.textContent = ''
      var s = document.createElement('span'); s.className = 'spin'; s.setAttribute('aria-hidden', 'true')
      b.appendChild(s)
      b.appendChild(document.createTextNode(b.dataset.cargando))
    })
  })
  // Al volver con "atrás", el formulario queda usable otra vez.
  window.addEventListener('pageshow', function (e) {
    if (!e.persisted) return
    document.querySelectorAll('form').forEach(function (f) {
      delete f.dataset.enviando
      var b = f.querySelector('button[data-cargando]')
      if (b && b.dataset.texto) { b.disabled = false; b.textContent = b.dataset.texto }
    })
  })
  var c = document.querySelector('input.codigo')
  if (c) c.addEventListener('input', function () { var v = c.value.replace(/\D/g, '').slice(0, 6); if (v !== c.value) c.value = v })
})()
