const mongoose = require('mongoose')

const platoSchema = new mongoose.Schema({
  nombre: String,
  descripcion: { type: String, default: '' },
  categoria: { type: String, default: 'Platos' },
  precio: Number,
  tiempoPrepMin: { type: Number, default: 10 },
  etiquetas: [String],
  imagen: { type: String, default: '' },
  stock: { type: Number, default: 20, min: 0 },
  activo: { type: Boolean, default: true }
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
})

const Plato = mongoose.model('Plato', platoSchema, 'platos')
module.exports = Plato
