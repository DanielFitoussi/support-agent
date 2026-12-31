# support-agent
AI technical support agent for office printers

## Requirements
- Node.js 22.9 or later
- MongoDB, running locally

## Install
```
npm install
```

## Settings
Copy `.env.example` to `.env` and adjust it. Never commit `.env`.

| Setting | Required | Default | Values |
|---|---|---|---|
| `NODE_ENV` | yes | | `development`, `test`, `production` |
| `PORT` | no | `3000` | 0 to 65535. 0 picks any free port |
| `LOG_LEVEL` | no | `info` | `fatal`, `error`, `warn`, `info`, `debug`, `trace`, `silent` |
| `MONGODB_URI` | yes | | A MongoDB connection string with a database name |
| `JWT_ACCESS_SECRET` | yes | | At least 32 characters |
| `JWT_REFRESH_SECRET` | yes | | At least 32 characters, different from the other secret |
| `ACCESS_TOKEN_TTL_SECONDS` | no | `900` (15 minutes) | Seconds, up to one year |
| `REFRESH_TOKEN_TTL_SECONDS` | no | `604800` (7 days) | Seconds, up to one year |
| `SEED_SMALL_OFFICE_PASSWORD` | only for the seed | | 1 to 72 bytes |
| `SEED_LARGE_OFFICE_PASSWORD` | only for the seed | | 1 to 72 bytes |

Create each secret with:
```
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

If a setting is missing or invalid, the server does not start and the log names the setting.
It also does not start when the database does not answer.

## Sample offices
`npm run seed` creates two offices: `C-1001` (small) and `C-1002` (large). There is no registration.
Running it again resets their names, sizes and passwords. If a password changes, the sessions of that office end.

## Run
- `npm run dev`: run from the source and restart on every change
- `npm run build`, then `npm start`: compile to `dist` and run the result

Every response has an `X-Request-Id` header. The same ID is on every log line of that request.

## Endpoints
The Swagger page at `/docs` describes every endpoint, and `/openapi.json` is the same document as JSON.
To try a protected endpoint, log in there, press Authorize and paste the access token.

| Endpoint | Purpose |
|---|---|
| `POST /auth/login` | Customer ID and password in, access token and refresh token out |
| `POST /auth/refresh` | Replaces both tokens. Each refresh token works once |
| `POST /auth/logout` | Ends one session |
| `GET /auth/me` | The logged-in office. Needs `Authorization: Bearer <access token>` |

- If a used refresh token is sent again, all sessions of that office end. This includes two refreshes at the same moment, so a client must send only one at a time.
- An access token works until it expires, also after logout.

## Test
- `npm test`: all tests. They need MongoDB, but no `.env`. Use this command and not `npx jest`, because the MongoDB driver needs a Node.js flag that it sets
- `npm run typecheck`: check types without building

Tests use databases such as `support_agent_1_test` and delete them at the end. To use another server, set `TEST_MONGODB_URI`. The tests refuse a database whose name does not end with `_test`.
