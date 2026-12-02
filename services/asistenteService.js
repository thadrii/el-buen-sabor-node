const Plato = require('../models/platoModel')
const Pedido = require('../models/pedidoModel')
const Mesa = require('../models/mesaModel')
const Resena = require('../models/resenaModel')
const { ai } = require('../config')

const SINONIMOS = {
  hambre: ['abundante', 'carne', 'platos'],
  rapido: ['rapido', 'ligero'],
  paciencia: ['rapido'],
  apuro: ['rapido'],
  ligero: ['ligero', 'frio', 'entradas'],
  fresco: ['ligero', 'frio', 'bebida', 'pescado'],
  tomar: ['bebida', 'bebidas'],
  sed: ['bebida', 'bebidas'],
  dulce: ['postre', 'postres'],
  postre: ['postre', 'postres'],
  barato: ['economico'],
  economico: ['economico'],
  carne: ['carne'],
  pescado: ['pescado', 'ceviche']
}

function sugerirPlatos(platos, consulta = '') {
  const texto = consulta.trim().toLowerCase()
  if (!texto) {
    return platos.filter((p) => p.categoria === 'Platos' || p.etiquetas.includes('favorito')).slice(0, 3)
  }

  const palabras = texto.split(/\s+/).filter((w) => w.length > 2)
  const buscadas = new Set(palabras)
  for (const [k, extras] of Object.entries(SINONIMOS)) {
    if (texto.includes(k)) extras.forEach((e) => buscadas.add(e))
  }

  return platos
    .map((p) => {
      const base = `${p.nombre} ${p.descripcion} ${p.categoria} ${(p.etiquetas || []).join(' ')}`.toLowerCase()
      let puntos = 0
      for (const term of buscadas) {
        if (base.includes(term)) puntos += p.nombre.toLowerCase().includes(term) ? 5 : 2
      }
      if (texto.includes('rapido') || texto.includes('apuro')) puntos += Math.max(0, 15 - p.tiempoPrepMin) * 0.3
      if (texto.includes('barato') || texto.includes('economico')) puntos += Math.max(0, 35 - p.precio) * 0.15
      return { plato: p, puntos }
    })
    .sort((a, b) => b.puntos - a.puntos || a.plato.tiempoPrepMin - b.plato.tiempoPrepMin)
    .slice(0, 3)
    .map((x) => x.plato)
}

function resumirPedidos(lista) {
  if (lista.length === 0) return 'ninguno'
  return lista
    .map((p) => `${p.mesaCodigo} (${p.codigo}, ${p.estado}${p.pagado ? ', pagado' : ''}): ${(p.items || []).map((i) => `${i.cantidad}x ${i.nombre}`).join(', ')}${p.notasGenerales ? ` [Nota: ${p.notasGenerales}]` : ''}`)
    .join(' | ')
}

class AsistenteService {
  async obtenerContexto(rol) {
    if (rol === 'mozo') {
      const [pedidos, mesas] = await Promise.all([
        Pedido.find({ estado: { $in: ['CREADO', 'EN_COCINA', 'LISTO', 'ENTREGADO'] } }).sort({ createdAt: 1 }),
        Mesa.find({ $or: [{ llamandoMozo: true }, { estado: 'PIDIENDO_CUENTA' }] }).sort({ numero: 1 })
      ])
      const activos = pedidos.filter((p) => !(p.estado === 'ENTREGADO' && p.pagado))
      const listos = activos.filter((p) => p.estado === 'LISTO')
      const porPreparar = activos.filter((p) => p.estado === 'CREADO' || p.estado === 'EN_COCINA')
      const resumen = `Pedidos listos para entregar: ${resumirPedidos(listos)}. Pedidos en cocina/por preparar: ${resumirPedidos(porPreparar)}. Alertas de mesa: ${mesas.map((m) => `${m.codigo} (${m.motivoLlamado || m.estado})`).join(', ') || 'ninguna'}.`
      return { rol, listos, porPreparar, alertas: mesas, resumen, recomendaciones: [] }
    }

    if (rol === 'cocinero') {
      const pedidos = await Pedido.find({ estado: { $in: ['CREADO', 'EN_COCINA'] } }).sort({ createdAt: 1 })
      const nuevos = pedidos.filter((p) => p.estado === 'CREADO')
      const preparando = pedidos.filter((p) => p.estado === 'EN_COCINA')
      const resumen = `Pedidos nuevos sin empezar: ${resumirPedidos(nuevos)}. En preparación ahora: ${resumirPedidos(preparando)}.`
      return { rol, nuevos, preparando, resumen, recomendaciones: [] }
    }

    if (rol === 'admin') {
      const [pedidos, mesas, resenas] = await Promise.all([Pedido.find({}), Mesa.find({}), Resena.find({})])
      const pagados = pedidos.filter((p) => p.pagado || p.estado === 'PAGADO')
      const ingresos = pagados.reduce((acc, p) => acc + (p.total || 0), 0).toFixed(2)
      const ocupadas = mesas.filter((m) => m.estado !== 'LIBRE').length
      const enCocina = pedidos.filter((p) => p.estado === 'CREADO' || p.estado === 'EN_COCINA').length
      const prom = resenas.length ? (resenas.reduce((a, r) => a + r.estrellas, 0) / resenas.length).toFixed(1) : '5.0'
      const resumen = `Total pedidos: ${pedidos.length}, pagados: ${pagados.length}, ingresos: S/ ${ingresos}, en cocina: ${enCocina}, mesas ocupadas: ${ocupadas}/${mesas.length}, calificación promedio: ${prom}/5 (${resenas.length} reseñas).`
      return { rol, resumen, stats: { totalPedidos: pedidos.length, pagados: pagados.length, ingresos, enCocina, ocupadas, totalMesas: mesas.length, prom }, recomendaciones: [] }
    }

    const platos = await Plato.find({ activo: true })
    const carta = platos.map((p) => `${p.nombre} (${p.categoria}, S/ ${p.precio}, ~${p.tiempoPrepMin} min): ${p.descripcion}`).join(' | ')
    return { rol: 'cliente', platos, resumen: `Carta disponible hoy: ${carta}`, recomendaciones: [] }
  }

