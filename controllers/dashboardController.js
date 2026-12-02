const Pedido = require('../models/pedidoModel')
const Mesa = require('../models/mesaModel')
const Plato = require('../models/platoModel')
const ResenaService = require('../services/resenaService')

const resenaService = new ResenaService()

exports.getResumen = async (req, res) => {
  try {
    const [pedidos, mesas, platos, infoResenas] = await Promise.all([
      Pedido.find({}),
      Mesa.find({}),
      Plato.find({}),
      resenaService.getResumen()
    ])

    const ahora = new Date()
    const inicioHoy = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate())
    const inicioSemana = new Date(inicioHoy)
    inicioSemana.setDate(inicioSemana.getDate() - 6)

    const pagados = pedidos.filter((p) => p.pagado || p.estado === 'PAGADO')
    const pagadosHoy = pagados.filter((p) => new Date(p.paidAt || p.createdAt) >= inicioHoy)
    const pagadosSemana = pagados.filter((p) => new Date(p.paidAt || p.createdAt) >= inicioSemana)

    const ingresos = Number(pagados.reduce((acc, p) => acc + (p.total || 0), 0).toFixed(2))
    const ingresosHoy = Number(pagadosHoy.reduce((acc, p) => acc + (p.total || 0), 0).toFixed(2))
    const ingresosSemana = Number(pagadosSemana.reduce((acc, p) => acc + (p.total || 0), 0).toFixed(2))
    const ticketPromedio = pagados.length ? Number((ingresos / pagados.length).toFixed(2)) : 0

    const pedidosHoy = pedidos.filter((p) => new Date(p.createdAt) >= inicioHoy).length
    const pendientesCobro = pedidos.filter((p) => !p.pagado && p.estado !== 'PAGADO' && p.estado !== 'CANCELADO')
    const pendientesCobroTotal = Number(pendientesCobro.reduce((acc, p) => acc + (p.total || 0), 0).toFixed(2))

    const enCocina = pedidos.filter((p) => p.estado === 'CREADO' || p.estado === 'EN_COCINA').length
    const listos = pedidos.filter((p) => p.estado === 'LISTO').length
    const mesasOcupadas = mesas.filter((m) => m.estado !== 'LIBRE').length

    const conTiempo = pedidos.filter((p) => p.readyAt && p.createdAt)
    const tiempoPromedioMin = conTiempo.length > 0
      ? Number(
          (
            conTiempo.reduce((acc, p) => acc + (new Date(p.readyAt) - new Date(p.createdAt)) / 60000, 0) /
            conTiempo.length
          ).toFixed(1)
        )
      : 0

    const conteoPlatos = {}
    for (const p of pedidos) {
      if (p.estado === 'CANCELADO') continue
      for (const it of p.items || []) {
        const cant = it.cantidad || 1
        const sub = Number(it.subtotal ?? (it.precio || 0) * cant)
        if (!conteoPlatos[it.nombre]) conteoPlatos[it.nombre] = { nombre: it.nombre, cantidad: 0, ingresos: 0 }
        conteoPlatos[it.nombre].cantidad += cant
        conteoPlatos[it.nombre].ingresos = Number((conteoPlatos[it.nombre].ingresos + sub).toFixed(2))
      }
    }
    const platosPopulares = Object.values(conteoPlatos)
      .sort((a, b) => b.cantidad - a.cantidad || b.ingresos - a.ingresos)
      .slice(0, 6)

    const metodosMapa = new Map(['Tarjeta', 'Yape / Plin', 'Efectivo'].map((m) => [m, { metodo: m, cantidad: 0, total: 0 }]))
    for (const p of pagados) {
      const m = p.metodoPago || 'Otro'
      const cur = metodosMapa.get(m) || { metodo: m, cantidad: 0, total: 0 }
      cur.cantidad += 1
      cur.total = Number((cur.total + (p.total || 0)).toFixed(2))
      metodosMapa.set(m, cur)
    }
    const desgloseMetodos = [...metodosMapa.values()]

    const diasMapa = new Map()
    for (let i = 6; i >= 0; i--) {
      const d = new Date(inicioHoy)
      d.setDate(d.getDate() - i)
      const clave = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
      const etiqueta = i === 0 ? 'Hoy' : i === 1 ? 'Ayer' : d.toLocaleDateString('es-PE', { weekday: 'short', day: '2-digit' })
      diasMapa.set(clave, { fecha: clave, etiqueta, pedidos: 0, ingresos: 0 })
    }
    for (const p of pagadosSemana) {
      const d = new Date(p.paidAt || p.createdAt)
      const clave = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
      const item = diasMapa.get(clave)
      if (item) {
        item.pedidos += 1
        item.ingresos = Number((item.ingresos + (p.total || 0)).toFixed(2))
      }
    }
    const ingresosPorDia = [...diasMapa.values()]

    const ultimosPedidos = [...pedidos]
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
      .slice(0, 25)

    res.status(200).json({
      resumen: {
        totalPedidos: pedidos.length,
        pedidosHoy,
        pedidosPagados: pagados.length,
        pedidosPagadosHoy: pagadosHoy.length,
        ingresos,
        ingresosHoy,
        ingresosSemana,
        ticketPromedio,
        pendientesCobroCount: pendientesCobro.length,
        pendientesCobroTotal,
        enCocina,
        listos,
        mesasOcupadas,
        totalMesas: mesas.length,
        totalPlatos: platos.filter((p) => p.activo).length,
        tiempoPromedioMin,
        promedioEstrellas: infoResenas.promedio,
        totalResenas: infoResenas.total
      },
      desgloseMetodos,
      ingresosPorDia,
      platosPopulares,
      ultimasResenas: infoResenas.resenas.slice(0, 6),
      ultimosPedidos
    })
  } catch (error) {
    res.status(500).json({ error: error.message })
  }
}
