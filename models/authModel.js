const mongoose = require('mongoose')

const usuarioSchema = new mongoose.Schema({
  nombre: String,
  email: { type: String, unique: true },
  password: String,
  rol: { type: String, default: 'mozo' }
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
})

const Usuario = mongoose.model('Usuario', usuarioSchema, 'usuarios')
module.exports = Usuario
