import { z } from 'zod';

const loopbackUrlSchema = z
  .string()
  .url()
  .refine((val) => {
    try {
      const u = new URL(val);
      return (
        (u.protocol === 'http:' || u.protocol === 'https:') &&
        ['127.0.0.1', 'localhost'].includes(u.hostname)
      );
    } catch {
      return false;
    }
  }, 'Must be a valid loopback HTTP(S) URL');

const serverEnvSchema = z.object({
  API_INTERNAL_URL: loopbackUrlSchema.default('http://127.0.0.1:3001'),
  APP_PUBLIC_ORIGIN: loopbackUrlSchema.default('https://127.0.0.1:8443'),
});

const clientEnvSchema = z.object({
  NEXT_PUBLIC_ENABLE_DESIGN_SHOWCASE: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
});

export type ServerEnv = Readonly<z.infer<typeof serverEnvSchema>>;
export type ClientEnv = Readonly<z.infer<typeof clientEnvSchema>>;

export function getServerEnv(
  source: Readonly<Record<string, string | undefined>> = process.env,
): ServerEnv {
  const parsed = serverEnvSchema.safeParse({
    API_INTERNAL_URL: source.API_INTERNAL_URL || undefined,
    APP_PUBLIC_ORIGIN: source.APP_PUBLIC_ORIGIN || undefined,
  });
  if (!parsed.success) {
    throw new Error(`Invalid frontend server environment: ${parsed.error.message}`);
  }
  return Object.freeze(parsed.data);
}

export function getClientEnv(): ClientEnv {
  const parsed = clientEnvSchema.safeParse({
    NEXT_PUBLIC_ENABLE_DESIGN_SHOWCASE: process.env.NEXT_PUBLIC_ENABLE_DESIGN_SHOWCASE,
  });
  if (!parsed.success) {
    return Object.freeze({ NEXT_PUBLIC_ENABLE_DESIGN_SHOWCASE: false });
  }
  return Object.freeze(parsed.data);
}
