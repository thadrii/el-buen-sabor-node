const Plato = require('../models/platoModel')
const Pedido = require('../models/pedidoModel')
const Mesa = require('../models/mesaModel')
const Resena = require('../models/resenaModel')
const { ai } = require('../config')

const normalizar = (s = '') =>
  String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')

const FUERA_DE_TEMA =
  /\b(chiste|broma|poema|cuento|cancion|clima|futbol|partido|politica|presidente|codigo|programar|javascript|python|matematica|tarea|pelicula|horoscopo)\b/

const IGNORAR = new Set([
  'que', 'los', 'las', 'una', 'uno', 'con', 'sin', 'del', 'mas', 'hay', 'son',
  'como', 'para', 'puedo', 'quiero', 'tienen', 'tiene', 'tenes', 'algo',
  'esta', 'este', 'unos', 'unas', 'tipo', 'cual', 'cuales', 'sabores', 'milenarios',
  'restaurante', 'carta', 'menu', 'precio', 'cuesta', 'vale', 'cuanto', 'costo',
  'ofreces', 'ofrecen', 'comer', 'creo', 'pero'
])

const ESTADO_TEXTO = {
  CREADO: 'recién enviado a cocina',
  EN_COCINA: 'en preparación en cocina',
  LISTO: 'listo para entregar',
  ENTREGADO: 'entregado en mesa'
}

const ACCION_CARRITO =
  /\b(agrega(?:me|lo|la|los|las)?|agregar|anad(?:e|eme|elo|ela|elos|elas|ir)|pon(?:me)?|sum(?:a|ame|ar)|al carrito|en el carrito|a mi carrito|dame (?:\d+|un|una|uno|dos|tres|cuatro|cinco))\b/

const NUMEROS_TEXTO = {
  un: 1, una: 1, uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5,
  seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10
}

const PALABRAS_ACCION = new Set([
  'agrega', 'agregame', 'agregalo', 'agregala', 'agregalos', 'agregalas', 'agregar',
  'anade', 'anademe', 'anadelo', 'anadela', 'anadelos', 'anadelas', 'anadir',
  'pon', 'ponme', 'suma', 'sumame', 'sumar', 'dame', 'carrito', 'pedido',
  'favor', 'por', 'esos', 'esas', 'eso', 'ambos', 'ambas', 'todos', 'todas',
  'recomendaste', 'sugeriste', 'mencionaste', 'plato', 'platos', 'primero', 'segundo'
])

const raizToken = (w = '') => (w.length > 4 ? w.replace(/(es|s)$/, '') : w)

function extraerPlatosParaCarrito(texto = '', platos = [], previos = []) {
  const q = normalizar(texto)
  const itemsPorId = new Map()
  let conPalabras = false

  for (const clausula of q.split(/(?:,|\by\b|\be\b)/)) {
    const mNum = clausula.match(/\b(\d+)\b(?!\s*ml)/) || clausula.match(/\b(un|una|uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez)\b/)
    const cantRaw = mNum ? (Number(mNum[1]) || NUMEROS_TEXTO[mNum[1]] || 1) : 1
    const cantidad = Math.min(20, Math.max(1, cantRaw))

    const palabras = clausula
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length > 2 && !IGNORAR.has(w) && !PALABRAS_ACCION.has(w) && !NUMEROS_TEXTO[w] && !/^\d+$/.test(w))

    if (!palabras.length) continue
    conPalabras = true

    const mejor = platos
      .map((p) => {
        const nomNorm = normalizar(p.nombre)
        const nomTokens = nomNorm.split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !IGNORAR.has(w))
        const nomRaices = new Set(nomTokens.map(raizToken))
        const hits = palabras.filter((w) => nomRaices.has(raizToken(w))).length
        if (!hits) return null
        const exactSub = clausula.includes(nomNorm) ? 10 : 0
        return { plato: p, score: exactSub + hits * 2 + (nomTokens.length ? hits / nomTokens.length : 0) }
      })
      .filter(Boolean)
      .sort((a, b) => b.score - a.score)[0]

    if (mejor) {
      const prev = itemsPorId.get(mejor.plato.id)
      itemsPorId.set(mejor.plato.id, { plato: mejor.plato, cantidad: (prev?.cantidad || 0) + cantidad })
    }
  }

  if (itemsPorId.size > 0 || conPalabras) {
    return [...itemsPorId.values()]
  }

  const ultimoIA = [...previos].reverse().find((m) => m.role === 'assistant')
  if (!ultimoIA) return []
  const mencionados = platos.filter((p) => normalizar(ultimoIA.content).includes(normalizar(p.nombre)))
  if (!mencionados.length) return []

  if (/\bsegundo\b/.test(q) && mencionados[1]) return [{ plato: mencionados[1], cantidad: 1 }]
  if (/\b(agregal[oa]|anadel[oa]|primero)\b/.test(q)) return [{ plato: mencionados[0], cantidad: 1 }]
  return mencionados.slice(0, 3).map((plato) => ({ plato, cantidad: 1 }))
}

