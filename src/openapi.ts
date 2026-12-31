import {
  OpenApiGeneratorV3,
  OpenAPIRegistry,
  type RouteConfig,
} from '@asteasolutions/zod-to-openapi';
import type { z } from 'zod';
import {
  loginBodySchema,
  officeSchema,
  refreshTokenBodySchema,
  tokenPairSchema,
} from './schemas/auth';
import { errorSchema } from './schemas/error';
import { messageAnswerSchema, messageBodySchema } from './schemas/message';

const registry = new OpenAPIRegistry();

const accessToken = registry.registerComponent('securitySchemes', 'accessToken', {
  type: 'http',
  scheme: 'bearer',
  bearerFormat: 'JWT',
});

const json = (description: string, schema: z.ZodType) => ({
  description,
  content: { 'application/json': { schema } },
});
const body = (schema: z.ZodType) => ({
  body: { required: true, content: { 'application/json': { schema } } },
});

const serverError = { 500: json('Something went wrong on the server.', errorSchema) };
const bodyErrors = {
  400: json('The body is not valid JSON, or a field is missing or invalid.', errorSchema),
  413: json('The body is too large.', errorSchema),
  ...serverError,
};
const invalidRefreshToken = json(
  'The refresh token is forged, expired, cancelled or already used.',
  errorSchema,
);

const endpoints: RouteConfig[] = [
  {
    method: 'post',
    path: '/auth/login',
    summary: 'Log in with a customer ID and a password',
    request: body(loginBodySchema),
    responses: {
      200: json('A new session.', tokenPairSchema),
      401: json('The customer ID or the password is wrong.', errorSchema),
      ...bodyErrors,
    },
  },
  {
    method: 'post',
    path: '/auth/refresh',
    summary: 'Replace both tokens',
    description:
      'A refresh token works once. Sending a used one again cancels all sessions of the office.',
    request: body(refreshTokenBodySchema),
    responses: {
      200: json('The new tokens.', tokenPairSchema),
      401: invalidRefreshToken,
      ...bodyErrors,
    },
  },
  {
    method: 'post',
    path: '/auth/logout',
    summary: 'End one session',
    description:
      'The access token keeps working until it expires. Sending a used refresh token cancels all sessions of the office.',
    request: body(refreshTokenBodySchema),
    responses: {
      204: { description: 'The session has ended, or had already ended.' },
      401: json('The refresh token is forged or expired.', errorSchema),
      ...bodyErrors,
    },
  },
  {
    method: 'get',
    path: '/auth/me',
    summary: 'The logged-in office',
    security: [{ [accessToken.name]: [] }],
    responses: {
      200: json('The office that the access token belongs to.', officeSchema),
      401: json('The access token is missing or invalid, or the office no longer exists.', errorSchema),
      ...serverError,
    },
  },
  {
    method: 'post',
    path: '/messages',
    tags: ['Messages'],
    summary: 'Send one message and get an answer from the model',
    description: 'Nothing is stored, and the model does not know earlier messages.',
    security: [{ [accessToken.name]: [] }],
    request: body(messageBodySchema),
    responses: {
      200: json('The answer. The request ID finds the logs of this request.', messageAnswerSchema),
      401: json('The access token is missing or invalid.', errorSchema),
      502: json('The model returned an error or an unusable answer.', errorSchema),
      503: json('The model cannot be reached.', errorSchema),
      504: json('The model did not answer in time.', errorSchema),
      ...bodyErrors,
    },
  },
];
endpoints.forEach((endpoint) => registry.registerPath({ tags: ['Login'], ...endpoint }));

/** Uses the same Zod schemas as the validation, so the two cannot drift apart. */
export function createOpenApiDocument() {
  return new OpenApiGeneratorV3(registry.definitions).generateDocument({
    openapi: '3.0.3',
    info: { title: 'SupportAgent API', version: '0.1.0' },
  });
}
