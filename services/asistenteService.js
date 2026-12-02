const Plato = require('../models/platoModel')
const Pedido = require('../models/pedidoModel')
const Mesa = require('../models/mesaModel')
const Resena = require('../models/resenaModel')
const { ai } = require('../config')

const normalizar = (s = '') =>
  String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')

const FUERA_DE_TEMA =
  /\b(chiste|broma|poema|cuento|cancion|clima|futbol|partido|politica|presidente|codigo|programar|javascript|python|matematica|tarea|pelicula|horoscopo)\b/

const SINONIMOS = {
  comer: ['platos', 'favorito'],
  almorzar: ['platos', 'favorito'],
  cenar: ['platos', 'favorito'],
  carta: ['platos', 'entradas', 'favorito'],
  menu: ['platos', 'entradas', 'favorito'],
  recomienda: ['platos', 'favorito'],
  hambre: ['abundante', 'carne', 'platos'],
  rapido: ['rapido', 'ligero'],
  apuro: ['rapido'],
  ligero: ['ligero', 'frio', 'entradas'],
  fresco: ['ligero', 'frio', 'bebida', 'pescado'],
  tomar: ['bebidas', 'bebida'],
  bebida: ['bebidas', 'bebida'],
  sed: ['bebidas', 'bebida'],
  dulce: ['postres', 'postre'],
  postre: ['postres', 'postre'],
  entrada: ['entradas', 'entrada'],
  barato: ['economico'],
  economico: ['economico'],
  carne: ['carne'],
  pescado: ['pescado', 'ceviche']
}

function sugerirPlatos(platos, consulta = '') {
  const texto = normalizar(consulta.trim())
  const principales = platos.filter((p) => p.categoria === 'Platos')

  if (!texto) {
    return (principales.length ? principales : platos).slice(0, 3)
  }

  const ignorar = new Set(['como', 'para', 'puedo', 'quiero', 'tienen', 'tiene', 'algo', 'esta', 'este', 'unos', 'unas'])
  const terminos = new Set(texto.split(/[^a-z0-9]+/).filter((w) => w.length > 3 && !ignorar.has(w)))
  for (const [clave, extras] of Object.entries(SINONIMOS)) {
    if (texto.includes(clave)) extras.forEach((e) => terminos.add(e))
  }

  const pideComida = /\b(comer|almorzar|cenar|carta|menu|plato|recomienda|sugiere|hoy)\b/.test(texto)

  const puntuados = platos.map((p) => {
    const base = normalizar(`${p.nombre} ${p.descripcion} ${p.categoria} ${(p.etiquetas || []).join(' ')}`)
    let puntos = 0
    for (const term of terminos) {
      if (base.includes(term)) puntos += normalizar(p.nombre).includes(term) ? 6 : 2
    }
    if (pideComida && p.categoria === 'Platos') puntos += 2
    if (texto.includes('rapido') || texto.includes('apuro')) puntos += Math.max(0, 15 - p.tiempoPrepMin) * 0.3
    if (texto.includes('barato') || texto.includes('economico')) puntos += Math.max(0, 35 - p.precio) * 0.15
    return { plato: p, puntos }
  })

  if (puntuados.every((x) => x.puntos === 0)) {
    return (principales.length ? principales : platos).slice(0, 3)
  }

  return puntuados
    .sort((a, b) => b.puntos - a.puntos || a.plato.tiempoPrepMin - b.plato.tiempoPrepMin)
    .slice(0, 3)
    .map((x) => x.plato)
}

function resumirPedidos(lista) {
  if (!lista.length) return 'ninguno'
  return lista
    .map((p) => `${p.mesaCodigo} (${p.codigo}, ${p.estado}${p.pagado ? ', pagado' : ''}): ${(p.items || []).map((i) => `${i.cantidad}x ${i.nombre}`).join(', ')}${p.notasGenerales ? ` [Nota: ${p.notasGenerales}]` : ''}`)
    .join(' | ')
}

