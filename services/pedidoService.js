const mongoose = require('mongoose')
const Pedido = require('../models/pedidoModel')
const Plato = require('../models/platoModel')
const Mesa = require('../models/mesaModel')
const MesaService = require('./mesaService')

const mesaService = new MesaService()

const TRANSICIONES = {
  CREADO: ['EN_COCINA', 'CANCELADO'],
  EN_COCINA: ['LISTO', 'CANCELADO'],
  LISTO: ['ENTREGADO'],
  ENTREGADO: [],
  PAGADO: [],
  CANCELADO: []
}

const METODOS_PAGO = ['Tarjeta', 'Yape / Plin', 'Efectivo']

class PedidoService {
  async getAll() {
    return Pedido.find({}).sort({ createdAt: -1 })
  }

  async getActivosCocina() {
    return Pedido.find({ estado: { $in: ['CREADO', 'EN_COCINA'] } }).sort({ createdAt: 1 })
  }

  async getActivosMozo() {
    const activos = ['LISTO', 'EN_COCINA', 'CREADO', 'ENTREGADO']
    const prioridad = { LISTO: 0, EN_COCINA: 1, CREADO: 2, ENTREGADO: 3 }
    const pedidos = await Pedido.find({ estado: { $in: activos } }).sort({ createdAt: 1 })
    return pedidos
      .filter((p) => !(p.estado === 'ENTREGADO' && p.pagado))
      .sort((a, b) => prioridad[a.estado] - prioridad[b.estado] || a.createdAt - b.createdAt)
  }

  async createPedido({ mesaCodigo, items, notasGenerales = '', creadoPor = 'Cliente' }) {
    const codigoMesa = typeof mesaCodigo === 'string' ? mesaCodigo.trim().toUpperCase() : ''
    const mesa = await Mesa.findOne({ codigo: codigoMesa })
    if (!mesa) {
      throw new Error('Mesa no encontrada')
    }
    if (mesa.estado === 'NO_DISPONIBLE') {
      throw new Error('Esta mesa no está disponible en este momento')
    }
    if (!Array.isArray(items) || items.length === 0) {
      throw new Error('Debe agregar al menos un plato al pedido')
    }

    const detalleItems = []
    let total = 0
    let tiempoEstimado = 0

    const requeridosPorPlato = new Map()
    for (const item of items) {
      const cantidad = Number(item.cantidad)
      if (!item.platoId || !mongoose.isValidObjectId(item.platoId) || !Number.isInteger(cantidad) || cantidad <= 0) {
        throw new Error('Plato no válido; recarga la página e intenta de nuevo')
      }
      const plato = await Plato.findById(item.platoId)
      if (!plato || !plato.activo) {
        throw new Error('Uno de los platos seleccionados no está disponible')
      }
      const acumulado = (requeridosPorPlato.get(plato.id) || 0) + cantidad
      const stockActual = plato.stock ?? 20
      if (stockActual < acumulado) {
        throw new Error(stockActual <= 0 ? `${plato.nombre} está agotado` : `Solo quedan ${stockActual} de ${plato.nombre}`)
      }
      requeridosPorPlato.set(plato.id, acumulado)
      const subtotal = Number((plato.precio * cantidad).toFixed(2))
      total += subtotal
      tiempoEstimado = Math.max(tiempoEstimado, plato.tiempoPrepMin || 10)
      detalleItems.push({
        platoId: plato.id,
        nombre: plato.nombre,
        cantidad,
        precio: plato.precio,
        subtotal,
        notas: typeof item.notas === 'string' ? item.notas.trim().slice(0, 120) : ''
      })
    }

    const descontados = []
    for (const det of detalleItems) {
      let actualizado = await Plato.findOneAndUpdate(
        { _id: det.platoId, stock: { $gte: det.cantidad } },
        { $inc: { stock: -det.cantidad } },
        { returnDocument: 'after' }
      )
      if (!actualizado && det.cantidad <= 20) {
        actualizado = await Plato.findOneAndUpdate(
          { _id: det.platoId, $or: [{ stock: { $exists: false } }, { stock: null }] },
          { $set: { stock: 20 - det.cantidad } },
          { returnDocument: 'after' }
        )
      }
      if (!actualizado) {
        for (const prev of descontados) {
          await Plato.findByIdAndUpdate(prev.platoId, { $inc: { stock: prev.cantidad } })
        }
        throw new Error(`No hay suficiente stock de ${det.nombre}`)
      }
      descontados.push(det)
    }

    total = Number(total.toFixed(2))

    if (mesa.pedidoActivoId) {
      const pedidoActual = await Pedido.findById(mesa.pedidoActivoId)
      if (pedidoActual && !pedidoActual.pagado && !['PAGADO', 'CANCELADO'].includes(pedidoActual.estado)) {
        const nuevosItems = pedidoActual.items.map((x) => ({
          platoId: x.platoId,
          nombre: x.nombre,
          cantidad: x.cantidad,
          precio: x.precio,
          subtotal: x.subtotal,
          notas: x.notas || ''
        }))
        for (const nuevo of detalleItems) {
          const existente = nuevosItems.find(
            (x) => x.platoId === nuevo.platoId && (x.notas || '') === (nuevo.notas || '')
          )
          if (existente) {
            existente.cantidad += nuevo.cantidad
            existente.subtotal = Number((existente.cantidad * existente.precio).toFixed(2))
          } else {
            nuevosItems.push(nuevo)
          }
        }
        const nuevoTotal = Number(nuevosItems.reduce((acc, it) => acc + it.subtotal, 0).toFixed(2))
        const estadoReenvio = pedidoActual.estado === 'ENTREGADO' || pedidoActual.estado === 'LISTO'
          ? 'CREADO'
          : pedidoActual.estado

        const pedidoActualizado = await Pedido.findByIdAndUpdate(
          pedidoActual.id,
          {
            items: nuevosItems,
            total: nuevoTotal,
            estado: estadoReenvio,
            notasGenerales: notasGenerales ? String(notasGenerales).trim() : pedidoActual.notasGenerales
          },
          { returnDocument: 'after' }
        )

        return { pedido: pedidoActualizado, mesa, esAdicional: true }
      }
    }

    const totalPedidos = await Pedido.countDocuments()
    const codigoPedido = `PED-${String(totalPedidos + 1).padStart(4, '0')}`

    const pedido = await new Pedido({
      codigo: codigoPedido,
      mesaCodigo: mesa.codigo,
      items: detalleItems,
      notasGenerales: typeof notasGenerales === 'string' ? notasGenerales.trim().slice(0, 200) : '',
      estado: 'CREADO',
      pagado: false,
      total,
      tiempoEstimadoMin: tiempoEstimado,
      creadoPor
    }).save()

    const mesaActualizada = await Mesa.findByIdAndUpdate(
      mesa.id,
      {
        estado: 'OCUPADA',
        pedidoActivoId: pedido.id,
        llamandoMozo: false,
        motivoLlamado: null
      },
      { returnDocument: 'after' }
    )

    return { pedido, mesa: mesaActualizada, esAdicional: false }
  }

