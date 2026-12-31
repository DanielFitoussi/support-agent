import type { Router } from 'express';
import request from 'supertest';
import { loadConfig } from '../src/config';
import { createRoutes } from '../src/routes';
import { createTestApp } from './helpers/auth';
import { validSettings } from './helpers/settings';

const { app } = createTestApp();

/** Reads the real routes from Express, so a new route without documentation fails here. */
function listRoutes(router: Router): string[] {
  return router.stack.flatMap((layer) => {
    if (layer.route) {
      const { path, stack } = layer.route;
      return stack.map(({ method }) => `${method} ${path}`);
    }
    const nested = layer.handle as unknown as Partial<Router>;
    return nested.stack ? listRoutes(nested as Router) : [];
  });
}

async function readDocument() {
  const response = await request(app).get('/openapi.json');
  expect(response.status).toBe(200);
  return response.body;
}

describe('OpenAPI document', () => {
  it('describes exactly the routes that exist', async () => {
    const { paths } = await readDocument();
    const documented = Object.entries<object>(paths).flatMap(([path, operations]) =>
      Object.keys(operations).map((method) => `${method} ${path}`),
    );
    const existing = new Set(listRoutes(createRoutes(loadConfig(validSettings))));
    existing.delete('get /openapi.json');

    expect(existing.size).toBeGreaterThanOrEqual(4);
    expect(documented.sort()).toEqual([...existing].sort());
  });

  it.each([
    ['post', '/auth/login', ['200', '400', '401', '413', '500']],
    ['post', '/auth/refresh', ['200', '400', '401', '413', '500']],
    ['post', '/auth/logout', ['204', '400', '401', '413', '500']],
    ['get', '/auth/me', ['200', '401', '500']],
    ['post', '/messages', ['200', '400', '401', '413', '500', '502', '503', '504']],
  ])('lists the responses of %s %s', async (method, path, statuses) => {
    const { responses } = (await readDocument()).paths[path][method];
    expect(Object.keys(responses).sort()).toEqual(statuses);
    for (const status of statuses.filter((value) => Number(value) >= 400)) {
      expect(responses[status].content['application/json'].schema).toEqual({
        $ref: '#/components/schemas/Error',
      });
    }
  });

  it('takes the request and response fields from the Zod schemas', async () => {
    const { schemas } = (await readDocument()).components;
    expect(schemas.LoginBody).toMatchObject({
      required: ['customerId', 'password'],
      properties: { customerId: { type: 'string', maxLength: 50 }, password: { type: 'string' } },
    });
    expect(schemas.MessageBody.properties.message).toMatchObject({ minLength: 1, maxLength: 4000 });
    expect(schemas.Office.properties.size.enum).toEqual(['small', 'large']);
  });

  it('asks for the access token only on the protected endpoints', async () => {
    const { paths, components } = await readDocument();
    expect(components.securitySchemes.accessToken).toMatchObject({ type: 'http', scheme: 'bearer' });
    expect(paths['/auth/me'].get.security).toEqual([{ accessToken: [] }]);
    expect(paths['/messages'].post.security).toEqual([{ accessToken: [] }]);
    expect(paths['/auth/login'].post.security).toBeUndefined();
  });
});

describe('Swagger page', () => {
  it('loads with its script and the document', async () => {
    const page = await request(app).get('/docs').redirects(1);
    expect(page.status).toBe(200);
    expect(page.text).toContain('id="swagger-ui"');

    const script = await request(app).get('/docs/swagger-ui-bundle.js');
    expect(script.status).toBe(200);
    const setup = await request(app).get('/docs/swagger-ui-init.js');
    expect(setup.text).toContain('/auth/login');
  });
});