class AsistenteService {
  async obtenerContexto(rol) {
    if (rol === 'mozo') {
      const [pedidos, alertas] = await Promise.all([
        Pedido.find({ estado: { $in: ['CREADO', 'EN_COCINA', 'LISTO', 'ENTREGADO'] } }).sort({ createdAt: 1 }),
        Mesa.find({ $or: [{ llamandoMozo: true }, { estado: 'PIDIENDO_CUENTA' }] }).sort({ numero: 1 })
      ])
      const activos = pedidos.filter((p) => !(p.estado === 'ENTREGADO' && p.pagado))
      const listos = activos.filter((p) => p.estado === 'LISTO')
      const porPreparar = activos.filter((p) => p.estado === 'CREADO' || p.estado === 'EN_COCINA')
      const resumen = `Pedidos listos para entregar: ${resumirPedidos(listos)}. Pedidos en cocina: ${resumirPedidos(porPreparar)}. Alertas: ${alertas.map((m) => `${m.codigo} (${m.motivoLlamado || m.estado})`).join(', ') || 'ninguna'}.`
      return { rol, listos, porPreparar, alertas, resumen, recomendaciones: [] }
    }

    if (rol === 'cocinero') {
      const pedidos = await Pedido.find({ estado: { $in: ['CREADO', 'EN_COCINA'] } }).sort({ createdAt: 1 })
      const nuevos = pedidos.filter((p) => p.estado === 'CREADO')
      const preparando = pedidos.filter((p) => p.estado === 'EN_COCINA')
      const resumen = `Nuevos: ${resumirPedidos(nuevos)}. En preparación: ${resumirPedidos(preparando)}.`
      return { rol, nuevos, preparando, resumen, recomendaciones: [] }
    }

    if (rol === 'admin') {
      const [pedidos, mesas, resenas] = await Promise.all([Pedido.find({}), Mesa.find({}), Resena.find({})])
      const pagados = pedidos.filter((p) => p.pagado || p.estado === 'PAGADO')
      const ingresos = pagados.reduce((acc, p) => acc + (p.total || 0), 0).toFixed(2)
      const ocupadas = mesas.filter((m) => m.estado !== 'LIBRE').length
      const enCocina = pedidos.filter((p) => p.estado === 'CREADO' || p.estado === 'EN_COCINA').length
      const prom = resenas.length ? (resenas.reduce((a, r) => a + r.estrellas, 0) / resenas.length).toFixed(1) : '5.0'
      const resumen = `Total pedidos: ${pedidos.length}, pagados: ${pagados.length}, ingresos: S/ ${ingresos}, en cocina: ${enCocina}, mesas ocupadas: ${ocupadas}/${mesas.length}, calificación: ${prom}/5 (${resenas.length} reseñas).`
      return { rol, resumen, recomendaciones: [] }
    }

    const platos = await Plato.find({ activo: true })
    const carta = platos.map((p) => `- ${p.nombre} (${p.categoria}, S/ ${p.precio}, ~${p.tiempoPrepMin} min): ${p.descripcion}`).join('\n')
    return { rol: 'cliente', platos, resumen: `Carta real disponible:\n${carta}`, recomendaciones: [] }
  }

