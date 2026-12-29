// Hold and release one seat. Group C adds the waiting room check to hold.
import { Router } from 'express'
import { requireAuth, requireRole } from '../middleware/auth.js'
import { holdSeat, releaseSeat } from '../services/holdService.js'

export const seatRoutes = Router()

seatRoutes.post('/:id/hold', requireAuth, requireRole('customer'), async (req, res) => {
  res.json(await holdSeat(req.params.id, req.user.id))
})

seatRoutes.post('/:id/release', requireAuth, requireRole('customer'), async (req, res) => {
  await releaseSeat(req.params.id, req.user.id)
  res.json({ released: true })
})