  async consultarIA(systemPrompt, historial = [], consulta = '') {
    const previos = Array.isArray(historial)
      ? historial.slice(-6).filter((m) => m && m.texto).map((m) => ({
          role: m.quien === 'ia' ? 'assistant' : 'user',
          content: String(m.texto)
        }))
      : []

    const messages = [
      { role: 'system', content: systemPrompt },
      ...previos,
      { role: 'user', content: consulta || 'Dame un resumen rápido.' }
    ]

    const headers = { 'Content-Type': 'application/json' }
    if (ai.apiKey) headers.Authorization = `Bearer ${ai.apiKey}`

    const res = await fetch(ai.url, {
      method: 'POST',
      headers,
      body: JSON.stringify({ model: ai.model, messages }),
      signal: AbortSignal.timeout(12000)
    })

    if (!res.ok) throw new Error(`AI error ${res.status}`)
    const data = await res.json()
    const texto = data.choices?.[0]?.message?.content || ''
    return texto.replace(/<think>[\s\S]*?<\/think>/g, '').trim()
  }

  respuestaLocal(ctx, consulta = '') {
    const q = consulta.toLowerCase()
    if (ctx.rol === 'mozo') {
      if (q.includes('entregar') || q.includes('listo')) {
        return ctx.listos.length
          ? `Tienes ${ctx.listos.length} pedido(s) listo(s) para entregar: ${resumirPedidos(ctx.listos)}`
          : 'No hay pedidos listos para entregar en este momento.'
      }
      if (q.includes('preparar') || q.includes('cocina') || q.includes('falta')) {
        return ctx.porPreparar.length
          ? `En cocina hay ${ctx.porPreparar.length} pedido(s) por preparar o preparándose: ${resumirPedidos(ctx.porPreparar)}`
          : 'No hay pedidos pendientes en cocina.'
      }
      if (q.includes('alerta') || q.includes('mesa') || q.includes('cuenta') || q.includes('llam')) {
        return ctx.alertas.length
          ? `Alertas activas: ${ctx.alertas.map((m) => `${m.codigo} (${m.motivoLlamado || m.estado})`).join(', ')}`
          : 'No hay alertas de mesas activas.'
      }
      return `Resumen de salón: ${ctx.listos.length} listo(s) para entregar, ${ctx.porPreparar.length} en cocina y ${ctx.alertas.length} alerta(s) de mesa.`
    }

    if (ctx.rol === 'cocinero') {
      const total = ctx.nuevos.length + ctx.preparando.length
      if (!total) return 'Cocina al día: no hay pedidos pendientes.'
      return `En cocina tienes ${ctx.nuevos.length} pedido(s) nuevo(s) y ${ctx.preparando.length} en preparación. ${ctx.resumen}`
    }

    if (ctx.rol === 'admin') {
      return ctx.resumen
    }

    return ctx.recomendaciones.length
      ? `Te recomiendo estas opciones de la carta: ${ctx.recomendaciones.map((p) => `${p.nombre} (S/ ${p.precio})`).join(', ')}.`
      : 'Consulta cualquier plato o bebida de nuestra carta.'
  }

  async responder({ consulta = '', historial = [], rol = 'cliente', nombre = '' }) {
    const texto = typeof consulta === 'string' ? consulta.trim() : ''
    const ctx = await this.obtenerContexto(rol)
    if (ctx.rol === 'cliente') {
      ctx.recomendaciones = sugerirPlatos(ctx.platos, texto)
    }

    const saludoRol = {
      cliente: 'Eres el asistente de El Buen Sabor atendiendo a un cliente en mesa. Recomienda solo platos reales de la carta.',
      mozo: `Eres el asistente operativo para el mozo ${nombre || ''}. Responde directo sobre pedidos listos para entregar, pedidos en cocina y alertas.`,
      cocinero: `Eres el asistente de cocina para ${nombre || ''}. Responde directo sobre comandas pendientes, tiempos y notas.`,
      admin: `Eres el asistente del administrador ${nombre || ''}. Resume ventas, pedidos, mesas y reseñas con datos reales.`
    }[ctx.rol]

    const systemPrompt = `${saludoRol} Responde en español, breve y claro.\nDatos actuales: ${ctx.resumen}`

    try {
      const respuestaIA = await this.consultarIA(systemPrompt, historial, texto)
      if (respuestaIA) {
        return {
          mensaje: respuestaIA,
          respuesta: respuestaIA,
          recomendaciones: ctx.recomendaciones,
          modo: 'ia'
        }
      }
    } catch (_) {
      // Si Ollama / API externa no responde, usamos el resumen local con datos reales
    }

    const mensaje = this.respuestaLocal(ctx, texto)
    return {
      mensaje,
      respuesta: mensaje,
      recomendaciones: ctx.recomendaciones,
      modo: 'local'
    }
  }
}

module.exports = AsistenteService
