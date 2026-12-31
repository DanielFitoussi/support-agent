/** An expected error. Its code and message are sent to the client, so they must be safe to show. */
export class AppError extends Error {
  override name = 'AppError';

  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export function unauthorized(): AppError {
  return new AppError(401, 'UNAUTHORIZED', 'A valid access token is required.');
}
