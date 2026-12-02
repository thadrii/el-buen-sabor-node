(() => {
  const historial = []
  const modal = document.getElementById('modalAsistente')
  const chat = document.getElementById('chatAsistente')
  const form = document.getElementById('formAsistente')
  const entrada = document.getElementById('entradaAsistente')
  const btnEnviar = document.getElementById('btnEnviarAsistente')
  const sugerencias = document.getElementById('sugerenciasAsistente')

  function agregarMensaje(quien, texto) {
    historial.push({ quien, texto })
    const item = document.createElement('div')
    item.className = `chat-msg ${quien}`
    item.textContent = texto
    chat.appendChild(item)
    chat.scrollTop = chat.scrollHeight
  }

  function mostrarSugerencias(lista) {
    sugerencias.innerHTML = ''
    if (!Array.isArray(lista) || lista.length === 0 || typeof window.agregarPlato !== 'function') return

    lista.forEach((plato) => {
      const fila = document.createElement('div')
      fila.className = 'item-line'
      const info = document.createElement('div')
      const titulo = document.createElement('strong')
      titulo.textContent = plato.nombre
      const sub = document.createElement('div')
      sub.className = 'muted'
      sub.textContent = `S/ ${Number(plato.precio || 0).toFixed(2)} · ~${plato.tiempoPrepMin || 10} min`
      info.appendChild(titulo)
      info.appendChild(sub)

      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'btn btn-primary'
      btn.textContent = '+ Agregar'
      btn.onclick = () => {
        window.agregarPlato(plato.id)
        cerrarAsistente()
      }

      fila.appendChild(info)
      fila.appendChild(btn)
      sugerencias.appendChild(fila)
    })
  }

  window.abrirAsistente = () => {
    modal.classList.add('open')
    entrada.focus()
  }

  window.cerrarAsistente = () => {
    modal.classList.remove('open')
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault()
    const consulta = entrada.value.trim()
    if (!consulta) return

    const previos = historial.slice(-6)
    agregarMensaje('yo', consulta)
    entrada.value = ''
    btnEnviar.disabled = true
    btnEnviar.textContent = '...'

    try {
      const headers = { 'Content-Type': 'application/json' }
      const token = localStorage.getItem('token')
      if (token) headers.Authorization = `Bearer ${token}`

      const res = await fetch('/api/asistente/preguntar', {
        method: 'POST',
        headers,
        body: JSON.stringify({ consulta, historial: previos })
      })
      const data = await res.json()
      agregarMensaje('ia', data.respuesta || data.mensaje || 'No pude responder ahora.')
      mostrarSugerencias(data.recomendaciones)
    } catch (_) {
      agregarMensaje('ia', 'No se pudo conectar con el asistente.')
    } finally {
      btnEnviar.disabled = false
      btnEnviar.textContent = 'Enviar'
    }
  })
})()
