# Guía Completa del Proyecto: El Buen Sabor

Documento de referencia para entender, mantener y explicar la arquitectura, base de datos, lógica de negocio, tiempo real y vistas de **El Buen Sabor**.

---

## 1. ¿Qué es el proyecto y qué problema resuelve?

**El Buen Sabor** es una aplicación web full-stack para gestionar pedidos de un restaurante en tiempo real. Conecta cuatro frentes sin recargar la página:

1. **Cliente en mesa (`/mesa/MESA-01`)**: Ve la carta, pide sugerencias al asistente, arma su pedido, sigue el avance en vivo, paga desde la mesa (`Tarjeta`, `Yape / Plin`, `Efectivo`), llama al mozo o deja su reseña.
2. **Cocina (`/cocina`)**: Recibe los pedidos al instante por orden de llegada, ve notas especiales y cronómetro, y cambia el estado de `CREADO` → `EN_COCINA` → `LISTO`.
3. **Mozo (`/mozo`)**: Ve qué pedidos están listos para llevar, qué pedidos siguen en preparación y qué mesas están llamando o pidiendo la cuenta; marca la entrega (`ENTREGADO`).
4. **Administrador (`/dashboard`)**: Consulta el resumen en vivo (ingresos, pedidos, mesas ocupadas, calificación promedio), gestiona platos de la carta y revisa reseñas.

---

## 2. Stack tecnológico y estructura

- **Backend**: Node.js + Express 5 (`app.js`)
- **Base de datos**: MongoDB + Mongoose (`database/connection.js`, `models/`)
- **Tiempo real**: Socket.IO (`socket.js`)
- **Vistas**: EJS (`views/`) + hoja de estilos compartida (`public/styles.css`)
- **Autenticación**: `bcrypt` + `jsonwebtoken` (`middlewares/verifyToken.js`, `services/authService.js`)

```text
el-buen-sabor-node/
├── app.js                     # Servidor Express, vistas EJS, rutas API y Socket.IO
├── config.js                  # Puerto, conexión a MongoDB (el_buen_sabor) y secreto JWT
├── socket.js                  # Conexión Socket.IO
├── seed.js                    # Datos iniciales (usuarios, 12 mesas, 12 platos)
├── public/
│   └── styles.css             # Estilos compartidos (fondo cálido, tarjetas redondeadas)
├── database/
│   └── connection.js          # Conexión Mongoose + autoSeedIfEmpty()
├── middlewares/
│   └── verifyToken.js         # verifyToken, requireRoles, requireAdmin
├── models/                    # Esquemas Mongoose
│   ├── authModel.js           # Colección: usuarios
│   ├── mesaModel.js           # Colección: mesas
│   ├── platoModel.js          # Colección: platos
│   ├── pedidoModel.js         # Colección: pedidos
│   └── resenaModel.js         # Colección: resenas
├── services/                  # Lógica de negocio
│   ├── authService.js
│   ├── mesaService.js
│   ├── platoService.js
│   ├── pedidoService.js
│   ├── resenaService.js
│   └── asistenteService.js
├── controllers/               # Reciben HTTP, llaman al service y emiten Socket.IO
├── routers/                   # Definición de rutas REST y protección por rol
└── views/                     # Plantillas EJS (index, login, mesa, cocina, mozo, dashboard)
```

---

## 3. Arquitectura por capas

Cada petición HTTP sigue el mismo camino ordenado:

```mermaid
flowchart LR
  Cliente["Vista EJS / Fetch"] --> Router["routers/*.js"]
  Router --> Middleware["verifyToken / requireRoles"]
  Middleware --> Controller["controllers/*.js"]
  Controller --> Service["services/*.js"]
  Service --> Model["models/*.js (Mongoose)"]
  Model --> Mongo["MongoDB (el_buen_sabor)"]
  Controller -. "io.emit(...)" .-> Socket["Clientes conectados (Socket.IO)"]
```

- **Routers**: Solo definen URLs, métodos HTTP y qué middleware de rol protege cada endpoint.
- **Middlewares**: Validan el token JWT y el rol del usuario (`admin`, `cocinero`, `mozo`).
- **Controllers**: Extraen `req.body` / `req.params`, invocan el `Service`, responden JSON y disparan eventos de `Socket.IO`.
- **Services**: Contienen las reglas del negocio (transiciones de estado, cálculos de total, liberación de mesa, validaciones).
- **Models**: Definen la estructura de cada colección en MongoDB.