  async actualizarEstado(id, nuevoEstado) {
    if (!mongoose.isValidObjectId(id)) {
      throw new Error('Pedido no encontrado')
    }
    const pedido = await Pedido.findById(id)
    if (!pedido) {
      throw new Error('Pedido no encontrado')
    }
    if (nuevoEstado === 'CANCELADO' && (pedido.pagado || pedido.estado === 'PAGADO')) {
      throw new Error('No se puede cancelar un pedido ya pagado')
    }
    const permitidos = TRANSICIONES[pedido.estado] || []
    if (!permitidos.includes(nuevoEstado)) {
      throw new Error(`No se puede pasar de ${pedido.estado} a ${nuevoEstado}`)
    }

    const now = new Date()
    const patch = { estado: nuevoEstado }
    if (nuevoEstado === 'EN_COCINA') patch.startedAt = now
    if (nuevoEstado === 'LISTO') patch.readyAt = now
    if (nuevoEstado === 'ENTREGADO') patch.deliveredAt = now

    const updated = await Pedido.findByIdAndUpdate(id, patch, { returnDocument: 'after' })

    let mesaActualizada = null
    if (nuevoEstado === 'CANCELADO') {
      for (const item of pedido.items || []) {
        if (mongoose.isValidObjectId(item.platoId)) {
          await Plato.findByIdAndUpdate(item.platoId, { $inc: { stock: item.cantidad } })
        }
      }
    }
    if (nuevoEstado === 'CANCELADO' || (nuevoEstado === 'ENTREGADO' && pedido.pagado)) {
      mesaActualizada = await mesaService.liberarMesa(pedido.mesaCodigo)
    }

    return { pedido: updated, mesa: mesaActualizada }
  }

  async cancelarPedidoCliente(id, mesaCodigo) {
    if (!mongoose.isValidObjectId(id)) {
      throw new Error('Pedido no encontrado')
    }
    const pedido = await Pedido.findById(id)
    if (!pedido) {
      throw new Error('Pedido no encontrado')
    }
    if (mesaCodigo && pedido.mesaCodigo !== String(mesaCodigo).trim().toUpperCase()) {
      throw new Error('El pedido no pertenece a esta mesa')
    }
    if (pedido.pagado || pedido.estado === 'PAGADO') {
      throw new Error('No se puede cancelar un pedido ya pagado')
    }
    if (pedido.estado !== 'CREADO') {
      throw new Error('Solo se puede cancelar antes de que inicie su preparación en cocina')
    }
    return this.actualizarEstado(id, 'CANCELADO')
  }

  async pagarPedido(id, metodoPago) {
    if (!mongoose.isValidObjectId(id)) {
      throw new Error('Pedido no encontrado')
    }
    const pedido = await Pedido.findById(id)
    if (!pedido) {
      throw new Error('Pedido no encontrado')
    }
    if (pedido.pagado || pedido.estado === 'PAGADO') {
      throw new Error('Este pedido ya fue pagado')
    }
    if (pedido.estado === 'CANCELADO') {
      throw new Error('No se puede pagar un pedido cancelado')
    }
    if (!METODOS_PAGO.includes(metodoPago)) {
      throw new Error('Método de pago no válido')
    }

    const comprobante = `BOL-${Math.random().toString(36).slice(2, 8).toUpperCase()}`
    const pedidoPagado = await Pedido.findByIdAndUpdate(
      id,
      {
        pagado: true,
        metodoPago,
        comprobante,
        paidAt: new Date()
      },
      { returnDocument: 'after' }
    )

    const mesaActualizada = pedido.estado === 'ENTREGADO'
      ? await mesaService.liberarMesa(pedido.mesaCodigo)
      : await mesaService.getByCodigo(pedido.mesaCodigo)
    return { pedido: pedidoPagado, mesa: mesaActualizada }
  }
}

module.exports = PedidoService
