import express, { Application, Request, Response } from 'express'
import helmet from 'helmet'
import cors from 'cors'
import morgan from 'morgan'

import { config } from './config/env'
import { generalLimiter } from './middleware/rateLimiter.middleware'
import { errorMiddleware } from './middleware/error.middleware'
import { notFoundMiddleware } from './middleware/notFound.middleware'
import router from './routes'
import { sanitizeMiddleware } from './middleware/sanitize.middleware'

const app: Application = express()

// ─── Security Headers ──────────────────────────────────────────────────────────
app.use(helmet())

// ─── CORS ─────────────────────────────────────────────────────────────────────
app.use(
  cors({
    origin: config.client.url,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
  }),
)

// ─── Body Parsers ──────────────────────────────────────────────────────────────
app.use(express.json({ limit: '10mb' }))
app.use(express.urlencoded({ extended: true }))
app.use(sanitizeMiddleware)

// ─── HTTP Request Logging ──────────────────────────────────────────────────────
app.use(morgan('combined'))

// ─── Global Rate Limiter ───────────────────────────────────────────────────────
app.use(generalLimiter)

// ─── Health Check ─────────────────────────────────────────────────────────────
app.get('/api/health', (_req: Request, res: Response): void => {
  res.status(200).json({
    status: 'ok',
    version: '1.0.0',
    timestamp: new Date().toISOString(),
  })
})

// ─── Root Redirect ─────────────────────────────────────────────────────────────
app.get('/', (_req: Request, res: Response): void => {
  res.redirect('/api/health')
})

// ─── API Routes ───────────────────────────────────────────────────────────────
app.use('/api/v1', router)

// ─── 404 Handler ──────────────────────────────────────────────────────────────
app.use(notFoundMiddleware)

// ─── Global Error Handler (must be last) ──────────────────────────────────────
app.use(errorMiddleware)

export default app