---

## 4. Arranque del servidor y configuración

### `config.js`
Centraliza puerto, base de datos MongoDB (`el_buen_sabor`) y clave JWT:

```js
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
```

### `database/connection.js`
Conecta a MongoDB al iniciar y ejecuta `autoSeedIfEmpty()` para cargar usuarios, mesas y platos si la base está vacía:

```js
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
```

### `app.js`
Crea el servidor HTTP compartido entre Express y Socket.IO, guarda `io` en `app.set('io', io)` para usarlo en los controladores, sirve `public/` y monta tanto las vistas EJS como las rutas `/auth` y `/api/*`:

```js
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
```

---

## 5. Base de datos y modelos (Mongoose)

Todos los esquemas activan `{ timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } }`. Esto agrega `createdAt` / `updatedAt` automáticos y expone `id` (además de `_id`) al serializar a JSON.

| Colección | Modelo | Campos clave |
| :--- | :--- | :--- |
| `usuarios` | `authModel.js` | `nombre`, `email` (único), `password` (hash bcrypt), `rol` (`admin`, `cocinero`, `mozo`) |
| `mesas` | `mesaModel.js` | `codigo` (`MESA-01`..`MESA-12`), `numero`, `piso`, `capacidad`, `estado` (`LIBRE`, `OCUPADA`, `PIDIENDO_CUENTA`), `pedidoActivoId`, `llamandoMozo`, `motivoLlamado` |
| `platos` | `platoModel.js` | `nombre`, `descripcion`, `categoria` (`Entradas`, `Platos`, `Bebidas`, `Postres`), `precio`, `tiempoPrepMin`, `etiquetas`, `activo` |
| `pedidos` | `pedidoModel.js` | `codigo` (`PED-0001`), `mesaCodigo`, `items`, `notasGenerales`, `estado`, `pagado`, `total`, `metodoPago`, `comprobante`, `startedAt`, `readyAt`, `deliveredAt`, `paidAt` |
| `resenas` | `resenaModel.js` | `pedidoId`, `mesaCodigo`, `estrellas` (1..5), `comentario` |

Ejemplo real de `models/pedidoModel.js`:

```js
const itemPedidoSchema = new mongoose.Schema({
  platoId: String,
  nombre: String,
  cantidad: Number,
  precio: Number,
  subtotal: Number,
  notas: { type: String, default: '' }
}, { _id: false })

const pedidoSchema = new mongoose.Schema({
  codigo: String,
  mesaCodigo: String,
  items: [itemPedidoSchema],
  notasGenerales: { type: String, default: '' },
  estado: { type: String, default: 'CREADO' },
  pagado: { type: Boolean, default: false },
  total: Number,
  tiempoEstimadoMin: Number,
  metodoPago: { type: String, default: null },
  comprobante: { type: String, default: null },
  creadoPor: { type: String, default: 'Cliente' },
  startedAt: { type: Date, default: null },
  readyAt: { type: Date, default: null },
  deliveredAt: { type: Date, default: null },
  paidAt: { type: Date, default: null }
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
})
```

---

## 6. Autenticación y control de roles

### Cómo funciona el login
1. El personal ingresa su correo y contraseña en `/login` (`views/login.ejs`).
2. `POST /auth/login` (`controllers/authController.js`) busca el usuario por email, compara la contraseña con `bcrypt.compare(...)` y genera un JWT firmado por 8 horas con `{ id, email, nombre, rol }`.
3. El frontend guarda `token` y `user` en `localStorage` y redirige según rol:
   - `cocinero` → `/cocina`
   - `mozo` → `/mozo`
   - `admin` → `/dashboard`

### Middleware de protección (`middlewares/verifyToken.js`)

```js
exports.verifyToken = (req, res, next) => {
  const authorization = req.headers.authorization
  if (!authorization) {
    return res.status(401).json({ error: 'Token no enviado' })
  }
  try {
    const token = authorization.split(' ')[1]
    if (!token) {
      return res.status(401).json({ error: 'Token no enviado' })
    }
    req.user = jwt.verify(token, jwtConfig.secret)
    next()
  } catch (error) {
    return res.status(401).json({ error: error.message })
  }
}

exports.requireRoles = (...roles) => (req, res, next) => {
  if (!req.user || !roles.includes(req.user.rol)) {
    return res.status(403).json({
      message: 'Acceso denegado: no tiene permisos suficientes para esta operación'
    })
  }
  next()
}

exports.requireAdmin = exports.requireRoles('admin')
```

