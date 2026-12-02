const mongoose = require('mongoose')
const Plato = require('../models/platoModel')

const CATEGORIAS_VALIDAS = ['Entradas', 'Platos', 'Bebidas', 'Postres']

class PlatoService {
  async getAll() {
    return Plato.find({})
  }

  async getActivos() {
    return Plato.find({ activo: true })
  }

  async create(data) {
    const nombre = typeof data.nombre === 'string' ? data.nombre.trim() : ''
    const descripcion = typeof data.descripcion === 'string' ? data.descripcion.trim() : ''
    const categoria = CATEGORIAS_VALIDAS.includes(data.categoria) ? data.categoria : 'Platos'
    const precio = Number(data.precio)
    const tiempoPrepMin = Math.max(1, Number(data.tiempoPrepMin) || 10)
    const etiquetas = Array.isArray(data.etiquetas)
      ? data.etiquetas.map((t) => String(t).trim().toLowerCase()).filter(Boolean)
      : []
    const imagen = typeof data.imagen === 'string' ? data.imagen.trim() : ''
    const stock = data.stock !== undefined && data.stock !== '' ? Math.round(Number(data.stock)) : 20

    if (!nombre || !Number.isFinite(precio) || precio <= 0) {
      throw new Error('Nombre y precio válido (> 0) son obligatorios')
    }
    if (!Number.isFinite(stock) || stock < 0) {
      throw new Error('El stock debe ser 0 o mayor')
    }

    const plato = new Plato({
      nombre,
      descripcion,
      categoria,
      precio: Number(precio.toFixed(2)),
      tiempoPrepMin,
      etiquetas,
      imagen,
      stock,
      activo: data.activo !== undefined ? Boolean(data.activo) : true
    })
    return plato.save()
  }

  async update(id, data) {
    if (!mongoose.isValidObjectId(id)) {
      throw new Error('Plato no encontrado')
    }
    const current = await Plato.findById(id)
    if (!current) {
      throw new Error('Plato no encontrado')
    }

    const patch = {}
    if (typeof data.nombre === 'string' && data.nombre.trim()) patch.nombre = data.nombre.trim()
    if (typeof data.descripcion === 'string') patch.descripcion = data.descripcion.trim()
    if (CATEGORIAS_VALIDAS.includes(data.categoria)) patch.categoria = data.categoria
    if (data.precio !== undefined) {
      const precio = Number(data.precio)
      if (!Number.isFinite(precio) || precio <= 0) {
        throw new Error('El precio debe ser mayor a 0')
      }
      patch.precio = Number(precio.toFixed(2))
    }
    if (data.tiempoPrepMin !== undefined) {
      patch.tiempoPrepMin = Math.max(1, Number(data.tiempoPrepMin) || 10)
    }
    if (Array.isArray(data.etiquetas)) {
      patch.etiquetas = data.etiquetas.map((t) => String(t).trim().toLowerCase()).filter(Boolean)
    }
    if (typeof data.imagen === 'string') patch.imagen = data.imagen.trim()
    if (data.stock !== undefined && data.stock !== '') {
      const stock = Math.round(Number(data.stock))
      if (!Number.isFinite(stock) || stock < 0) {
        throw new Error('El stock debe ser 0 o mayor')
      }
      patch.stock = stock
    }
    if (data.activo !== undefined) patch.activo = Boolean(data.activo)

    return Plato.findByIdAndUpdate(id, patch, { returnDocument: 'after' })
  }

  async remove(id) {
    if (!mongoose.isValidObjectId(id)) {
      throw new Error('Plato no encontrado')
    }
    const deleted = await Plato.findByIdAndDelete(id)
    if (!deleted) {
      throw new Error('Plato no encontrado')
    }
    return deleted
  }
}

module.exports = PlatoService
