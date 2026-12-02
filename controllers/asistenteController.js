const jwt = require('jsonwebtoken')
const { jwt: jwtConfig } = require('../config')
const AsistenteService = require('../services/asistenteService')

const asistenteService = new AsistenteService()
const ROLES_PERSONAL = ['mozo', 'cocinero', 'admin']

function obtenerUsuarioOpcional(req) {
  const auth = req.headers.authorization || ''
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : ''
  if (!token) return null
  try {
    return jwt.verify(token, jwtConfig.secret)
  } catch {
    return null
  }
}

exports.preguntar = async (req, res) => {
  try {
    const usuario = obtenerUsuarioOpcional(req)
    const rolPedido = req.body?.rol
    const consulta = typeof req.body?.consulta === 'string' ? req.body.consulta : ''
    const historial = Array.isArray(req.body?.historial) ? req.body.historial : []

    let rol = 'cliente'
    if (rolPedido !== 'cliente' && usuario && ROLES_PERSONAL.includes(usuario.rol)) {
      rol = usuario.rol === 'admin' && ROLES_PERSONAL.includes(rolPedido) ? rolPedido : usuario.rol
    }

    const resultado = await asistenteService.responder({
      consulta,
      historial,
      rol,
      nombre: rol === 'cliente' ? '' : (usuario?.nombre || '')
    })
    res.status(200).json(resultado)
  } catch (error) {
    res.status(500).json({ error: error.message })
  }
}
