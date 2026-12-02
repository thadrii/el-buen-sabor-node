const mongoose = require('mongoose')

const mesaSchema = new mongoose.Schema({
  codigo: { type: String, unique: true },
  numero: Number,
  piso: Number,
  capacidad: Number,
  estado: { type: String, default: 'LIBRE' },
  reservadaPersonas: { type: Number, default: null },
  pedidoActivoId: { type: String, default: null },
  llamandoMozo: { type: Boolean, default: false },
  motivoLlamado: { type: String, default: null },
  ultimoLlamadoAt: { type: Number, default: null }
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
})

const Mesa = mongoose.model('Mesa', mesaSchema, 'mesas')
module.exports = Mesa
