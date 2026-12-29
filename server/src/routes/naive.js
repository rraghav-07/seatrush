// POST /naive/seats/:id/hold. app.js adds it only when NAIVE_ROUTES=true.
import { Router } from 'express'
import { requireAuth, requireRole } from '../middleware/auth.js'
import { naiveHold } from '../services/naiveHold.js'

export const naiveRoutes = Router()

naiveRoutes.post('/seats/:id/hold', requireAuth, requireRole('customer'), async (req, res) => {
  res.json(await naiveHold(req.params.id, req.user.id))
})
