const Plato = require('../models/platoModel')
const Pedido = require('../models/pedidoModel')
const Mesa = require('../models/mesaModel')
const Resena = require('../models/resenaModel')
const { ai } = require('../config')

const normalizar = (s = '') =>
  String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')

const FUERA_DE_TEMA =
  /\b(chiste|broma|poema|cuento|cancion|clima|futbol|partido|politica|presidente|codigo|programar|javascript|python|matematica|tarea|pelicula|horoscopo)\b/

const IGNORAR = new Set(['como', 'para', 'puedo', 'quiero', 'tienen', 'tiene', 'tenes', 'algo', 'esta', 'este', 'unos', 'unas', 'tipo', 'cual', 'cuales', 'buen', 'sabor', 'restaurante', 'carta', 'menu', 'precio', 'cuesta', 'vale', 'cuanto', 'costo'])

function buscarPlatosEnLista(platos, termino = '', historial = []) {
  const texto = normalizar(termino.trim())
  const palabras = texto.split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !IGNORAR.has(w))

  if (!palabras.length && historial.length) {
    const ultimoTexto = historial.map((m) => m.texto).reverse().join(' ')
    const delHistorial = platos.filter((p) => normalizar(ultimoTexto).includes(normalizar(p.nombre)))
    if (delHistorial.length) return { exacta: true, platos: delHistorial.slice(0, 3) }
  }

  if (!texto || !palabras.length || /^(todo|carta|menu|platos|comer|hoy|recomienda)/.test(texto)) {
    const principales = platos.filter((p) => p.categoria === 'Platos')
    return { exacta: true, platos: (principales.length ? principales : platos).slice(0, 4) }
  }

  const exactos = platos.filter((p) =>
    normalizar(`${p.nombre} ${p.categoria}`).includes(texto)
  )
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
    const todasCoinciden = palabras.length > 0 && porPalabras[0].hits >= palabras.length
    return { exacta: todasCoinciden, platos: porPalabras.slice(0, 3).map((x) => x.plato) }
  }

  return { exacta: false, platos: platos.filter((p) => p.categoria === 'Platos').slice(0, 3) }
}

const ESTADO_TEXTO = {
  CREADO: 'recién enviado a cocina',
  EN_COCINA: 'en preparación en cocina',
  LISTO: 'listo para entregar',
  ENTREGADO: 'entregado en mesa'
}

function resumirPedidos(lista) {
  if (!lista.length) return 'ninguno'
  return lista
    .map((p) => `${p.mesaCodigo} (${p.codigo}, ${ESTADO_TEXTO[p.estado] || p.estado}${p.pagado ? ', pagado' : ''}): ${(p.items || []).map((i) => `${i.cantidad}x ${i.nombre}`).join(', ')}${p.notasGenerales ? ` [Nota: ${p.notasGenerales}]` : ''}`)
    .join(' | ')
}