function buscarPlatosEnLista(platos, consulta = '', historial = []) {
  const texto = normalizar(consulta.trim())
  const palabras = texto.split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !IGNORAR.has(w))

  if (!palabras.length && historial.length) {
    const recien = historial.map((m) => m.texto).reverse().join(' ')
    const delHistorial = platos.filter((p) => normalizar(recien).includes(normalizar(p.nombre)))
    if (delHistorial.length) return { exacta: true, platos: delHistorial.slice(0, 3) }
  }

  if (!texto || !palabras.length || /\b(todo|carta|menu|platos|comer|hoy|recomienda|ofreces|ofrecen)\b/.test(texto)) {
    const principales = platos.filter((p) => p.categoria === 'Platos')
    return { exacta: true, platos: (principales.length ? principales : platos).slice(0, 4) }
  }

  const exactos = platos.filter((p) => normalizar(`${p.nombre} ${p.categoria}`).includes(texto))
  if (exactos.length) return { exacta: true, platos: exactos.slice(0, 4) }

  const porPalabras = platos
    .map((p) => {
      const base = normalizar(`${p.nombre} ${p.descripcion} ${p.categoria} ${(p.etiquetas || []).join(' ')}`)
      const hits = palabras.filter((w) => base.includes(w)).length
      return { plato: p, hits }
    })
    .filter((x) => x.hits > 0)
    .sort((a, b) => b.hits - a.hits)

  if (porPalabras.length) {
    const exacta = porPalabras[0].hits >= palabras.length
    return { exacta, platos: porPalabras.slice(0, 3).map((x) => x.plato) }
  }

  return { exacta: false, platos: platos.filter((p) => p.categoria === 'Platos').slice(0, 3) }
}

function resumirPedidos(lista) {
  if (!lista.length) return 'ninguno'
  return lista
    .map((p) => `${p.mesaCodigo} (${p.codigo}, ${ESTADO_TEXTO[p.estado] || p.estado}${p.pagado ? ', pagado' : ''}): ${(p.items || []).map((i) => `${i.cantidad}x ${i.nombre}`).join(', ')}${p.notasGenerales ? ` [Nota: ${p.notasGenerales}]` : ''}`)
    .join(' | ')
}

