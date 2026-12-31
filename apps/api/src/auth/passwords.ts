import { hash, verify } from '@node-rs/argon2';

// argon2id with the OWASP minimum of 19 MiB, 2 passes and 1 lane.
const options = { memoryCost: 19_456, timeCost: 2, parallelism: 1 };
const dummy = hash('no such account', options);

export const TEMPORARY_PASSWORD_DAYS = 7;

export const hashPassword = (password: string) => hash(password, options);

/** Takes the same time when there is no account, so nobody can probe who is registered. */
export async function checkPassword(stored: string | undefined, password: string): Promise<boolean> {
  const matches = await verify(stored ?? (await dummy), password);
  return stored !== undefined && matches;
}

/** The person's NIC becomes a password that works once, for a limited time. */
export async function temporaryPassword(nic: string) {
  return {
    passwordHash: await hashPassword(nic),
    mustChangePassword: true,
    temporaryUntil: new Date(Date.now() + TEMPORARY_PASSWORD_DAYS * 86_400_000),
  };
}
