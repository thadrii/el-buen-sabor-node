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

    const pagados = pedidos.filter((p) => p.pagado || p.estado === 'PAGADO')
    const ingresos = Number(pagados.reduce((acc, p) => acc + (p.total || 0), 0).toFixed(2))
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
        conteoPlatos[it.nombre] = (conteoPlatos[it.nombre] || 0) + (it.cantidad || 1)
      }
    }
    const platosPopulares = Object.entries(conteoPlatos)
      .map(([nombre, cantidad]) => ({ nombre, cantidad }))
      .sort((a, b) => b.cantidad - a.cantidad)
      .slice(0, 5)

    const ultimosPedidos = [...pedidos]
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
      .slice(0, 10)

    res.status(200).json({
      resumen: {
        totalPedidos: pedidos.length,
        pedidosPagados: pagados.length,
        ingresos,
        enCocina,
        listos,
        mesasOcupadas,
        totalMesas: mesas.length,
        totalPlatos: platos.filter((p) => p.activo).length,
        tiempoPromedioMin,
        promedioEstrellas: infoResenas.promedio,
        totalResenas: infoResenas.total
      },
      platosPopulares,
      ultimasResenas: infoResenas.resenas.slice(0, 6),
      ultimosPedidos
    })
  } catch (error) {
    res.status(500).json({ error: error.message })
  }
}