class AsistenteService {
  async estadoPersonal(rol) {
    const platosLista = (await Plato.find({}).sort({ nombre: 1 })).map((p) => ({
      nombre: p.nombre,
      stock: p.stock ?? 20,
      activo: Boolean(p.activo)
    }))
    const stockPlatos = platosLista
      .map((p) => `${p.nombre}: ${p.stock}${p.activo ? '' : ' (oculto)'}`)
      .join(', ')

    if (rol === 'mozo') {
      const [pedidos, alertas] = await Promise.all([
        Pedido.find({ estado: { $in: ['CREADO', 'EN_COCINA', 'LISTO', 'ENTREGADO'] } }).sort({ createdAt: 1 }),
        Mesa.find({ $or: [{ llamandoMozo: true }, { estado: 'PIDIENDO_CUENTA' }] }).sort({ numero: 1 })
      ])
      const activos = pedidos.filter((p) => !(p.estado === 'ENTREGADO' && p.pagado))
      const listos = activos.filter((p) => p.estado === 'LISTO')
      const porPreparar = activos.filter((p) => p.estado === 'CREADO' || p.estado === 'EN_COCINA')
      return {
        listosParaEntregar: listos.length ? resumirPedidos(listos) : 'Ninguno todavía',
        pendientesEnCocina: porPreparar.length ? resumirPedidos(porPreparar) : 'Ninguno',
        alertasDeMesa: alertas.map((m) => `${m.codigo} (${m.motivoLlamado || m.estado})`).join(', ') || 'Ninguna',
        stockPlatos,
        platosLista,
        conteo: { listos: listos.length, enCocina: porPreparar.length, alertas: alertas.length }
      }
    }

    if (rol === 'cocinero') {
      const pedidos = await Pedido.find({ estado: { $in: ['CREADO', 'EN_COCINA'] } }).sort({ createdAt: 1 })
      const nuevos = pedidos.filter((p) => p.estado === 'CREADO')
      const preparando = pedidos.filter((p) => p.estado === 'EN_COCINA')
      return {
        nuevos: resumirPedidos(nuevos),
        preparando: resumirPedidos(preparando),
        stockPlatos,
        platosLista,
        conteo: { nuevos: nuevos.length, preparando: preparando.length }
      }
    }

    const [pedidos, mesas, resenas] = await Promise.all([Pedido.find({}), Mesa.find({}), Resena.find({})])
    const pagados = pedidos.filter((p) => p.pagado || p.estado === 'PAGADO')
    const ingresos = Number(pagados.reduce((acc, p) => acc + (p.total || 0), 0).toFixed(2))
    const ocupadas = mesas.filter((m) => m.estado !== 'LIBRE').length
    const enCocina = pedidos.filter((p) => p.estado === 'CREADO' || p.estado === 'EN_COCINA').length
    const prom = resenas.length ? (resenas.reduce((a, r) => a + r.estrellas, 0) / resenas.length).toFixed(1) : '5.0'
    return { totalPedidos: pedidos.length, pagados: pagados.length, ingresos, enCocina, mesasOcupadas: `${ocupadas}/${mesas.length}`, calificacion: `${prom}/5 (${resenas.length} reseñas)`, stockPlatos, platosLista }
  }

  async llamarLLM(messages) {
    const headers = { 'Content-Type': 'application/json' }
    if (ai.apiKey) headers.Authorization = `Bearer ${ai.apiKey}`

    const res = await fetch(ai.url, {
      method: 'POST',
      headers,
      body: JSON.stringify({ model: ai.model, temperature: 0, messages }),
      signal: AbortSignal.timeout(12000)
    })
    if (!res.ok) throw new Error(`AI error ${res.status}`)
    const data = await res.json()
    return (data.choices?.[0]?.message?.content || '').replace(/<think>[\s\S]*?<\/think>/g, '').trim()
  }

