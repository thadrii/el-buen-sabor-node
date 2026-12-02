const bcrypt = require('bcrypt')
const mongoose = require('mongoose')
const UserAuth = require('./models/authModel')
const Mesa = require('./models/mesaModel')
const Plato = require('./models/platoModel')
const { db } = require('./config')

async function ensureSeedUsers() {
  const defaultPassword = await bcrypt.hash('12345', 10)
  const usuarios = [
    { nombre: 'Administrador', email: 'admin@buensabor.pe', rol: 'admin' },
    { nombre: 'Chef Carlos', email: 'cocina@buensabor.pe', rol: 'cocinero' },
    { nombre: 'Mozo Mateo', email: 'mozo@buensabor.pe', rol: 'mozo' }
  ]

  for (const u of usuarios) {
    const exists = await UserAuth.findOne({ email: u.email })
    if (!exists) {
      await new UserAuth({
        nombre: u.nombre,
        email: u.email,
        password: defaultPassword,
        rol: u.rol
      }).save()
    }
  }
}

async function ensureSeedMesas() {
  if ((await Mesa.countDocuments()) > 0) return

  const mesas = []
  for (let i = 1; i <= 12; i++) {
    const num = String(i).padStart(2, '0')
    mesas.push({
      codigo: `MESA-${num}`,
      numero: i,
      piso: i <= 6 ? 1 : 2,
      capacidad: i % 3 === 0 ? 6 : 4,
      estado: 'LIBRE',
      pedidoActivoId: null,
      llamandoMozo: false
    })
  }
  await Mesa.insertMany(mesas)
}

