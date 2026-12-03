const REQUIRED = ['DATABASE_URL', 'JWT_ACCESS_SECRET', 'FRONTEND_URL'] as const;

/**
 * Fails fast at startup if a required environment variable is missing,
 * instead of crashing later on the first request that needs it.
 */
export function validateEnv(config: Record<string, unknown>) {
  const missing = REQUIRED.filter((key) => !config[key]);
  if (missing.length > 0) {
    throw new Error(
      `Missing environment variables: ${missing.join(', ')}. Copy .env.example to .env and fill them in.`,
    );
  }
  const secret = String(config.JWT_ACCESS_SECRET);
  if (secret.length < 32) {
    throw new Error('JWT_ACCESS_SECRET must be at least 32 characters long.');
  }
  return config;
}
