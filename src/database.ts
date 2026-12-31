import mongoose from 'mongoose';
import { OfficeModel } from './models/office';
import { SessionModel } from './models/session';

/** Its message is safe to log. The original error is left out: it can contain the connection string. */
export class DatabaseError extends Error {
  override name = 'DatabaseError';
}

function reasonFor(error: unknown): string {
  const { name, code } = error as { name?: string; code?: unknown };
  if (name === 'MongooseServerSelectionError') return 'MongoDB did not answer. Is it running?';
  if (name === 'MongoParseError') return 'MONGODB_URI is not a valid connection string.';
  if (code === 18 || code === 8000) return 'MongoDB rejected the user name or password.';
  if (code === 11000) return 'A unique index could not be built, because duplicates exist.';
  return `Unexpected error: ${name ?? 'unknown'}.`;
}

/** Connects and builds the indexes, so that the rules they enforce hold from the first request. */
export async function connectDatabase(uri: string): Promise<void> {
  try {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
    await Promise.all([OfficeModel.init(), SessionModel.init()]);
  } catch (error) {
    throw new DatabaseError(reasonFor(error));
  }
}

export async function disconnectDatabase(): Promise<void> {
  await mongoose.disconnect();
}
