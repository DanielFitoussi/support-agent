import { z } from 'zod';

/** bcrypt ignores everything after 72 bytes, so a longer password is rejected instead. */
const MAX_PASSWORD_BYTES = 72;

export const passwordSchema = z
  .string()
  .min(1)
  .refine((password) => Buffer.byteLength(password) <= MAX_PASSWORD_BYTES, {
    message: `At most ${MAX_PASSWORD_BYTES} bytes`,
  });

// The id is the name of the schema in the Swagger page.
export const loginBodySchema = z.object({
  customerId: z.string().min(1).max(50),
  password: passwordSchema,
}).meta({ id: 'LoginBody' });

export const refreshTokenBodySchema = z.object({
  refreshToken: z.string().min(1).max(2000),
}).meta({ id: 'RefreshTokenBody' });

export const tokenPairSchema = z.object({
  accessToken: z.string(),
  refreshToken: z.string(),
}).meta({ id: 'TokenPair' });

export const officeSchema = z.object({
  customerId: z.string(),
  name: z.string(),
  size: z.enum(['small', 'large']),
}).meta({ id: 'Office' });

export type LoginBody = z.infer<typeof loginBodySchema>;
export type RefreshTokenBody = z.infer<typeof refreshTokenBodySchema>;
export type TokenPair = z.infer<typeof tokenPairSchema>;
export type PublicOffice = z.infer<typeof officeSchema>;
