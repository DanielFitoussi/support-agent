# support-agent
AI technical support agent for office printers

## Requirements
- Node.js 22.9 or later
- MongoDB, running locally
- [Ollama](https://ollama.com), or another provider with an OpenAI-compatible API. The tests do not need it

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
| `LLM_BASE_URL` | yes | | The `http` or `https` address of an OpenAI-compatible API, without a user name, password or query |
| `LLM_MODEL` | yes | | The model name at that provider |
| `LLM_API_KEY` | no | | Ollama does not need one |
| `LLM_TIMEOUT_SECONDS` | no | `120` | 1 to 280, for the whole call |
| `LLM_MAX_OUTPUT_TOKENS` | no | `2048` | Up to 1000000. Reasoning tokens count too, and an answer that reaches the limit is an error |
| `LLM_TEMPERATURE` | no | not sent | 0 to 2 |
| `LLM_REASONING_EFFORT` | no | not sent | For example `low`. The names depend on the model |
| `SEED_SMALL_OFFICE_PASSWORD` | only for the seed | | 1 to 72 bytes |
| `SEED_LARGE_OFFICE_PASSWORD` | only for the seed | | 1 to 72 bytes |

Create each secret with:
```
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

If a setting is missing or invalid, the server does not start and the log names the setting.
It also does not start when the database does not answer. It does start when the model is down.

## Model
The OpenAI-compatible API cannot set the context size, so `ollama/Modelfile` creates a variant of `gpt-oss:20b` with 16384 tokens:
```
ollama create support-agent-gpt-oss -f ollama/Modelfile
```
To use another model or provider, change only the settings. If the model rejects `LLM_TEMPERATURE` or `LLM_REASONING_EFFORT`, remove them.

## Sample offices
`npm run seed` creates two offices: `C-1001` (small) and `C-1002` (large). There is no registration.
Running it again resets their names, sizes and passwords. If a password changes, the sessions of that office end.

## Run
- `npm run dev`: run from the source and restart on every change
- `npm run build`, then `npm start`: compile to `dist` and run the result

Every response has an `X-Request-Id` header. The same ID is on every log line of that request.
Each request ends with one line: `request finished`, or `request aborted` if the connection was cut before the answer was sent.

## Endpoints
The Swagger page at `/docs` describes every endpoint, and `/openapi.json` is the same document as JSON.
To try a protected endpoint, log in there, press Authorize and paste the access token.

| Endpoint | Purpose |
|---|---|
| `POST /auth/login` | Customer ID and password in, access token and refresh token out |
| `POST /auth/refresh` | Replaces both tokens. Each refresh token works once |
| `POST /auth/logout` | Ends one session |
| `GET /auth/me` | The logged-in office. Needs `Authorization: Bearer <access token>` |
| `POST /messages` | One message of up to 4000 characters in, the answer of the model and the request ID out. Needs the access token |

- If a used refresh token is sent again, all sessions of that office end. This includes two refreshes at the same moment, so a client must send only one at a time.
- An access token works until it expires, also after logout.

`POST /messages` is temporary: nothing is stored, and the model does not know earlier messages. When the model fails:

| Status | Code | Meaning |
|---|---|---|
| 504 | `MODEL_TIMEOUT` | It did not answer in time |
| 503 | `MODEL_UNREACHABLE` | It cannot be reached |
| 502 | `MODEL_BAD_RESPONSE` | It returned an error, or an empty, cut or invalid answer |

The log line `model call failed` has the reason. Messages and answers are never logged.

## Test
- `npm test`: all tests. They need MongoDB, but no `.env`. Use this command and not `npx jest`, because the MongoDB driver needs a Node.js flag that it sets
- `npm run typecheck`: check types without building

Tests use databases such as `support_agent_1_test` and delete them at the end. To use another server, set `TEST_MONGODB_URI`. The tests refuse a database whose name does not end with `_test`.
