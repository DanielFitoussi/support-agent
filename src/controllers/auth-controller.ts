import type { RequestHandler } from 'express';
import { getOfficeId } from '../middleware/authenticate';
import type { LoginBody, PublicOffice, RefreshTokenBody, TokenPair } from '../schemas/auth';
import type { AuthService } from '../services/auth-service';

type Handler<Response, Body = unknown> = RequestHandler<Record<string, string>, Response, Body>;

export function createAuthController(authService: AuthService) {
  const login: Handler<TokenPair, LoginBody> = async (req, res) => {
    res.json(await authService.login(req.body));
  };

  const refresh: Handler<TokenPair, RefreshTokenBody> = async (req, res) => {
    res.json(await authService.refresh(req.body.refreshToken));
  };

  const logout: Handler<void, RefreshTokenBody> = async (req, res) => {
    await authService.logout(req.body.refreshToken);
    res.status(204).end();
  };

  const me: Handler<PublicOffice> = async (req, res) => {
    res.json(await authService.getOffice(getOfficeId(req)));
  };

  return { login, refresh, logout, me };
}
