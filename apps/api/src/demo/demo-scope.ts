import { ForbiddenException } from '@nestjs/common';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

export const DEMO_PREFIX = 'phase7:';
export const DEMO_ACTOR_KEY = DEMO_PREFIX + 'system';
export const DEMO_OBJECT_PREFIX = 'demo/phase7/';

export function demoEnabled() {
  if (process.env.NODE_ENV === 'production') return false;
  if (process.env.POLYHUB_DEMO_IMPORT === 'true') return true;
  if (!existsSync(resolve(__dirname, '../../.polyhub-demo-enabled'))) return false;
  try {
    const database = new URL(process.env.DATABASE_URL ?? '');
    return ['localhost', '127.0.0.1', '[::1]'].includes(database.hostname) && database.pathname === '/polyhub';
  } catch {
    return false;
  }
}

export function canUseAccount(demoKey?: string | null) {
  return !demoKey || (demoEnabled() && demoKey !== DEMO_ACTOR_KEY);
}

export function requireDemoImportKey(key: string) {
  if (!demoEnabled() || !key.startsWith(DEMO_PREFIX)) {
    throw new ForbiddenException('Demonstration import is available only in enabled local development');
  }
}
