import { Transform } from 'class-transformer';

export function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

export const NormalizedEmail = () => Transform(({ value }) => typeof value === 'string' ? normalizeEmail(value) : value);