  respuestaLocal(rol, consulta, busq, estado) {
    const q = normalizar(consulta)
    if (rol !== 'cliente' && estado?.platosLista && /\b(stock|quedan|queda|cuant[oa]s|inventario|agotad|disponible)\b/.test(q)) {
      const palabras = q
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length > 2 && !IGNORAR.has(w) && !['stock', 'quedan', 'queda', 'cuantos', 'cuantas', 'inventario', 'platos'].includes(w))
      const coincidencias = palabras.length
        ? estado.platosLista.filter((p) => {
            const nomRaices = new Set(normalizar(p.nombre).split(/[^a-z0-9]+/).map(raizToken))
            return palabras.some((w) => nomRaices.has(raizToken(w)))
          })
        : []
      if (coincidencias.length) {
        return `Stock actual: ${coincidencias.map((p) => `${p.nombre}: ${p.stock} unidad(es)`).join(', ')}.`
      }
      return `Stock en carta: ${estado.stockPlatos}.`
    }
    if (rol === 'mozo') {
      if (q.includes('entregar') || q.includes('listo')) return `Listos para entregar: ${estado.listosParaEntregar}`
      if (q.includes('preparar') || q.includes('cocina') || q.includes('falta')) return `En cocina: ${estado.pendientesEnCocina}`
      if (q.includes('alerta') || q.includes('mesa') || q.includes('cuenta')) return `Alertas: ${estado.alertasDeMesa}`
      return `Salón: ${estado.conteo.listos} listo(s) para entregar, ${estado.conteo.enCocina} en cocina y ${estado.conteo.alertas} alerta(s).`
    }
    if (rol === 'cocinero') {
      return `En cocina tienes ${estado.conteo.nuevos} nuevo(s) (${estado.nuevos}) y ${estado.conteo.preparando} en preparación (${estado.preparando}).`
    }
    if (rol === 'admin') {
      return `Resumen: ${estado.totalPedidos} pedidos (${estado.pagados} pagados, S/ ${estado.ingresos}), ${estado.enCocina} en cocina, mesas ${estado.mesasOcupadas}, calificación ${estado.calificacion}.`
    }

