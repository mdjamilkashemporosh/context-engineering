# Security Policy

## Report a vulnerability

Use the repository’s **Security** tab and **Report a vulnerability** if private reporting is available. Otherwise, contact the [repository maintainer](https://github.com/mdjamilkashemporosh) using a private contact method listed on their profile or an existing private channel. Use public issues for ordinary bugs. [GitHub private vulnerability reporting guide](https://docs.github.com/en/code-security/how-tos/report-and-fix-vulnerabilities/report-privately)

Include the affected commit, the affected component, the potential impact, and enough detail to reproduce the issue with fictional data. Redact credentials, customer records, and session identifiers before sharing logs or screenshots. Keep vulnerability details private while maintainers assess the report.

## Scope

Report issues against the current `main` branch. Include the version and dependency details if an older commit is relevant to the report.

## Local development and data handling

Support Studio is a local development demo. Its API accepts customer and session IDs without authentication or ownership checks. Keep the frontend, API, Redis, and Ollama on a trusted development network and use the included fictional data.

- Keep `DEEPSEEK_API_KEY` in `backend/.env`. Rotate exposed credentials through the provider and share sanitized logs during triage.
- Model requests send messages and selected context to DeepSeek. Session closing sends the active transcript for summarization.
- Evaluation reports contain questions, replies, and optional review notes. Generated reports are ignored by Git. Treat any report created from private data as sensitive.
- Use a disposable Redis instance for `npm run seed`, which replaces the application's fixture keys and help article index.