### Credenciales cargadas por `seed.js`

| Rol | Correo | Contraseña | Acceso principal |
| :--- | :--- | :--- | :--- |
| Administrador | `admin@buensabor.pe` | `12345` | `/dashboard`, `/cocina`, `/mozo`, CRUD de carta |
| Cocinero | `cocina@buensabor.pe` | `12345` | `/cocina` |
| Mozo | `mozo@buensabor.pe` | `12345` | `/mozo` |

---

## 7. Lógica principal de pedidos, cocina, mozo y pagos (`services/pedidoService.js`)

Esta es una de las partes más importantes del sistema: **el estado operativo del pedido (`estado`) y el estado de pago (`pagado`) son independientes**.

### Transiciones válidas de preparación y entrega

```js
const TRANSICIONES = {
  CREADO: ['EN_COCINA', 'CANCELADO'],
  EN_COCINA: ['LISTO', 'CANCELADO'],
  LISTO: ['ENTREGADO'],
  ENTREGADO: [],
  PAGADO: [],
  CANCELADO: []
}
```

```mermaid
stateDiagram-v2
  [*] --> CREADO: Cliente envía pedido
  CREADO --> EN_COCINA: Cocinero empieza a preparar
  EN_COCINA --> LISTO: Cocinero marca listo
  LISTO --> ENTREGADO: Mozo entrega en mesa
  CREADO --> CANCELADO
  EN_COCINA --> CANCELADO
```

### ¿Por qué `estado` y `pagado` van separados?
Si el cliente decide pagar inmediatamente después de enviar su pedido (`pagarAhora`), `pagarPedido` **solo marca `pagado: true`** (sin cambiar `estado`). De esa manera:
- El pedido **sigue apareciendo en Cocina** (`CREADO` / `EN_COCINA`).
- Luego pasa al **Panel de Mozo** (`LISTO` → `ENTREGADO`).
- **La mesa solo se libera (`LIBRE`) cuando se cumplen ambas condiciones**: el pedido fue `ENTREGADO` **y** está `pagado: true` (o si fue `CANCELADO`).

Código en `services/pedidoService.js`:

```js
// En actualizarEstado(id, nuevoEstado):
let mesaActualizada = null
if (nuevoEstado === 'CANCELADO' || (nuevoEstado === 'ENTREGADO' && pedido.pagado)) {
  mesaActualizada = await mesaService.liberarMesa(pedido.mesaCodigo)
}

// En pagarPedido(id, metodoPago):
const pedidoPagado = await Pedido.findByIdAndUpdate(
  id,
  {
    pagado: true,
    metodoPago,
    comprobante,
    paidAt: new Date()
  },
  { returnDocument: 'after' }
)

const mesaActualizada = pedido.estado === 'ENTREGADO'
  ? await mesaService.liberarMesa(pedido.mesaCodigo)
  : await mesaService.getByCodigo(pedido.mesaCodigo)
```

### Pedidos adicionales en la misma mesa
Si una mesa ya tiene un `pedidoActivoId` no pagado ni cancelado y el cliente vuelve a pedir más platos:
1. Se suman cantidades si el plato y sus notas coinciden, o se añaden nuevos ítems al mismo pedido.
2. Se recalcula `total`.
3. Si el pedido anterior ya estaba `LISTO` o `ENTREGADO`, su `estado` vuelve a `CREADO` para que cocina prepare los nuevos platos.

### Validación de `ObjectId`
Antes de consultar por ID en `pedidoService.js` y `platoService.js`, se valida `mongoose.isValidObjectId(id)` para evitar errores internos de Mongoose (`CastError`) y devolver siempre un mensaje claro en español.

---

## 8. Tiempo real con Socket.IO

### Servidor (`socket.js` y controladores)
`socket.js` mantiene la conexión simple:

```js
module.exports = (io) => {
  io.on('connection', (socket) => {
    console.log('Nuevo cliente conectado:', socket.id)

    socket.on('disconnect', () => {
      console.log('Cliente desconectado:', socket.id)
    })
  })
}
```

Cuando ocurre una acción en cualquier controlador, se recupera `const io = req.app.get('io')` y se emite el evento correspondiente a los clientes conectados:

