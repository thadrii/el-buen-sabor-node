const express = require('express')
const router = express.Router()
const asistenteController = require('../controllers/asistenteController')

router.post('/preguntar', asistenteController.preguntar)
router.post('/recomendar', asistenteController.preguntar)

module.exports = router