    if (/\b(pagar|pago|tarjeta|yape|plin|efectivo|piso|pisos)\b/.test(q)) {
      return 'Puedes pagar desde tu mesa con Tarjeta, Yape / Plin o Efectivo. Estamos en Piso 1 y Piso 2.'
    }
    const lista = busq.platos.map((p) => `${p.nombre} (S/ ${p.precio})`).join(', ')
    if (!busq.exacta && /\b(tiene|tienen|tenes|hay|venden)\b/.test(q)) {
      return `No contamos con ese producto exacto en nuestra carta, pero con gusto te ofrecemos: ${lista}.`
    }
    return `Con gusto, en nuestra carta tenemos: ${lista}.`
  }

  respuestaValidaCliente(textoIA, platos, busq, esConsultaPago) {
    if (!textoIA || textoIA.startsWith('{')) return false
    if (/no tengo informaci[oó]n|no cuento con informaci[oó]n|no puedo confirmar/i.test(textoIA)) return false
    if (esConsultaPago) return true

    const mencionados = platos.filter((p) => normalizar(textoIA).includes(normalizar(p.nombre)))
    if (!mencionados.length) return false

    if (!busq.exacta && !/\bno\b/i.test(normalizar(textoIA))) return false

    const preciosPermitidos = new Set(mencionados.map((p) => Number(p.precio)))
    const preciosCitados = [
      ...textoIA.matchAll(/s\/\.?\s*(\d+(?:\.\d+)?)/gi),
      ...textoIA.matchAll(/(\d+(?:\.\d+)?)\s*soles/gi)
    ].map((m) => Number(m[1]))

    return !preciosCitados.some((n) => !preciosPermitidos.has(n))
  }

  async responder({ consulta = '', historial = [], rol = 'cliente', nombre = '' }) {
    const texto = typeof consulta === 'string' ? consulta.trim() : ''

    if (FUERA_DE_TEMA.test(normalizar(texto))) {
      const mensaje = 'Con gusto te ayudo, pero solo atiendo consultas sobre Sabores Milenarios (carta, platos, pedidos y atención).'
      return { mensaje, respuesta: mensaje, recomendaciones: [], modo: 'local' }
    }

    const previos = Array.isArray(historial)
      ? historial.slice(-4).filter((m) => m && m.texto).map((m) => ({
          role: m.quien === 'ia' ? 'assistant' : 'user',
          content: String(m.texto)
        }))
      : []

    if (rol === 'cliente') {
      const platos = await Plato.find({
        activo: true,
        $or: [{ stock: { $gt: 0 } }, { stock: { $exists: false } }]
      })
      const textoNorm = normalizar(texto)
      if (ACCION_CARRITO.test(textoNorm)) {
        const itemsAgregar = extraerPlatosParaCarrito(texto, platos, previos)
        if (itemsAgregar.length) {
          const accionesCarrito = itemsAgregar.map(({ plato, cantidad }) => ({
            platoId: plato.id,
            nombre: plato.nombre,
            precio: plato.precio,
            cantidad
          }))
          const resumen = itemsAgregar
            .map(({ plato, cantidad }) => `${cantidad}x ${plato.nombre} (S/ ${(plato.precio * cantidad).toFixed(2)})`)
            .join(', ')
          const mensaje = `Listo, agregué a tu carrito: ${resumen}. Puedes revisarlo abajo cuando quieras pedir.`
          return {
            mensaje,
            respuesta: mensaje,
            recomendaciones: itemsAgregar.map((x) => x.plato).slice(0, 3),
            accionesCarrito,
            modo: 'local'
          }
        }
      }

      const esConsultaPago = /\b(pagar|pago|tarjeta|yape|plin|efectivo|piso|pisos)\b/.test(textoNorm)
      const busq = esConsultaPago ? { exacta: true, platos: [] } : buscarPlatosEnLista(platos, texto, previos.map((m) => ({ texto: m.content })))

      const detalleRelevante = busq.platos
        .map((p) => `- ${p.nombre} (${p.categoria}, S/ ${p.precio}, ~${p.tiempoPrepMin} min): ${p.descripcion}`)
        .join('\n')

      const systemPrompt = esConsultaPago
        ? 'Eres el asistente amable de Sabores Milenarios. Responde en español breve y cordial. Datos reales: aceptamos Tarjeta, Yape / Plin y Efectivo en mesa; atendemos en Piso 1 y Piso 2.'
        : `Eres el asistente cordial de Sabores Milenarios. Responde en español breve y amable (2-3 frases). PROHIBIDO inventar platos, ingredientes o precios fuera de la lista.\n${busq.exacta ? 'Platos reales encontrados para esta consulta:' : 'No existe coincidencia exacta para lo pedido; aclara con amabilidad que no lo tenemos y ofrece únicamente estas opciones reales parecidas:'}\n${detalleRelevante}`

      try {
        const respuestaIA = await this.llamarLLM([
          { role: 'system', content: systemPrompt },
          ...previos,
          { role: 'user', content: texto || 'Hola' }
        ])
        if (this.respuestaValidaCliente(respuestaIA, platos, busq, esConsultaPago)) {
          const mencionados = platos.filter((p) => normalizar(respuestaIA).includes(normalizar(p.nombre)))
          const recs = esConsultaPago ? [] : (mencionados.length ? mencionados : busq.platos).slice(0, 3)
          return { mensaje: respuestaIA, respuesta: respuestaIA, recomendaciones: recs, modo: 'ia' }
        }
      } catch (_) {}

      const mensaje = this.respuestaLocal('cliente', texto, busq, null)
      return { mensaje, respuesta: mensaje, recomendaciones: busq.platos.slice(0, 3), modo: 'local' }
    }

    const estado = await this.estadoPersonal(rol)
    const { platosLista, ...datosPrompt } = estado
    const systemPrompt = `Eres el asistente operativo de Sabores Milenarios para ${nombre || rol} (${rol}). Responde breve, claro y amable en español usando SOLO estos datos en vivo (incluye stockPlatos si preguntan cuántos platos quedan):\n${JSON.stringify(datosPrompt)}`

    try {
      const respuestaIA = await this.llamarLLM([
        { role: 'system', content: systemPrompt },
        ...previos,
        { role: 'user', content: texto || 'Resumen actual' }
      ])
      if (respuestaIA && !respuestaIA.startsWith('{') && !/no tengo informaci[oó]n|no cuento con informaci[oó]n/i.test(respuestaIA)) {
        return { mensaje: respuestaIA, respuesta: respuestaIA, recomendaciones: [], modo: 'ia' }
      }
    } catch (_) {}

    const mensaje = this.respuestaLocal(rol, texto, null, estado)
    return { mensaje, respuesta: mensaje, recomendaciones: [], modo: 'local' }
  }
}

module.exports = AsistenteService
