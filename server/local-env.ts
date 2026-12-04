import { loadEnv } from 'vite';
import { policyFromEnv, type ModePolicy } from './policy.ts';

/**
 * Server-side settings for local development and preview: the provider key and the thinking-mode policy.
 * `loadEnv` reads `.env`, `.env.local` and the mode files, and a variable already set in the shell wins over the file. Only the listed
 * prefixes are read, and nothing here is passed to the client bundle (Vite exposes only its public-prefix variables to the client, and no define or prefix override is set).
 * An invalid MODEL_MODE value throws, so a typo stops start-up instead of silently using another mode.
 */
export function loadServerSettings(mode: string, root: string): { apiKey: string | undefined; modes: ModePolicy } {
  const env = loadEnv(mode, root, ['DEEPSEEK_', 'MODEL_MODE_']);
  return { apiKey: env.DEEPSEEK_API_KEY, modes: policyFromEnv(env) };
}
