const mongoose = require('mongoose')
const { db } = require('../config')
const { autoSeedIfEmpty } = require('../seed')

const url = process.env.MONGO_URL || `mongodb://${db.host}:${db.port}/${db.database}`

const connection = mongoose.connect(url)
  .then(async () => {
    console.log(`Conexión exitosa a MongoDB (${db.database})`)
    await autoSeedIfEmpty()
  })
  .catch((error) => {
    console.error('Error al conectarse a MongoDB:', error.message)
    throw error
  })

module.exports = connection
