const mongoose = require('mongoose')

const itemPedidoSchema = new mongoose.Schema({
  platoId: String,
  nombre: String,
  cantidad: Number,
  precio: Number,
  subtotal: Number,
  notas: { type: String, default: '' }
}, { _id: false })

const pedidoSchema = new mongoose.Schema({
  codigo: String,
  mesaCodigo: String,
  items: [itemPedidoSchema],
  notasGenerales: { type: String, default: '' },
  estado: { type: String, default: 'CREADO' },
  pagado: { type: Boolean, default: false },
  total: Number,
  tiempoEstimadoMin: Number,
  metodoPago: { type: String, default: null },
  comprobante: { type: String, default: null },
  creadoPor: { type: String, default: 'Cliente' },
  startedAt: { type: Date, default: null },
  readyAt: { type: Date, default: null },
  deliveredAt: { type: Date, default: null },
  paidAt: { type: Date, default: null }
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
})

const Pedido = mongoose.model('Pedido', pedidoSchema, 'pedidos')
module.exports = Pedido
