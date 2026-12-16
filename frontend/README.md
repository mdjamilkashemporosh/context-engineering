# Support Studio

Support Studio is the Next.js and Tailwind workspace for the Express support agent. Use it to send messages, compare context modes, inspect response metrics, and close a session to save its summary.

Run the Express backend with its Redis, Ollama, and model configuration, then start the frontend on a different port:

```bash
# From backend/
npm run dev

# From frontend/ in a second terminal
npm run dev -- --port 3001
```

Open [localhost:3001](http://localhost:3001). The frontend forwards support requests to `http://127.0.0.1:3000` by default. If Express runs elsewhere, set `BACKEND_URL` in `frontend/.env.local` and restart the frontend. Choose a customer from Session settings before sending your first message. The picker reads customer names and IDs from the backend’s `GET /customers` endpoint.
