module.exports = {
  db: {
    host: process.env.DB_HOST || 'localhost',
    user: '',
    password: '',
    database: process.env.DB_NAME || 'el_buen_sabor',
    port: process.env.DB_PORT || 27017
  },
  jwt: {
    secret: process.env.JWT_SECRET || 'secret-key-buen-sabor'
  },
  port: process.env.PORT || 3000
}
