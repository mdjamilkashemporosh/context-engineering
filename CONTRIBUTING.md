# Contributing to Support Studio

## Get started

Follow the [quick start](README.md#quick-start) and use the fictional accounts in the local seed data. The [frontend guide](frontend/README.md) and [backend guide](backend/README.md) describe the commands and configuration for each application.

## Propose a change

- Use a GitHub issue for bugs and feature ideas. For a bug, include the expected behavior, the observed behavior, and the steps to reproduce it with fictional data.
- Open a pull request with a focused diff and a description of the behavior that changed. Include the checks you ran and, for UI changes, a screenshot when it helps reviewers assess the change.
- Include changes to both the package manifest and its lockfile when changing dependencies. Keep credentials, private data, and generated reports out of commits.
- Use the [security policy](SECURITY.md) for vulnerabilities and follow the [code of conduct](CODE_OF_CONDUCT.md) in project spaces.

## Checks before opening a pull request

| Area | Run from the repository root |
| --- | --- |
| Backend TypeScript | `npm --prefix backend run build` |
| Frontend lint | `npm --prefix frontend run lint` |
| Frontend build | `npm --prefix frontend run build` |

For changes to the context workflow, run the [evaluation](backend/eval/README.md) on a seeded development instance. Record the model settings, number of graded pairs, answer quality, and token usage so reviewers can interpret any reported improvement.
