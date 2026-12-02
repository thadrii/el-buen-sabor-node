const Mesa = require('../models/mesaModel')
const Pedido = require('../models/pedidoModel')

class MesaService {
  async getAll() {
    return Mesa.find({}).sort({ numero: 1 })
  }

  async getByCodigo(codigo) {
    if (typeof codigo !== 'string') return null
    return Mesa.findOne({ codigo: codigo.trim().toUpperCase() })
  }

  async getDetalleConPedido(codigo) {
    const mesa = await this.getByCodigo(codigo)
    if (!mesa) return null
    const pedidoActivo = mesa.pedidoActivoId ? await Pedido.findById(mesa.pedidoActivoId) : null
    return { mesa, pedidoActivo }
  }

  async llamarMozo(codigo, motivo = 'Asistencia en mesa') {
    const mesa = await this.getByCodigo(codigo)
    if (!mesa) {
      throw new Error('Mesa no encontrada')
    }
    return Mesa.findByIdAndUpdate(
      mesa.id,
      { llamandoMozo: true, motivoLlamado: motivo, ultimoLlamadoAt: Date.now() },
      { returnDocument: 'after' }
    )
  }

  async pedirCuenta(codigo) {
    const mesa = await this.getByCodigo(codigo)
    if (!mesa) {
      throw new Error('Mesa no encontrada')
    }
    return Mesa.findByIdAndUpdate(
      mesa.id,
      {
        estado: 'PIDIENDO_CUENTA',
        llamandoMozo: true,
        motivoLlamado: 'Solicita la cuenta en mesa',
        ultimoLlamadoAt: Date.now()
      },
      { returnDocument: 'after' }
    )
  }

  async atenderLlamado(codigo) {
    const mesa = await this.getByCodigo(codigo)
    if (!mesa) {
      throw new Error('Mesa no encontrada')
    }
    const nuevoEstado = mesa.pedidoActivoId ? 'OCUPADA' : 'LIBRE'
    return Mesa.findByIdAndUpdate(
      mesa.id,
      { estado: nuevoEstado, llamandoMozo: false, motivoLlamado: null },
      { returnDocument: 'after' }
    )
  }

  async liberarMesa(codigo) {
    const mesa = await this.getByCodigo(codigo)
    if (!mesa) return null
    return Mesa.findByIdAndUpdate(
      mesa.id,
      { estado: 'LIBRE', pedidoActivoId: null, llamandoMozo: false, motivoLlamado: null },
      { returnDocument: 'after' }
    )
  }
}

module.exports = MesaService
