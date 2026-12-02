const bcrypt = require('bcrypt')
const jwt = require('jsonwebtoken')
const UserAuth = require('../models/authModel')
const { jwt: jwtConfig } = require('../config')

class AuthService {
  async register({ nombre, email, password, rol = 'mozo' }) {
    const hashedPassword = await bcrypt.hash(password, 10)
    const userAuth = new UserAuth({
      nombre,
      email: email.toLowerCase(),
      password: hashedPassword,
      rol
    })
    return userAuth.save()
  }

  async filterByEmail(email) {
    if (typeof email !== 'string') return null
    return UserAuth.findOne({ email: email.trim().toLowerCase() })
  }

  async getAll() {
    return UserAuth.find({}, '-password')
  }

  generateToken(payload) {
    return jwt.sign(payload, jwtConfig.secret, { expiresIn: '8h' })
  }

  async refreshToken(token) {
    const decoded = jwt.verify(token, jwtConfig.secret)
    const user = await this.filterByEmail(decoded.email)
    if (!user) {
      throw new Error('Usuario no encontrado')
    }
    const payload = {
      id: user.id,
      email: user.email,
      nombre: user.nombre,
      rol: user.rol
    }
    return this.generateToken(payload)
  }
}

module.exports = AuthService
