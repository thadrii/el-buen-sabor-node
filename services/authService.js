const bcrypt = require('bcrypt')
const jwt = require('jsonwebtoken')
const UserAuth = require('../models/authModel')
const { jwt: jwtConfig } = require('../config')

class AuthService {
  async register({ nombre, email, password, rol = 'mozo' }) {
    const hashedPassword = await bcrypt.hash(password, 10)
    return new UserAuth({
      nombre,
      email: email.toLowerCase(),
      password: hashedPassword,
      rol
    }).save()
  }

  async filterByEmail(email) {
    if (typeof email !== 'string') return null
    return UserAuth.findOne({ email: email.trim().toLowerCase() })
  }

  generateToken(payload) {
    return jwt.sign(payload, jwtConfig.secret, { expiresIn: '8h' })
  }
}

module.exports = AuthService
