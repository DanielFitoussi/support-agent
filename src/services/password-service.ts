import bcrypt from 'bcrypt';

const COST = 12;

/** The hash of a random value that nobody knows. It must have the same cost as real hashes. */
const DUMMY_HASH = '$2b$12$u3Y/l5CmtRHXVfpqyVHhaeIncIOiyJwb.IMx6h.RemXCijl.cWnx2';

export function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, COST);
}

/**
 * Without a hash it still does the full work and returns false. The response time then
 * does not reveal whether a customer ID exists.
 */
export async function verifyPassword(password: string, hash: string | undefined): Promise<boolean> {
  const matches = await bcrypt.compare(password, hash ?? DUMMY_HASH);
  return hash !== undefined && matches;
}
