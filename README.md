# support-agent
AI technical support agent for office printers

## Requirements
Node.js 22.9 or later.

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

If a setting is missing or invalid, the server does not start and the log names the setting.

## Run
- `npm run dev`: run from the source and restart on every change
- `npm run build`, then `npm start`: compile to `dist` and run the result

There are no endpoints yet, so every address returns a 404 error in JSON.
Every response has an `X-Request-Id` header. The same ID is on every log line of that request.

## Test
- `npm test`: all tests
- `npm run typecheck`: check types without building
