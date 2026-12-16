# Support Studio backend

The TypeScript Express API runs the LangGraph support workflow, retrieves customer and help article context, stores sessions in Redis, and exposes the evaluation runner.

## Table of contents

- [Setup](#setup)
- [Environment variables](#environment-variables)
- [API routes](#api-routes)
- [Context and storage](#context-and-storage)
- [Evaluation](#evaluation)
- [Commands](#commands)
- [Troubleshooting](#troubleshooting)

## Setup

1. Use Node.js 24 and npm. Start a dedicated Redis instance with search and vector indexing enabled. With Docker, one local option is:

   ```sh
   docker run -d --name support-studio-redis -p 127.0.0.1:6379:6379 redis:8.4
   ```

   Redis 8 includes vector search. [Redis documentation](https://redis.io/docs/latest/develop/ai/redisvl/0.25.1/user_guide/installation/)

2. Start Ollama and pull the embedding model:

   ```sh
   ollama pull nomic-embed-text
   ```

3. Create `backend/.env` and set `DEEPSEEK_API_KEY` to your key. Add any overrides from the table below.
4. From `backend/`, install dependencies, seed the disposable database, and start the API:

   ```sh
   npm ci
   npm run seed
   npm run dev
   ```

   Seeding deletes existing `account:*`, `tickets:*`, and `memory:*` keys in the configured database and rebuilds the `help_articles` index. It loads 12 fictional accounts, 26 tickets, 12 memory notes, and 14 help articles.

5. Confirm the API responds:

   ```sh
   curl -fsS http://127.0.0.1:3000/health
   ```

   The health endpoint confirms that Express is responding. Use a chat request to check the full Redis, Ollama, and DeepSeek flow.

## Environment variables

| Variable | Default | Purpose |
| --- | --- | --- |
| `DEEPSEEK_API_KEY` | Required for model requests | Key used for intent classification, reply generation, and session summaries. |
| `DEEPSEEK_FAST_MODEL` | `deepseek-flash` | Model for intent classification and session summaries. |
| `DEEPSEEK_REPLY_MODEL` | `deepseek-flash` | Model for customer-facing replies. |
| `REDIS_URL` | `redis://localhost:6379` | Redis connection URL. |
| `OLLAMA_BASE_URL` | `http://localhost:11434` | Ollama API URL. |
| `OLLAMA_EMBED_MODEL` | `nomic-embed-text` | Model used to embed help articles and search queries. |
| `PORT` | `3000` | Express listen port. |
| `EVAL_BACKEND_URL` | `http://127.0.0.1:<PORT>` | Override for the eval runner's API URL. |

The model defaults are values from the code. Set the model variables to IDs available to your DeepSeek account if the defaults are rejected.

## API routes

| Method and route | Purpose |
| --- | --- |
| `GET /health` | Return `{ "ok": true }` while Express is serving requests. |
| `GET /customers` | List customer IDs and names for the workspace picker. |
| `POST /chat` | Take `customerId`, `sessionId`, `message`, and optional `mode`. Return the reply, intent, and metrics. |
| `GET /sessions/:sessionId` | Retrieve a saved conversation and any close summary. An unknown or expired session returns `404`. |
| `POST /sessions/:sessionId/close` | Take `customerId` and summarize the session into a ticket and memory note. Return `summary: null` when there is no active transcript. |

Example using the seeded account for Aisha Rahman. Use a new session ID for a fresh run.

```sh
curl -fsS http://127.0.0.1:3000/chat \
  -H 'Content-Type: application/json' \
  -d '{"customerId":"cust_1","sessionId":"local-example-1","message":"Is invoice INV-1042 paid?","mode":"assembled"}'
```

The default chat mode is `assembled`. The `message` field accepts 1–2,000 characters. The API reports an approximate `contextTokens` count, provider-reported `inputTokens` and `outputTokens` when available, and `latencyMs` through reply generation. The token counters describe the reply model call. The latency includes initial history lookup, retrieval, and model calls, before the reply is written to Redis.

## Context and storage

- [`src/graph.ts`](src/graph.ts) classifies intent, retrieves context in parallel, assembles the prompt, and invokes the reply model.
- [`src/context.ts`](src/context.ts) formats context and applies per-section budgets for assembled mode. Token estimates use roughly four characters per token.
- [`src/stores.ts`](src/stores.ts) stores structured accounts, ticket history, notes, chat turns, and session records. Active transcripts expire after 24 hours of inactivity. Session records expire seven days after their last write.
- [`src/memory.ts`](src/memory.ts) summarizes the active conversation when it is closed, writes a ticket and note, and clears the active transcript.
- [`src/vectorstore.ts`](src/vectorstore.ts) uses Ollama for embeddings and Redis for similarity search. Reseed the dedicated database after changing the embedding model to rebuild the index.

Use fictional data on a trusted local setup. The API has no authentication, and DeepSeek receives message and context data during model calls. [Security policy](../SECURITY.md)

## Evaluation

Run `npm run eval` with the seeded backend running. Results are written to `eval/results/`, which Git ignores. Open the report in the frontend’s **Evaluation** page or grade it by hand and summarize it with the CLI. [Evaluation guide](eval/README.md)

## Commands

| Command | Purpose |
| --- | --- |
| `npm ci` | Install the locked dependencies. |
| `npm run dev` | Start the API in watch mode. |
| `npm start` | Start the API from TypeScript without watch mode. |
| `npm run build` | Compile TypeScript into `dist/`. |
| `npm run seed` | Replace the local fixture data and rebuild the article index. |
| `npm run eval` | Run all cases through both modes against a running API. |

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Redis is unreachable or `FT.CREATE` is unknown | Verify `REDIS_URL`, that Redis is running, and that the server supports vector search. |
| Seeding or retrieval fails on embeddings | Verify Ollama is running at `OLLAMA_BASE_URL` and has `OLLAMA_EMBED_MODEL` installed. |
| Chat fails even though `/health` succeeds | Check the backend terminal for model or retrieval errors. Verify the DeepSeek key, model IDs, and seeded index. |
| Eval reports missing fixture customers | Run the eval against the API that points to the seeded development database. |
