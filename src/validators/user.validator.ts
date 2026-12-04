import { z } from 'zod'

// Treat a missing body as {} so the client sees "Password is required" instead of a root-level type error.
export const deleteAccountSchema = z.preprocess(
  (value) => value ?? {},
  z.object({
    password: z.string('Password is required to delete your account').min(1, 'Password is required to delete your account'),
  }),
)
