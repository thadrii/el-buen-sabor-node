const mongoose = require('mongoose')

const resenaSchema = new mongoose.Schema({
  pedidoId: { type: String, default: null },
  mesaCodigo: String,
  estrellas: Number,
  comentario: { type: String, default: '' }
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
})

const Resena = mongoose.model('Resena', resenaSchema, 'resenas')
module.exports = Resena
