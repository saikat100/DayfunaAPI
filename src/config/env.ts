import dotenv from 'dotenv'

dotenv.config()

const requireEnv = (key: string): string => {
  const value = process.env[key]
  if (!value) {
    throw new Error(`Missing required environment variable: ${key}`)
  }
  return value
}

const getEnv = (key: string, defaultValue = ''): string => {
  return process.env[key] ?? defaultValue
}

// Validate required variables eagerly
const jwtSecret = requireEnv('JWT_SECRET')
const databaseUrl = requireEnv('DATABASE_URL')

export const config = {
  port: parseInt(getEnv('PORT', '5000'), 10),
  nodeEnv: getEnv('NODE_ENV', 'development'),

  jwt: {
    secret: jwtSecret,
    expiresIn: getEnv('JWT_EXPIRES_IN', '15m'),
    refreshSecret: getEnv('JWT_REFRESH_SECRET', `${jwtSecret}_refresh`),
    refreshExpiresIn: getEnv('JWT_REFRESH_EXPIRES_IN', '7d'),
  },

  database: {
    url: databaseUrl,
  },

  imagebb: {
    apiKey: getEnv('IMAGEBB_API_KEY', ''),
  },

  bcrypt: {
    rounds: parseInt(getEnv('BCRYPT_ROUNDS', '12'), 10),
  },

  client: {
    url: getEnv('CLIENT_URL', 'http://localhost:3000'),
  },
} as const

export type Config = typeof config
