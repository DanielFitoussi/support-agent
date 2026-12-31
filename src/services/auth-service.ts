import { Types } from 'mongoose';
import { AppError, unauthorized } from '../errors';
import { OfficeModel } from '../models/office';
import { SessionModel } from '../models/session';
import type { LoginBody, PublicOffice, TokenPair } from '../schemas/auth';
import { verifyPassword } from './password-service';
import { hashToken, type TokenService } from './token-service';

function invalidRefreshToken(): AppError {
  return new AppError(401, 'INVALID_REFRESH_TOKEN', 'The refresh token is not valid. Log in again.');
}

/**
 * Call this when a genuine token did not match its session. If the session still exists, the
 * token was already used, so it may be stolen and every session of the office is cancelled.
 */
async function cancelSessionsAfterReuse(sessionId: string): Promise<void> {
  const session = await SessionModel.findById(sessionId);
  if (session) {
    await SessionModel.deleteMany({ officeId: session.officeId });
  }
}

export function createAuthService(tokens: TokenService) {
  function createRefreshToken(sessionId: string) {
    const refreshToken = tokens.refresh.sign(sessionId);
    const { expiresAt } = tokens.refresh.verify(refreshToken)!;
    return { refreshToken, stored: { tokenHash: hashToken(refreshToken), expiresAt } };
  }

  return {
    async login({ customerId, password }: LoginBody): Promise<TokenPair> {
      const office = await OfficeModel.findOne({ customerId });
      // The password is checked even when there is no office, so both cases take the same time.
      const isCorrect = await verifyPassword(password, office?.passwordHash);
      if (!office || !isCorrect) {
        throw new AppError(401, 'INVALID_CREDENTIALS', 'The customer ID or the password is wrong.');
      }

      const sessionId = new Types.ObjectId();
      const { refreshToken, stored } = createRefreshToken(sessionId.toString());
      await SessionModel.create({ _id: sessionId, officeId: office._id, ...stored });
      return { accessToken: tokens.access.sign(office.id), refreshToken };
    },

    async refresh(usedToken: string): Promise<TokenPair> {
      const sessionId = tokens.refresh.verify(usedToken)?.subject;
      if (!sessionId) throw invalidRefreshToken();

      const { refreshToken, stored } = createRefreshToken(sessionId);
      // One atomic step finds the old hash and replaces it, so only one request can succeed.
      const session = await SessionModel.findOneAndUpdate(
        { _id: sessionId, tokenHash: hashToken(usedToken) },
        { $set: stored },
      );
      if (!session) {
        await cancelSessionsAfterReuse(sessionId);
        throw invalidRefreshToken();
      }
      return { accessToken: tokens.access.sign(session.officeId.toString()), refreshToken };
    },

    async logout(refreshToken: string): Promise<void> {
      const sessionId = tokens.refresh.verify(refreshToken)?.subject;
      if (!sessionId) throw invalidRefreshToken();

      const { deletedCount } = await SessionModel.deleteOne({
        _id: sessionId,
        tokenHash: hashToken(refreshToken),
      });
      if (deletedCount === 0) {
        await cancelSessionsAfterReuse(sessionId);
      }
    },

    async getOffice(officeId: string): Promise<PublicOffice> {
      const office = await OfficeModel.findById(officeId);
      if (!office) throw unauthorized();
      return { customerId: office.customerId, name: office.name, size: office.size };
    },
  };
}

export type AuthService = ReturnType<typeof createAuthService>;