const TOOLS_CLIENTE = [
  {
    type: 'function',
    function: {
      name: 'buscar_platos',
      description: 'Busca platos, bebidas, entradas o postres en la carta real del restaurante y devuelve su nombre exacto y precio.',
      parameters: {
        type: 'object',
        properties: {
          termino: { type: 'string', description: 'Nombre o categoría a buscar (ej: milanesa, anticuchos, chicha, postre, todo)' }
        },
        required: ['termino']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'info_restaurante',
      description: 'Devuelve formas de pago aceptadas y pisos del restaurante.',
      parameters: { type: 'object', properties: {} }
    }
  }
]

const TOOLS_PERSONAL = [
  {
    type: 'function',
    function: {
      name: 'consultar_estado',
      description: 'Obtiene el estado en vivo de pedidos, alertas de mesa o resumen de ventas según el rol.',
      parameters: {
        type: 'object',
        properties: {
          filtro: { type: 'string', description: 'Qué consultar: todo, listos, cocina o alertas' }
        },
        required: ['filtro']
      }
    }
  }
]

class AsistenteService {
  async estadoPersonal(rol) {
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
        conteo: { nuevos: nuevos.length, preparando: preparando.length }
      }
    }

    const [pedidos, mesas, resenas] = await Promise.all([Pedido.find({}), Mesa.find({}), Resena.find({})])
    const pagados = pedidos.filter((p) => p.pagado || p.estado === 'PAGADO')
    const ingresos = Number(pagados.reduce((acc, p) => acc + (p.total || 0), 0).toFixed(2))
    const ocupadas = mesas.filter((m) => m.estado !== 'LIBRE').length
    const enCocina = pedidos.filter((p) => p.estado === 'CREADO' || p.estado === 'EN_COCINA').length
    const prom = resenas.length ? (resenas.reduce((a, r) => a + r.estrellas, 0) / resenas.length).toFixed(1) : '5.0'
    return { totalPedidos: pedidos.length, pagados: pagados.length, ingresos, enCocina, mesasOcupadas: `${ocupadas}/${mesas.length}`, calificacion: `${prom}/5 (${resenas.length} reseñas)` }
  }

  async llamarLLM(messages, tools) {
    const headers = { 'Content-Type': 'application/json' }
    if (ai.apiKey) headers.Authorization = `Bearer ${ai.apiKey}`

    const body = { model: ai.model, temperature: 0.2, messages }
    if (tools?.length) body.tools = tools

    const res = await fetch(ai.url, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(12000)
    })
    if (!res.ok) throw new Error(`AI error ${res.status}`)
    const data = await res.json()
    return data.choices?.[0]?.message || {}
  }

  async ejecutarHerramienta(nombre, args, rol, platos, encontrados, historial) {
    if (nombre === 'buscar_platos') {
      const res = buscarPlatosEnLista(platos, args?.termino || '', historial)
      encontrados.push(...res.platos)
      return {
        disponibleExacto: res.exacta,
        nota: res.exacta ? 'Disponible en carta.' : 'No tenemos ese plato exacto; aclara que no lo tenemos y ofrece las opciones parecidas de abajo.',
        platos: res.platos.map((p) => ({
          nombre: p.nombre,
          categoria: p.categoria,
          precioSoles: p.precio,
          tiempoPrepMin: p.tiempoPrepMin,
          descripcion: p.descripcion
        }))
      }
    }
    if (nombre === 'info_restaurante') {
      return {
        restaurante: 'El Buen Sabor',
        moneda: 'Soles (S/)',
        pagosEnMesa: ['Tarjeta', 'Yape / Plin', 'Efectivo'],
        pisos: 'Piso 1 y Piso 2'
      }
    }
    if (nombre === 'consultar_estado') {
      return this.estadoPersonal(rol)
    }
    return {}
  }

  respuestaLocal(rol, consulta, platos, estado, historial = []) {
    const q = normalizar(consulta)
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

    if (/\b(pagar|pago|tarjeta|yape|plin|efectivo)\b/.test(q)) {
      return { texto: 'Puedes pagar desde tu mesa con Tarjeta, Yape / Plin o Efectivo.', platos: [] }
    }
    const busq = buscarPlatosEnLista(platos, consulta, historial)
    const lista = busq.platos.map((p) => `${p.nombre} (S/ ${p.precio})`).join(', ')
    if (!busq.exacta && /\b(tiene|tienen|tenes|hay|venden)\b/.test(q)) {
      return { texto: `No tenemos exactamente eso, pero sí contamos con: ${lista}.`, platos: busq.platos }
    }
    if (/\b(cuanto|precio|vale|cuesta)\b/.test(q)) {
      return { texto: `Con gusto: ${lista}.`, platos: busq.platos }
    }
    return { texto: `Con gusto, aquí tienes: ${lista}.`, platos: busq.platos }
  }

  async responder({ consulta = '', historial = [], rol = 'cliente', nombre = '' }) {
    const texto = typeof consulta === 'string' ? consulta.trim() : ''

    if (FUERA_DE_TEMA.test(normalizar(texto))) {
      const mensaje = 'Con gusto te ayudo, pero solo atiendo consultas sobre El Buen Sabor (carta, platos, pedidos y atención).'
      return { mensaje, respuesta: mensaje, recomendaciones: [], modo: 'local' }
    }

    const platos = rol === 'cliente' ? await Plato.find({ activo: true }) : []
    const encontrados = []
    const tools = rol === 'cliente' ? TOOLS_CLIENTE : TOOLS_PERSONAL

    const systemPrompt = rol === 'cliente'
      ? 'Eres el asistente amable y cordial de El Buen Sabor. Responde en español con un tono cercano y natural, breve (2-3 frases). Usa buscar_platos para platos/precios o info_restaurante para pagos/pisos. Solo menciona ingredientes y precios que aparezcan en los resultados; si disponibleExacto es false, aclara con amabilidad que no tenemos ese plato exacto y ofrece las opciones reales devueltas. Solo habla del restaurante.'
      : `Eres el asistente operativo de El Buen Sabor para ${nombre || rol} (${rol}). Usa consultar_estado, distingue claramente entre listosParaEntregar y pendientesEnCocina, y responde breve y amable en español.`

    const previos = Array.isArray(historial)
      ? historial.slice(-6).filter((m) => m && m.texto).map((m) => ({
          role: m.quien === 'ia' ? 'assistant' : 'user',
          content: String(m.texto)
        }))
      : []

    const messages = [
      { role: 'system', content: systemPrompt },
      ...previos,
      { role: 'user', content: texto || 'Hola' }
    ]

    try {
      let msg = await this.llamarLLM(messages, tools)

      if (msg.tool_calls?.length) {
        messages.push(msg)
        for (const tc of msg.tool_calls) {
          let args = {}
          try { args = JSON.parse(tc.function?.arguments || '{}') } catch {}
          const resultado = await this.ejecutarHerramienta(tc.function?.name, args, rol, platos, encontrados, previos)
          messages.push({ role: 'tool', tool_call_id: tc.id, content: JSON.stringify(resultado) })
        }
        msg = await this.llamarLLM(messages, [])
      }

      const respuestaIA = (msg.content || '').replace(/<think>[\s\S]*?<\/think>/g, '').trim()
      if (respuestaIA && !respuestaIA.startsWith('{')) {
        if (rol === 'cliente') {
          const esConsultaPago = /\b(pagar|pago|tarjeta|yape|plin|efectivo|piso|pisos)\b/.test(normalizar(texto))
          const mencionados = platos.filter((p) => normalizar(respuestaIA).includes(normalizar(p.nombre)))
          const preciosPermitidos = new Set((mencionados.length ? mencionados : (encontrados.length ? encontrados : platos)).map((p) => Number(p.precio)))
          const preciosCitados = [
            ...respuestaIA.matchAll(/s\/\.?\s*(\d+(?:\.\d+)?)/gi),
            ...respuestaIA.matchAll(/(\d+(?:\.\d+)?)\s*soles/gi)
          ].map((m) => Number(m[1]))
          const evasivo = /no tengo informaci[oó]n|no cuento con informaci[oó]n|no puedo confirmar/i.test(respuestaIA)
          const niegaPlatoExistente = mencionados.length > 0 && /\bno (tengo|tenemos) .*disponible/i.test(respuestaIA)
          if (!evasivo && !niegaPlatoExistente && !preciosCitados.some((n) => !preciosPermitidos.has(n))) {
            const recs = esConsultaPago ? [] : (mencionados.length ? mencionados : encontrados).slice(0, 3)
            return { mensaje: respuestaIA, respuesta: respuestaIA, recomendaciones: recs, modo: 'ia' }
          }
        } else {
          return { mensaje: respuestaIA, respuesta: respuestaIA, recomendaciones: [], modo: 'ia' }
        }
      }
    } catch (_) {}

    if (rol === 'cliente') {
      const local = this.respuestaLocal('cliente', texto, platos, null, previos)
      return { mensaje: local.texto, respuesta: local.texto, recomendaciones: local.platos.slice(0, 3), modo: 'local' }
    }
    const estado = await this.estadoPersonal(rol)
    const mensaje = this.respuestaLocal(rol, texto, [], estado)
    return { mensaje, respuesta: mensaje, recomendaciones: [], modo: 'local' }
  }
}

module.exports = AsistenteService
