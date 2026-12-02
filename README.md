# El Buen Sabor — Sistema de Pedidos y Cocina en Tiempo Real

Aplicación web full-stack para gestionar pedidos en restaurante usando **Node.js + Express + MongoDB (Mongoose) + EJS + Socket.IO**.

## Flujo principal

1. **Cliente en mesa (`/mesa/MESA-07`)**: Explora la carta o consulta al asistente, arma su pedido y lo envía directo a cocina.
2. **Cocina (`/cocina`)**: Recibe los pedidos en tiempo real por orden de llegada, con notas y cronómetro. Marca `Empezar a preparar` y `Marcar listo`.
3. **Panel de mozo (`/mozo`)**: Recibe alertas cuando un pedido está listo para entregar o cuando una mesa solicita atención.
4. **Pago y reseña**: El cliente puede pagar desde la mesa (`Tarjeta`, `Yape / Plin`, `Efectivo`) y dejar su calificación de 1 a 5 estrellas una vez entregado.
5. **Panel administrativo (`/dashboard`)**: Resumen en tiempo real, gestión de platos, reseñas y mesas.

## Instalación y ejecución

```bash
npm install
npm run seed
npm start
```

Abrir `http://localhost:3000`. Base de datos MongoDB por defecto: `el_buen_sabor` (`mongodb://localhost:27017/el_buen_sabor`).

## Credenciales de prueba

| Rol | Correo | Contraseña | Vista |
| :--- | :--- | :--- | :--- |
| Administrador | `admin@buensabor.pe` | `12345` | `/dashboard` |
| Cocinero | `cocina@buensabor.pe` | `12345` | `/cocina` |
| Mozo | `mozo@buensabor.pe` | `12345` | `/mozo` |

## Estructura del proyecto

- `app.js` — Servidor Express, vistas EJS, archivos estáticos, rutas API y Socket.IO
- `config.js` — Puerto, configuración de MongoDB y secreto de sesión
- `socket.js` — Conexión Socket.IO en tiempo real
- `public/styles.css` — Hoja de estilos compartida
- `database/connection.js` — Conexión Mongoose a MongoDB + carga inicial automática
- `models/` — Esquemas Mongoose (`authModel`, `mesaModel`, `platoModel`, `pedidoModel`, `resenaModel`)
- `services/` — Lógica de negocio y recomendador de carta (`asistenteService`)
- `controllers/` & `routers/` — Endpoints REST
- `views/` — Plantillas EJS (`index`, `login`, `mesa`, `cocina`, `mozo`, `dashboard`)
