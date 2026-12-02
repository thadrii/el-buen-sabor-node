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
  ai: {
    url: process.env.AI_URL || 'http://localhost:11434/v1/chat/completions',
    model: process.env.AI_MODEL || 'llama3.2:latest',
    apiKey: process.env.AI_API_KEY || ''
  },
  port: process.env.PORT || 3000
}
