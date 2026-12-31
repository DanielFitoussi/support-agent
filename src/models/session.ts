import { model, Schema } from 'mongoose';

/** One login. The hash belongs to the only refresh token that is still valid for it. */
const sessionSchema = new Schema({
  officeId: { type: Schema.Types.ObjectId, required: true, index: true },
  tokenHash: { type: String, required: true },
  // MongoDB deletes the session when this time has passed.
  expiresAt: { type: Date, required: true, expires: 0 },
});

export const SessionModel = model('Session', sessionSchema);
