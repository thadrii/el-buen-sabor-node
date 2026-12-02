const Mesa = require('../models/mesaModel')
const Pedido = require('../models/pedidoModel')

const ESTADOS_ADMIN = ['LIBRE', 'OCUPADA', 'NO_DISPONIBLE']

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

  async createMesa({ piso = 1, capacidad = 4 } = {}) {
    const ultima = await Mesa.findOne({}).sort({ numero: -1 })
    const numero = (ultima?.numero || 0) + 1
    const codigo = `MESA-${String(numero).padStart(2, '0')}`
    const cap = Math.min(20, Math.max(1, Math.round(Number(capacidad) || 4)))
    const p = Number(piso) === 2 ? 2 : 1

    return new Mesa({
      codigo,
      numero,
      piso: p,
      capacidad: cap,
      estado: 'LIBRE',
      pedidoActivoId: null,
      llamandoMozo: false
    }).save()
  }

  async actualizarMesa(codigo, data = {}) {
    const mesa = await this.getByCodigo(codigo)
    if (!mesa) {
      throw new Error('Mesa no encontrada')
    }

    const patch = {}
    if (data.capacidad !== undefined) {
      const cap = Math.round(Number(data.capacidad))
      if (!Number.isFinite(cap) || cap < 1 || cap > 20) {
        throw new Error('La capacidad debe estar entre 1 y 20 personas')
      }
      patch.capacidad = cap
    }
    if (data.piso !== undefined) {
      patch.piso = Number(data.piso) === 2 ? 2 : 1
    }
    if (data.estado !== undefined) {
      if (!ESTADOS_ADMIN.includes(data.estado)) {
        throw new Error('Estado de mesa no válido')
      }
      patch.estado = data.estado
      if (data.estado === 'LIBRE' || data.estado === 'NO_DISPONIBLE') {
        patch.llamandoMozo = false
        patch.motivoLlamado = null
      }
      if (data.estado === 'LIBRE') {
        patch.pedidoActivoId = null
      }
    }

    return Mesa.findByIdAndUpdate(mesa.id, patch, { returnDocument: 'after' })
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