  async consultarIA(systemPrompt, historial = [], consulta = '') {
    const previos = Array.isArray(historial)
      ? historial.slice(-6).filter((m) => m && m.texto).map((m) => ({
          role: m.quien === 'ia' ? 'assistant' : 'user',
          content: String(m.texto)
        }))
      : []

    const headers = { 'Content-Type': 'application/json' }
    if (ai.apiKey) headers.Authorization = `Bearer ${ai.apiKey}`

    const res = await fetch(ai.url, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: ai.model,
        temperature: 0,
        messages: [
          { role: 'system', content: systemPrompt },
          ...previos,
          { role: 'user', content: consulta || 'Dame un resumen rápido.' }
        ]
      }),
      signal: AbortSignal.timeout(12000)
    })

    if (!res.ok) throw new Error(`AI error ${res.status}`)
    const data = await res.json()
    return (data.choices?.[0]?.message?.content || '').replace(/<think>[\s\S]*?<\/think>/g, '').trim()
  }

  respuestaLocal(ctx, consulta = '') {
    const q = normalizar(consulta)
    if (ctx.rol === 'mozo') {
      if (q.includes('entregar') || q.includes('listo')) {
        return ctx.listos.length ? `Listos para entregar: ${resumirPedidos(ctx.listos)}` : 'No hay pedidos listos para entregar.'
      }
      if (q.includes('preparar') || q.includes('cocina') || q.includes('falta')) {
        return ctx.porPreparar.length ? `En cocina: ${resumirPedidos(ctx.porPreparar)}` : 'No hay pedidos pendientes en cocina.'
      }
      if (q.includes('alerta') || q.includes('mesa') || q.includes('cuenta') || q.includes('llam')) {
        return ctx.alertas.length ? `Alertas: ${ctx.alertas.map((m) => `${m.codigo} (${m.motivoLlamado || m.estado})`).join(', ')}` : 'Sin alertas activas.'
      }
      return `Salón: ${ctx.listos.length} listo(s) para entregar, ${ctx.porPreparar.length} en cocina y ${ctx.alertas.length} alerta(s).`
    }

    if (ctx.rol === 'cocinero') {
      return ctx.nuevos.length + ctx.preparando.length
        ? `Nuevos: ${ctx.nuevos.length}, en preparación: ${ctx.preparando.length}. ${ctx.resumen}`
        : 'Cocina al día: sin pedidos pendientes.'
    }

    if (ctx.rol === 'admin') return ctx.resumen

    if (!ctx.platos.length) return 'No hay platos disponibles en la carta ahora.'
    return `Opciones recomendadas hoy: ${ctx.recomendaciones.map((p) => `${p.nombre} (S/ ${p.precio})`).join(', ')}.`
  }

  async responder({ consulta = '', historial = [], rol = 'cliente', nombre = '' }) {
    const texto = typeof consulta === 'string' ? consulta.trim() : ''

    if (FUERA_DE_TEMA.test(normalizar(texto))) {
      const mensaje = 'Solo atiendo consultas sobre El Buen Sabor (carta, platos, pedidos y atención del restaurante).'
      return { mensaje, respuesta: mensaje, recomendaciones: [], modo: 'local' }
    }

    const ctx = await this.obtenerContexto(rol)
    if (ctx.rol === 'cliente') {
      ctx.recomendaciones = sugerirPlatos(ctx.platos, texto)
    }

    const rolInfo = {
      cliente: `Asistente de mesa de El Buen Sabor. Sugiere 2 o 3 platos EXACTOS de la carta real (por ejemplo: ${ctx.recomendaciones.map((p) => p.nombre).join(', ')}). PROHIBIDO inventar platos que no estén en la lista.`,
      mozo: `Asistente del mozo ${nombre}. Informa pedidos listos, en cocina y alertas.`,
      cocinero: `Asistente de cocina para ${nombre}. Informa comandas pendientes y notas.`,
      admin: `Asistente del administrador ${nombre}. Resume ventas, pedidos, mesas y reseñas.`
    }[ctx.rol]

    const systemPrompt = `${rolInfo}\nReglas: Responde breve en español solo sobre el restaurante El Buen Sabor usando ÚNICAMENTE los datos reales de abajo. No inventes platos ni ingredientes. Si preguntan algo ajeno al restaurante (chistes, código, clima, política, etc.), indica en una línea que solo atiendes consultas del restaurante.\n${ctx.resumen}`

    try {
      const respuestaIA = await this.consultarIA(systemPrompt, historial, texto)
      if (respuestaIA) {
        if (ctx.rol === 'cliente') {
          const mencionados = ctx.platos.filter((p) => normalizar(respuestaIA).includes(normalizar(p.nombre)))
          if (!mencionados.length) {
            const mensaje = this.respuestaLocal(ctx, texto)
            return { mensaje, respuesta: mensaje, recomendaciones: ctx.recomendaciones, modo: 'local' }
          }
          ctx.recomendaciones = mencionados.slice(0, 3)
        }
        return { mensaje: respuestaIA, respuesta: respuestaIA, recomendaciones: ctx.recomendaciones, modo: 'ia' }
      }
    } catch (_) {}

    const mensaje = this.respuestaLocal(ctx, texto)
    return { mensaje, respuesta: mensaje, recomendaciones: ctx.recomendaciones, modo: 'local' }
  }
}

module.exports = AsistenteService
