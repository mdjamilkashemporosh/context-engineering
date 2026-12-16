import "dotenv/config";
import express, {
  type NextFunction,
  type Request,
  type Response,
} from "express";
import { z } from "zod";
import { graph } from "./graph.js";
import { closeSession } from "./memory.js";
import { connectRedis } from "./redis.js";
import {
  appendChat,
  appendExchange,
  getChat,
  getSessionRecord,
  listCustomers,
  markSessionClosed,
} from "./stores.js";

const app = express();
app.use(express.json());

app.get("/customers", async (_req, res) => {
  res.set("Cache-Control", "no-store");
  res.json({ customers: await listCustomers() });
});

const ChatBody = z.object({
  customerId: z.string().min(1),
  sessionId: z.string().min(1),
  message: z.string().min(1).max(2000),
  mode: z.enum(["assembled", "baseline"]).default("assembled"), // baseline = for evals
});

app.post("/chat", async (req, res, next) => {
  try {
    const body = ChatBody.parse(req.body);
    const started = Date.now();
    const history = await getChat(body.sessionId);

    const out = await graph.invoke({
      customerId: body.customerId,
      message: body.message,
      history,
      mode: body.mode,
    });

    const result = {
      reply: out.reply,
      intent: out.intent,
      metrics: {
        mode: body.mode,
        contextTokens: out.contextTokens,
        inputTokens: out.usage.input,
        outputTokens: out.usage.output,
        latencyMs: Date.now() - started,
      },
    };

    await appendChat(
      body.sessionId,
      { role: "user", content: body.message },
      { role: "assistant", content: out.reply },
    );
    await appendExchange(body.sessionId, body.customerId, body.mode, {
      message: body.message,
      response: result,
    });

    res.json(result);
  } catch (err) {
    next(err);
  }
});

app.get("/sessions/:sessionId", async (req, res, next) => {
  try {
    const session = await getSessionRecord(req.params.sessionId);
    if (!session) {
      return res
        .status(404)
        .json({ error: "Conversation not found or it has expired." });
    }
    res.set("Cache-Control", "no-store");
    res.json(session);
  } catch (err) {
    next(err);
  }
});

const CloseBody = z.object({ customerId: z.string().min(1) });

// End a conversation: summarize it into a ticket + long-term memory note.
app.post("/sessions/:sessionId/close", async (req, res, next) => {
  try {
    const { customerId } = CloseBody.parse(req.body);
    const summary = await closeSession(req.params.sessionId, customerId);
    if (summary) {
      await markSessionClosed(req.params.sessionId, summary);
    }
    res.json({ summary });
  } catch (err) {
    next(err);
  }
});

app.get("/health", (_req, res) => res.json({ ok: true }));

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof z.ZodError) {
    return res
      .status(400)
      .json({ error: "Invalid request", details: err.flatten() });
  }
  console.error(err);
  res.status(500).json({ error: "Internal server error" });
});

const port = Number(process.env.PORT ?? 3000);
connectRedis().then(() =>
  app.listen(port, () => console.log(`Support agent listening on :${port}`)),
);
