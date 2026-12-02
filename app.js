const express = require('express')
const path = require('path')
const http = require('http')
const mongoose = require('mongoose')
const socketIo = require('socket.io')
const { port } = require('./config')

const dbReady = require('./database/connection')
const Pedido = require('./models/pedidoModel')

const authRouter = require('./routers/authRouter')
const mesaRouter = require('./routers/mesaRouter')
const platoRouter = require('./routers/platoRouter')
const pedidoRouter = require('./routers/pedidoRouter')
const resenaRouter = require('./routers/resenaRouter')
const asistenteRouter = require('./routers/asistenteRouter')
const dashboardRouter = require('./routers/dashboardRouter')
const MesaService = require('./services/mesaService')

const mesaService = new MesaService()

const app = express()
const server = http.createServer(app)
const io = socketIo(server)
require('./socket')(io)

app.set('io', io)
app.set('views', path.join(__dirname, 'views'))
app.set('view engine', 'ejs')
app.use(express.static(path.join(__dirname, 'public')))

app.use(express.json())
app.use(express.urlencoded({ extended: true }))

// Vistas web EJS
app.get('/', (req, res) => {
  res.render('index')
})

app.get('/login', (req, res) => {
  res.render('login')
})

app.get('/mesa/:codigo', async (req, res) => {
  const codigo = req.params.codigo.trim().toUpperCase()
  const mesa = await mesaService.getByCodigo(codigo)
  if (!mesa) {
    return res.status(404).render('index', { errorMesa: `La mesa ${codigo} no existe` })
  }
  if (mesa.estado === 'NO_DISPONIBLE') {
    return res.status(403).render('index', { errorMesa: `La mesa ${codigo} no está disponible en este momento` })
  }
  res.render('mesa', { mesaCodigo: mesa.codigo, mesa })
})

app.get('/cocina', (req, res) => {
  res.render('cocina')
})

app.get('/mozo', (req, res) => {
  res.render('mozo')
})

app.get('/dashboard', (req, res) => {
  res.render('dashboard')
})

app.get('/boleta/:id', async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(404).send('Comprobante no encontrado')
  }
  const pedido = await Pedido.findById(req.params.id)
  if (!pedido || (!pedido.pagado && pedido.estado !== 'PAGADO')) {
    return res.status(404).send('Este pedido aún no tiene comprobante de pago')
  }
  res.render('boleta', { pedido })
})

// Endpoints API REST
app.use('/auth', authRouter)
app.use('/api/mesas', mesaRouter)
app.use('/api/platos', platoRouter)
app.use('/api/pedidos', pedidoRouter)
app.use('/api/resenas', resenaRouter)
app.use('/api/asistente', asistenteRouter)
app.use('/api/dashboard', dashboardRouter)

if (require.main === module) {
  dbReady.then(() => {
    server.listen(port, () => {
      console.log(`Sabores Milenarios ejecutándose en http://localhost:${port}`)
    })
  })
}

module.exports = { app, server, io, dbReady }
