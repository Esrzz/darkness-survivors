// Va aparte de index.html porque la página no deja correr código escrito adentro (ver public/_headers)
// Justo después de publicar, el archivo del juego puede tardar unos segundos en estar: se vuelve a intentar solo
addEventListener('error', function (e) {
  var t = e.target
  if (!t || (t.tagName !== 'SCRIPT' && t.tagName !== 'LINK')) return
  var n = Number(sessionStorage.getItem('ds-reintentos') || 0)
  if (n >= 5) return
  sessionStorage.setItem('ds-reintentos', n + 1)
  setTimeout(function () { location.reload() }, 2500)
}, true)
addEventListener('load', function () {
  if (document.getElementById('root').childElementCount) sessionStorage.removeItem('ds-reintentos')
})
