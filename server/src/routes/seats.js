// Hold and release one seat. Only a hold needs admission: whoever has a seat may always release it.
import { Router } from 'express'
import { admittedToSeat } from '../middleware/admitted.js'
import { requireAuth, requireRole } from '../middleware/auth.js'
import { holdSeat, releaseSeat } from '../services/holdService.js'

export const seatRoutes = Router()

seatRoutes.post('/:id/hold', requireAuth, requireRole('customer'), admittedToSeat, async (req, res) => {
  res.json(await holdSeat(req.params.id, req.user.id))
})

seatRoutes.post('/:id/release', requireAuth, requireRole('customer'), async (req, res) => {
  await releaseSeat(req.params.id, req.user.id)
  res.json({ released: true })
})
