# Support answer evaluation

This evaluation compares the baseline and assembled context modes on 12 seeded support questions. The cases cover account and billing facts, help articles, ticket history, and questions for which the agent needs to acknowledge missing information.

## Table of contents

- [Run the evaluation](#run-the-evaluation)
- [Grade the answers](#grade-the-answers)
- [Interpret the summary](#interpret-the-summary)

## Run the evaluation

From `backend/`, install dependencies and configure the backend to use a **disposable Redis instance with vector search**, a running Ollama with `nomic-embed-text` installed (or the configured embedding model), and a DeepSeek API key. The seed command replaces the Redis account, ticket, memory, and help article data. Use the same seeded instance for both modes.

```sh
npm run seed
npm start
```

In another terminal, from `backend/`:

```sh
npm run eval
```

The runner calls the backend on `127.0.0.1` using `PORT` or port `3000` by default. Set `EVAL_BACKEND_URL` to a different backend URL if needed. Each case sends one request per mode with a fresh session ID. The runner does not close sessions, so the benchmark replies do not create new tickets or long-term memory. The run uses the configured model provider.

## Grade the answers

Open the generated JSON file in `eval/results/` or import it in the frontend’s **Evaluation** page. For each successful reply, mark it **Pass** if it meets every item in that case's rubric and stays consistent with the seeded facts. Otherwise mark it **Fail** and explain the missed requirement or unsupported claim in the notes. Use the full reply and accept equivalent wording.

If editing the JSON directly, set `grade` to `"pass"`, `"fail"`, or `null` for unreviewed replies. The browser’s **Download report** action exports the same format. To summarize either file, run the following from `backend/` with the path to your report:

```sh
npm run eval -- --summarize eval/results/YOUR_REPORT.json
```

## Interpret the summary

The summary compares pass counts on pairs where both answers have been graded. It averages approximate context tokens and backend latency over successful pairs, and averages input tokens where both responses include usage. The JSON also retains per-reply output tokens, intent, and any request errors. Compare pass counts and token usage together to see whether assembled mode changes quality, efficiency, or both.
