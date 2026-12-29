// POST /naive/seats/:id/hold. app.js adds it only when NAIVE_ROUTES=true.
// It has the same checks as the safe route, so that comparing them is fair.
import { Router } from 'express'
import { admittedToSeat } from '../middleware/admitted.js'
import { requireAuth, requireRole } from '../middleware/auth.js'
import { naiveHold } from '../services/naiveHold.js'

export const naiveRoutes = Router()

naiveRoutes.post('/seats/:id/hold', requireAuth, requireRole('customer'), admittedToSeat, async (req, res) => {
  res.json(await naiveHold(req.params.id, req.user.id))
})
