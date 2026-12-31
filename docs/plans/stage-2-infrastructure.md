# Stage 2: infrastructure and tracing

Status: approved on 2026-12-31.

**Goal:** a small server. A customer office logs in, sends a message and gets a real answer from the model. The whole path is visible in Phoenix.

**Not in this stage:** agents, knowledge search, printers, user interface, deployment.

## Request flow
1. The office logs in with a customer ID and a password, and receives tokens.
2. It sends a message with the access token.
3. The server identifies the office from the token. The request gets an ID, which is also the trace ID.
4. The LLM client sends the message to the configured model.
5. The answer returns with the request ID. The ID finds the logs and the trace.

## Tasks (one branch and one pull request each)

### Task 1: documents
- [x] `CLAUDE.md`
- [x] `docs/decisions.md` skeleton and this plan

### Task 2: server skeleton
- [ ] Express app separated from the listening server, port 3000 by default
- [ ] Settings checked at startup. A missing one stops the server and is named. Add `.env.example`
- [ ] JSON logs with Pino, with the request ID on every line
- [ ] Central error handling
- [ ] `npm test` runs everything

### Task 3: database, login and Swagger
- [ ] Local MongoDB, and a separate test database
- [ ] A seed command creates two sample offices. There is no registration
- [ ] Login, refresh and logout. Short access token, single-use refresh token stored in the database
- [ ] Only a hash of the password is stored
- [ ] Swagger page for every endpoint

### Task 4: model connection
- [ ] One LLM client interface, an OpenAI-compatible implementation and a mock for tests
- [ ] Base URL, model name, API key and timeout are settings
- [ ] One temporary message endpoint, for logged-in offices only. The agent replaces its logic in stage 5
- [ ] A clear error when the model is down or slow

### Task 5: tracing
- [ ] Phoenix installed locally, with a price set for the model
- [ ] OpenTelemetry traces sent to Phoenix
- [ ] Every model call shows model name, time, tokens and estimated cost
- [ ] Token prices are settings, with their source and date. Reports say "estimated cost"
- [ ] No passwords, tokens or keys in logs or traces
- [ ] The server keeps working when Phoenix is down

## Test cases
| Case | Expected result |
|---|---|
| A setting is missing | The server does not start and names the setting |
| Wrong password | Rejected, without revealing whether the customer ID exists |
| Message without login | Rejected, and the model is not called |
| A used refresh token is sent again | Rejected, and all sessions of that office are cancelled |
| Another office's ID inside the message | Ignored. The office comes only from the login |
| Model is slow or down | A clear error within the timeout |
| Model changed in the settings | The request uses the new model, with no code change |
| Search for secrets in logs and traces | Nothing is found |

All of these run without a real model. One manual check at the end uses the real model and Phoenix.

## Technical choices
- OpenAI-compatible API: Ollama and many providers support it. It cannot set the context size, so an Ollama model variant with a fixed size will be created.
- TypeScript stays on version 6, because ts-jest does not support version 7 yet.
- Phoenix shows the traces. It runs locally with Python, without Docker or a cloud account. The server sends standard OpenTelemetry data, so another tool can replace it with small changes.

## Done when
- A real model call is visible in Phoenix with time, tokens and cost.
- All tests pass without a real model.
- The mandatory requirements table for this stage was reviewed and approved.
