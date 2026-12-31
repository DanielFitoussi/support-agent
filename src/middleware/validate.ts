import type { RequestHandler } from 'express';
import type { z } from 'zod';
import { AppError } from '../errors';

/** Replaces the body with the validated one, which holds only the fields of the schema. */
export function validateBody<T extends z.ZodObject>(
  schema: T,
): RequestHandler<Record<string, string>, unknown, z.infer<T>> {
  return (req, _res, next) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      // Only names from the schema are shown, never the values that were sent.
      const fields = new Set(result.error.issues.flatMap((issue) => issue.path.slice(0, 1)));
      const message =
        fields.size > 0
          ? `Missing or invalid fields: ${[...fields].join(', ')}.`
          : 'The request body must be a JSON object.';
      throw new AppError(400, 'INVALID_REQUEST', message);
    }
    req.body = result.data;
    next();
  };
}