async function ensureSeedPlatos() {
  if ((await Plato.countDocuments()) > 0) return

  await Plato.insertMany([
    {
      nombre: 'Causa Limeña',
      descripcion: 'Papa amarilla prensada con ají amarillo, pollo deshilachado y palta fresca.',
      categoria: 'Entradas',
      precio: 14.0,
      tiempoPrepMin: 8,
      etiquetas: ['rapido', 'ligero', 'frio', 'entrada', 'tradicional'],
      imagen: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/0/00/Causa_a_la_Lime%C3%B1a_%2848836160237%29.jpg/960px-Causa_a_la_Lime%C3%B1a_%2848836160237%29.jpg',
      activo: true
    },
    {
      nombre: 'Anticuchos de Corazón',
      descripcion: 'Dos brochetas a la parrilla con papa dorada, choclo y salsa de ají.',
      categoria: 'Entradas',
      precio: 18.0,
      tiempoPrepMin: 12,
      etiquetas: ['compartir', 'entrada', 'parrilla', 'tradicional'],
      imagen: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/b/b8/Anticucho_del_Per%C3%BA.JPG/960px-Anticucho_del_Per%C3%BA.JPG',
      activo: true
    },
    {
      nombre: 'Tequeños de Queso',
      descripcion: 'Seis crujientes tequeños rellenos de queso andino acompañados de guacamole.',
      categoria: 'Entradas',
      precio: 13.0,
      tiempoPrepMin: 7,
      etiquetas: ['rapido', 'compartir', 'entrada', 'economico'],
      imagen: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/4/4e/Teque%C3%B1os_v%C3%A9n%C3%A9zu%C3%A9liens_%C3%A0_Arepado_%28Lyon%29%2C_avril_2019_%282%29.jpg/960px-Teque%C3%B1os_v%C3%A9n%C3%A9zu%C3%A9liens_%C3%A0_Arepado_%28Lyon%29%2C_avril_2019_%282%29.jpg',
      activo: true
    },
    {
      nombre: 'Lomo Saltado',
      descripcion: 'Trozos de res flambeados al wok con cebolla, tomate, papas fritas y arroz.',
      categoria: 'Platos',
      precio: 29.0,
      tiempoPrepMin: 15,
      etiquetas: ['abundante', 'carne', 'tradicional', 'favorito'],
      imagen: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/d/dd/Lomo_saltado_arroz_amarillo.JPG/960px-Lomo_saltado_arroz_amarillo.JPG',
      activo: true
    },
    {
      nombre: 'Ceviche Clásico',
      descripcion: 'Pesca del día marinada en limón sutil, cebolla roja, camote glaseado y cancha.',
      categoria: 'Platos',
      precio: 32.0,
      tiempoPrepMin: 10,
      etiquetas: ['rapido', 'ligero', 'frio', 'pescado', 'tradicional'],
      imagen: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/6/68/Ceviche_peruano.jpg/960px-Ceviche_peruano.jpg',
      activo: true
    },
    {
      nombre: 'Milanesa Napolitana',
      descripcion: 'Milanesa crocante cubierta con salsa de tomate, mozzarella gratinada y papas fritas.',
      categoria: 'Platos',
      precio: 27.0,
      tiempoPrepMin: 14,
      etiquetas: ['abundante', 'carne', 'favorito'],
      imagen: 'https://upload.wikimedia.org/wikipedia/commons/4/47/Milanesa_napolitana_%281%29.jpg',
      activo: true
    },
    {
      nombre: 'Ají de Gallina',
      descripcion: 'Pechuga deshilachada en crema de ají amarillo, nueces, papa sancochada y arroz.',
      categoria: 'Platos',
      precio: 24.0,
      tiempoPrepMin: 11,
      etiquetas: ['rapido', 'tradicional', 'economico'],
      imagen: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/d/de/Aj%C3%AD_de_gallina_%28gourmet%29-b.jpg/960px-Aj%C3%AD_de_gallina_%28gourmet%29-b.jpg',
      activo: true
    },
    {
      nombre: 'Arroz con Pollo',
      descripcion: 'Arroz verde al culantro con presa dorada, papa a la huancaína y salsa criolla.',
      categoria: 'Platos',
      precio: 25.0,
      tiempoPrepMin: 12,
      etiquetas: ['abundante', 'tradicional'],
      imagen: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/3/37/Arroz_con_pollo_y_papa_a_la_huancaina.JPG/960px-Arroz_con_pollo_y_papa_a_la_huancaina.JPG',
      activo: true
    },
    {
      nombre: 'Chicha Morada (500ml)',
      descripcion: 'Maíz morado hervido con piña, canela, clavo de olor y limón fresco.',
      categoria: 'Bebidas',
      precio: 7.0,
      tiempoPrepMin: 2,
      etiquetas: ['rapido', 'frio', 'bebida', 'sed', 'tradicional'],
      imagen: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a6/Chicha_maiz_morado.jpg/960px-Chicha_maiz_morado.jpg',
      activo: true
    },
    {
      nombre: 'Inca Kola 500ml',
      descripcion: 'Bebida gaseosa helada en botella personal.',
      categoria: 'Bebidas',
      precio: 6.5,
      tiempoPrepMin: 1,
      etiquetas: ['rapido', 'frio', 'bebida', 'sed'],
      imagen: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/5/5e/IncaKolaBottleGlass.jpg/960px-IncaKolaBottleGlass.jpg',
      activo: true
    },
    {
      nombre: 'Suspiro a la Limeña',
      descripcion: 'Manjar blanco tradicional coronado con merengue al oporto y canela.',
      categoria: 'Postres',
      precio: 12.0,
      tiempoPrepMin: 3,
      etiquetas: ['rapido', 'dulce', 'postre', 'tradicional'],
      imagen: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/2/28/Suspiro_de_lime%C3%B1a.JPG/960px-Suspiro_de_lime%C3%B1a.JPG',
      activo: true
    },
    {
      nombre: 'Flan Casero con Caramelo',
      descripcion: 'Porción de flan artesanal con caramelo suave y crema batida.',
      categoria: 'Postres',
      precio: 11.0,
      tiempoPrepMin: 3,
      etiquetas: ['rapido', 'dulce', 'postre', 'ligero'],
      imagen: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/4/43/Homemade_Flan.jpg/960px-Homemade_Flan.jpg',
      activo: true
    }
  ])
}

async function runSeed({ forceCatalogIfEmpty = true } = {}) {
  await ensureSeedUsers()
  if (!forceCatalogIfEmpty) return
  await ensureSeedMesas()
  await ensureSeedPlatos()
}

async function autoSeedIfEmpty() {
  const totalUsers = await UserAuth.countDocuments()
  if (totalUsers === 0) {
    await runSeed({ forceCatalogIfEmpty: true })
    console.log('Datos iniciales cargados automáticamente en MongoDB')
  }
}

if (require.main === module) {
  const url = process.env.MONGO_URL || `mongodb://${db.host}:${db.port}/${db.database}`
  mongoose.connect(url)
    .then(() => runSeed({ forceCatalogIfEmpty: true }))
    .then(() => {
      console.log('Seed ejecutado correctamente (admin@buensabor.pe, cocina@buensabor.pe, mozo@buensabor.pe / clave: 12345)')
      return mongoose.disconnect()
    })
    .catch((err) => {
      console.error('Error al ejecutar seed:', err.message)
      process.exit(1)
    })
}

module.exports = { runSeed, autoSeedIfEmpty }
