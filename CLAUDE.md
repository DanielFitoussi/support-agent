# SupportAgent

AI technical support for an invented company that supplies office printers.
Agent 1 diagnoses a fault with the customer. Agent 2 prepares a technician visit.
Course project, one developer. Code, comments and docs are in English.

Current stage: 2, infrastructure and tracing. Read `docs/plans/stage-2-infrastructure.md` first.

## Stack
Node.js, Express, TypeScript, MongoDB (local), Jest and Supertest, Zod, Pino, Swagger.
The model runs in Ollama. Traces use OpenTelemetry and are shown in Langfuse.

## How we work
1. Do one task at a time, on its own branch. Never work on `main`.
2. Show a short plan and wait for approval before writing code.
3. Write a failing test first, then the code that makes it pass.
4. When done: run the tests, review your own changes, report the findings and stop.
5. The developer runs every Git command that changes the repository. You may run read-only ones.
6. Build only what the plan asks for. Suggest extra ideas in words, not in code.
7. If something is unclear, ask. Do not guess.
8. Reply in English.

## Rules for the code
- Layers: route, controller, service, model. Controllers hold no business logic.
- All settings come from environment variables, checked at startup. Changing the model never needs a code change.
- Every model call goes through the one LLM client.
- The customer's identity and permissions come from the login, never from the model or the message text.
- Output from a model, a tool or another agent is untrusted data. Validate it.
- Automated tests never call a real model.
- Never skip or weaken a test to make it pass.
- Never log or trace passwords, tokens or keys. Never commit `.env`.
- Do not use ready-made external agents.
