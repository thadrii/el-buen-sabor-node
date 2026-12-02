const PedidoService = require('../services/pedidoService')
const PlatoService = require('../services/platoService')

const pedidoService = new PedidoService()
const platoService = new PlatoService()

exports.getAllPedidos = async (req, res) => {
  try {
    res.status(200).json(await pedidoService.getAll())
  } catch (error) {
    res.status(500).json({ error: error.message })
  }
}

exports.getPedidosCocina = async (req, res) => {
  try {
    res.status(200).json(await pedidoService.getActivosCocina())
  } catch (error) {
    res.status(500).json({ error: error.message })
  }
}

exports.getPedidosMozo = async (req, res) => {
  try {
    res.status(200).json(await pedidoService.getActivosMozo())
  } catch (error) {
    res.status(500).json({ error: error.message })
  }
}

exports.createPedido = async (req, res) => {
  try {
    const { pedido, mesa, esAdicional } = await pedidoService.createPedido({
      mesaCodigo: req.body.mesaCodigo,
      items: req.body.items,
      notasGenerales: req.body.notasGenerales,
      creadoPor: `Mesa ${req.body.mesaCodigo}`
    })

    const io = req.app.get('io')
    if (io) {
      io.emit('pedidoNuevo', pedido)
      io.emit('pedidosActualizados')
      io.emit('mesasActualizadas')
      io.emit('cartaActualizada', await platoService.getActivos())
    }

    res.status(201).json({
      message: esAdicional ? 'Platos agregados y enviados a cocina' : 'Pedido enviado a cocina',
      pedido,
      mesa
    })
  } catch (error) {
    res.status(400).json({ message: error.message })
  }
}

const ESTADOS_POR_ROL = {
  cocinero: ['EN_COCINA', 'LISTO', 'CANCELADO'],
  mozo: ['ENTREGADO'],
  admin: ['EN_COCINA', 'LISTO', 'ENTREGADO', 'CANCELADO']
}

exports.actualizarEstado = async (req, res) => {
  try {
    const permitidos = ESTADOS_POR_ROL[req.user?.rol] || []
    if (!permitidos.includes(req.body.estado)) {
      return res.status(403).json({ message: 'No tienes permiso para cambiar a este estado' })
    }
    const { pedido } = await pedidoService.actualizarEstado(req.params.id, req.body.estado)

    const io = req.app.get('io')
    if (io) {
      io.emit('pedidosActualizados')
      io.emit('mesasActualizadas')
      if (req.body.estado === 'CANCELADO') {
        io.emit('cartaActualizada', await platoService.getActivos())
      }
    }

    res.status(200).json({ message: `Pedido actualizado a ${pedido.estado}`, pedido })
  } catch (error) {
    res.status(400).json({ message: error.message })
  }
}

exports.cancelarPedidoCliente = async (req, res) => {
  try {
    const { pedido, mesa } = await pedidoService.cancelarPedidoCliente(req.params.id, req.body?.mesaCodigo)
    const io = req.app.get('io')
    if (io) {
      io.emit('pedidosActualizados')
      io.emit('mesasActualizadas')
      io.emit('cartaActualizada', await platoService.getActivos())
    }
    res.status(200).json({ message: 'Pedido cancelado', pedido, mesa })
  } catch (error) {
    res.status(400).json({ message: error.message })
  }
}

exports.pagarPedido = async (req, res) => {
  try {
    const metodoPago = req.body?.metodoPago || 'Tarjeta'
    const { pedido, mesa } = await pedidoService.pagarPedido(req.params.id, metodoPago)

    const io = req.app.get('io')
    if (io) {
      io.emit('pedidosActualizados')
      io.emit('mesasActualizadas')
      if (req.body.estado === 'CANCELADO') {
        io.emit('cartaActualizada', await platoService.getActivos())
      }
    }

    res.status(200).json({
      message: 'Pago aprobado correctamente',
      pedido,
      mesa
    })
  } catch (error) {
    res.status(400).json({ message: error.message })
  }
}