| Evento emitido | Dónde se emite | Quién lo escucha |
| :--- | :--- | :--- |
| `pedidoNuevo` | `pedidoController.createPedido` | `cocina.ejs` (suena aviso + recarga comandas) |
| `pedidosActualizados` | `createPedido`, `actualizarEstado`, `pagarPedido` | `cocina.ejs`, `mozo.ejs`, `mesa.ejs`, `dashboard.ejs` |
| `mesasActualizadas` | `pedidoController` y `mesaController` | `index.ejs`, `mozo.ejs`, `mesa.ejs`, `dashboard.ejs` |
| `cartaActualizada` | `platoController` (`create`, `update`, `delete`) | `mesa.ejs` (actualiza platos visibles al instante) |
| `resenasActualizadas` | `resenaController.createResena` | `dashboard.ejs` |

Ejemplo en `controllers/pedidoController.js`:

```js
const io = req.app.get('io')
if (io) {
  io.emit('pedidoNuevo', pedido)
  io.emit('pedidosActualizados')
  io.emit('mesasActualizadas')
}
```

---

## 9. Asistente de la carta (`services/asistenteService.js`)

El botón **Asistente** en `views/mesa.ejs` envía una consulta de texto libre a `POST /api/asistente/recomendar`. El servicio puntúa los platos activos sin depender de servicios externos:

1. Si el texto está vacío, recomienda los 3 primeros platos principales o marcados como `favorito`.
2. Si hay texto, busca palabras clave en reglas (`hambre`, `rapido`, `ligero`, `compartir`, `bebida`, `postre`, `carne`, `pescado`, `economico`, `tradicional`) y suma el peso correspondiente si coincide con `etiquetas`, `nombre`, `descripcion` o `categoria`.
3. Si detecta apuro (`paciencia`, `rapido`, `apuro`), bonifica platos con menor `tiempoPrepMin`.
4. Si detecta precio bajo (`economico`, `barato`), bonifica platos más económicos.
5. Ordena de mayor a menor puntaje (desempatando por menor tiempo de preparación) y devuelve los 3 mejores platos.

---

## 10. Endpoints y vistas disponibles

### Vistas web (EJS)
- `GET /` → Salón con mesas disponibles (`views/index.ejs`)
- `GET /login` → Acceso del personal (`views/login.ejs`)
- `GET /mesa/:codigo` → Carta digital y seguimiento del cliente (`views/mesa.ejs`)
- `GET /cocina` → Tablero de pedidos en cocina (`views/cocina.ejs`)
- `GET /mozo` → Panel de mozo: listos para llevar, alertas y pedidos en curso (`views/mozo.ejs`)
- `GET /dashboard` → Panel administrativo (`views/dashboard.ejs`)

### API REST

| Módulo | Método y ruta | Acceso | Descripción |
| :--- | :--- | :--- | :--- |
| Auth | `POST /auth/login` | Público | Inicia sesión y devuelve `{ token, user }` |
| Auth | `POST /auth/register` | Público | Registra usuario con rol estándar `mozo` |
| Auth | `POST /auth/refresh` | Token válido | Renueva el JWT |
| Auth | `GET /auth/usuarios` | `admin` | Lista usuarios sin contraseña |
| Mesas | `GET /api/mesas` | Público | Lista las 12 mesas ordenadas |
| Mesas | `GET /api/mesas/:codigo` | Público | Detalle de mesa + `pedidoActivo` |
| Mesas | `POST /api/mesas/:codigo/llamar-mozo` | Público | Activa alerta `llamandoMozo` |
| Mesas | `POST /api/mesas/:codigo/pedir-cuenta` | Público | Marca `PIDIENDO_CUENTA` y alerta al mozo |
| Mesas | `PATCH /api/mesas/:codigo/atender` | `mozo`, `admin` | Limpia la alerta de la mesa |
| Platos | `GET /api/platos` | Público | Lista platos activos (`?all=1` incluye todos) |
| Platos | `POST /api/platos` | `admin` | Crea plato y emite `cartaActualizada` |
| Platos | `PUT /api/platos/:id` | `admin` | Actualiza plato y emite `cartaActualizada` |
| Platos | `DELETE /api/platos/:id` | `admin` | Elimina plato y emite `cartaActualizada` |
| Pedidos | `GET /api/pedidos` | Personal | Lista todos los pedidos |
| Pedidos | `GET /api/pedidos/cocina` | `cocinero`, `admin` | Pedidos `CREADO` y `EN_COCINA` por orden de llegada |
| Pedidos | `GET /api/pedidos/mozo` | `mozo`, `admin` | Pedidos activos excluyendo entregados ya pagados |
| Pedidos | `GET /api/pedidos/mesa/:codigo` | Público | Pedido activo de una mesa |
| Pedidos | `POST /api/pedidos` | Público | Crea pedido o anexa platos al activo |
| Pedidos | `PATCH /api/pedidos/:id/estado` | Personal | Avanza estado (`EN_COCINA`, `LISTO`, `ENTREGADO`, `CANCELADO`) |
| Pedidos | `POST /api/pedidos/:id/pagar` | Público | Registra pago (`Tarjeta`, `Yape / Plin`, `Efectivo`) y genera boleta `BOL-...` |
| Asistente | `POST /api/asistente/recomendar` | Público | Devuelve hasta 3 platos recomendados |
| Reseñas | `GET /api/resenas` | Público | Lista reseñas y promedio |
| Reseñas | `POST /api/resenas` | Público | Registra calificación de 1 a 5 estrellas |
| Panel | `GET /api/dashboard` | `admin` | Devuelve `resumen`, `platosPopulares`, `ultimasResenas` y `ultimosPedidos` |

