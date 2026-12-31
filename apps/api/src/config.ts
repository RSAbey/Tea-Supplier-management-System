import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  MONGODB_URI: z.string().startsWith('mongodb'),
  /** Always named explicitly, so the API can never write to another project's database. */
  MONGODB_DB: z.string().regex(/^[a-z0-9_]{3,38}$/),
  PORT: z.coerce.number().default(3000),
});
export type Config = z.infer<typeof schema>;

/** Stops the process when a setting is missing. Names the setting, never its value. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    const names = [...new Set(parsed.error.issues.map((issue) => issue.path.join('.')))];
    throw new Error(`Missing or invalid environment variables: ${names.join(', ')}`);
  }
  return parsed.data;
}
