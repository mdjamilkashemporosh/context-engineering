# Context Engineering · Support Studio

Support Studio is a local AI support workbench for testing how prompt context affects answer quality, token usage, and latency. It uses fictional customers, tickets, invoices, and help articles so you can compare two context strategies against the same support questions.

## Table of contents

- [What you can do](#what-you-can-do)
- [Demo](#demo)
- [Quick start](#quick-start)
- [How it works](#how-it-works)
- [Evaluate answers](#evaluate-answers)
- [Project guides](#project-guides)
- [Contributing](#contributing)
- [License](#license)

## What you can do

- Chat as a seeded customer and inspect the detected intent, token usage, and response latency.
- Compare **assembled** context, which selects and budgets relevant information, with **baseline** context, which gives the model a broader set of records and articles.
- Close a conversation to generate a ticket and a short memory note for future conversations.
- Import an evaluation report, compare both replies, grade them against the same checklist, and download the reviewed report.

## Demo

<img width="1545" height="884" alt="image" src="https://github.com/user-attachments/assets/62361a86-e561-4c5d-b18d-fcfb36536754" />
<img width="1545" height="884" alt="image" src="https://github.com/user-attachments/assets/22fafe48-5764-4bd8-8895-f4b631677099" />
<img width="1545" height="884" alt="image" src="https://github.com/user-attachments/assets/ba4c396c-3c8b-44a2-b7f5-1c38197f90ce" />

## Quick start

Use Node.js 24, npm, Redis with vector search, a running Ollama instance, and a DeepSeek API key. Follow the [backend setup guide](backend/README.md#setup) to start the local services and create `backend/.env`. Use a disposable Redis instance because seeding replaces the application's account, ticket, memory, and help article data.

From the repository root, install dependencies and start the API:

```sh
cd backend
npm ci
npm run seed
npm run dev
```

From the repository root in a second terminal, start the UI:

```sh
cd frontend
npm ci
npm run dev -- --port 3001
```

Open [Support Studio](http://localhost:3001), select a customer in **Session settings**, and send a message. For a first comparison, ask “Do I still owe anything for invoice INV-1042?” as Aisha Rahman in two fresh conversations, one per mode.

## How it works

```mermaid
flowchart LR
    UI[Next.js workspace] --> API[Express API]
    API --> Graph[LangGraph workflow]
    Graph --> Redis[(Redis records and vector search)]
    Graph --> Ollama[Ollama query embeddings]
    Graph --> Model[DeepSeek classification and replies]
```

The graph classifies the incoming message, then loads the account, tickets, help articles, and customer memories in parallel. Both modes use the same reply model. The assembled mode filters records and applies an approximate per-section token budget. The baseline mode includes more records and the full account object. Both include up to six recent conversation turns.

### Support graph pipeline

```mermaid
flowchart TD
    START([START]) --> A["classify()<br/>Detect customer intent"]

    A --> B["loadAccount()<br/>Customer information"]
    A --> C["loadTickets()<br/>Previous support tickets"]
    A --> D["loadMemory()<br/>Long-term memory"]
    A --> E["retrieveArticles()<br/>Semantic search / RAG"]

    B --> F["assemble()<br/>Filter, organize and optimize context"]
    C --> F
    D --> F
    E --> F

    F --> G["generate()<br/>Context + Chat History + Question"]
    G --> H["LLM Response + Token Usage"]
    H --> END([END])

    style A fill:#EDE9FE,stroke:#8B5CF6,color:#333
    style F fill:#DCFCE7,stroke:#16A34A,color:#333
    style G fill:#DBEAFE,stroke:#2563EB,color:#333
```

1. **`classify()`** detects the customer's intent (billing, technical, account, shipping, or general) so later steps can prioritize the most relevant context.
2. **`loadAccount()`**, **`loadTickets()`**, **`loadMemory()`**, and **`retrieveArticles()`** run in parallel. They fetch the customer account, recent support tickets, long-term memory notes, and semantically similar help articles via vector search.
3. **`assemble()`** filters and orders the retrieved data, then fits it into the configured per-section token budgets to build the final context prompt.
4. **`generate()`** combines the assembled context, recent chat history, and the customer's question, then calls the reply model.
5. The graph returns the **LLM response** together with token usage and latency metrics for the workspace.

## Evaluate answers

With the seeded API running, run `npm run eval` from `backend/`. The runner sends the same 12 questions to both modes using fresh sessions and saves the replies, metrics, and grading criteria in `backend/eval/results/`.

Open **Evaluation** in the UI and import the report. Grade both replies against the checklist before comparing pass rates. Compare quality with input tokens and latency to see whether assembled context improves answers, reduces prompt size, or does both. [Evaluation guide](backend/eval/README.md)

## Project guides

| Guide                                | Covers                                                                            |
| ------------------------------------ | --------------------------------------------------------------------------------- |
| [Frontend](frontend/README.md)       | Start the workspace, use chat and Evaluation, and check the frontend build.       |
| [Backend](backend/README.md)         | Configure local services, seed data, run the API, and inspect routes and metrics. |
| [Evaluation](backend/eval/README.md) | Run the benchmark, grade answers, and interpret the results.                      |
| [Security](SECURITY.md)              | Report a vulnerability privately and understand the local development boundary.   |

## Contributing

See the [contribution guide](CONTRIBUTING.md) for development checks and pull requests. The [code of conduct](CODE_OF_CONDUCT.md) applies to project discussions and contributions.

## License

This project is licensed under the [MIT License](LICENSE).