---

## 11. Resumen de las vistas e interfaz (`public/styles.css` + `views/*.ejs`)

- **`public/styles.css`**: Define una paleta cálida de alto contraste (`--bg: #e7e4df` sobre tarjetas `--surface: #ffffff`), bordes redondeados (`10px`–`16px`) y tipografía limpia del sistema sin cuadrículas ni temas oscuros.
- **`views/index.ejs`**: Muestra directamente las mesas disponibles (`Disponible`, `Ocupada`, `Pidiendo cuenta`) y el acceso al personal.
- **`views/mesa.ejs`**:
  - Barra superior fija con la mesa actual, botón **Asistente**, **Llamar al mozo** y enlace a **Mesas**.
  - Seguimiento en 4 pasos (`1. Enviado a cocina` → `2. En preparación` → `3. Listo para llevar` → `4. En tu mesa`).
  - Bloque de pago en mesa; si ya pagó mientras cocina sigue preparando, muestra el comprobante sin ocultar el seguimiento.
  - Cuando el pedido está pagado y entregado, muestra el formulario de reseña de 1 a 5 estrellas.
- **`views/cocina.ejs`**: Tarjetas por orden de llegada con cronómetro en vivo (verde < 5 min, ámbar > 5 min, rojo > 10 min) y sonido Web Audio (`sonarAviso`) cuando entra un pedido nuevo.
- **`views/mozo.ejs`**: Enfocado únicamente en **Listos para llevar**, **Alertas de mesa** y **Pedidos en curso**.
- **`views/dashboard.ejs`**: Tarjetas de `resumen` (ingresos pagados, pedidos totales, en cocina, mesas ocupadas, calificación promedio) y pestañas para ver pedidos, crear/eliminar platos, leer reseñas y acceder a las mesas.

---

## 12. Cómo explicar el proyecto en una presentación (guion rápido)

1. **Introducción (20 seg)**: *"El Buen Sabor es un sistema en tiempo real para restaurantes hecho con Node.js, Express, MongoDB con Mongoose, EJS y Socket.IO. Conecta al cliente en mesa, la cocina, el mozo y el administrador."*
2. **Arquitectura (30 seg)**: *"Está organizado en capas: routers con middleware JWT por rol, controllers que emiten eventos Socket.IO, services con la lógica de negocio y models en Mongoose contra la base `el_buen_sabor`."*
3. **Flujo clave (40 seg)**: *"El cliente abre su mesa, consulta la carta o el asistente, y envía su pedido. Cocina lo recibe en vivo con cronómetro; cuando lo marca listo, le aparece al mozo para entregarlo. Un detalle clave del diseño es que el pago (`pagado`) y la preparación (`estado`) son independientes: si el cliente paga por adelantado, el pedido no desaparece de cocina ni de mozo, y la mesa recién se libera cuando se entrega y está pagado."*
4. **Cierre (20 seg)**: *"El administrador controla la carta en caliente desde el panel: si agrega o elimina un plato, la carta del cliente se actualiza en vivo por Socket.IO, junto con los ingresos y reseñas."*
