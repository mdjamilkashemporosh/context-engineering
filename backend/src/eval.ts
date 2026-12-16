import "dotenv/config";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";

const Mode = z.enum(["baseline", "assembled"]);
type Mode = z.infer<typeof Mode>;

const Case = z.object({
  id: z.string().min(1),
  customerId: z.string().min(1),
  question: z.string().min(1).max(2000),
  rubric: z.array(z.string().min(1)).min(1),
});

const ChatResponse = z.object({
  reply: z.string().trim().min(1),
  intent: z.string(),
  metrics: z.object({
    mode: Mode,
    contextTokens: z.number().nonnegative(),
    inputTokens: z.number().nonnegative(),
    outputTokens: z.number().nonnegative(),
    latencyMs: z.number().nonnegative(),
  }),
});

const Run = z.discriminatedUnion("status", [
  z.object({
    status: z.literal("ok"),
    response: ChatResponse,
    grade: z.enum(["pass", "fail"]).nullable(),
    notes: z.string(),
  }),
  z.object({ status: z.literal("error"), error: z.string() }),
]);
type Run = z.infer<typeof Run>;

const Result = Case.extend({ baseline: Run, assembled: Run });
type Result = z.infer<typeof Result>;

const Report = z.object({
  startedAt: z.string(),
  backendUrl: z.string(),
  cases: z.array(Result).min(1),
});

const REQUEST_TIMEOUT_MS = 90_000;

async function readJson(path: string): Promise<unknown> {
  return JSON.parse(await readFile(path, "utf8"));
}

async function apiJson(url: string, init?: RequestInit): Promise<unknown> {
  const response = await fetch(url, {
    ...init,
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} ${response.statusText}`.trim());
  }
  return response.json();
}

async function evaluate(
  backendUrl: string,
  scenario: z.infer<typeof Case>,
  mode: Mode,
): Promise<Run> {
  try {
    const response = ChatResponse.parse(
      await apiJson(`${backendUrl}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerId: scenario.customerId,
          sessionId: `eval-${randomUUID()}`,
          message: scenario.question,
          mode,
        }),
      }),
    );
    if (response.metrics.mode !== mode) {
      throw new Error(`Backend returned ${response.metrics.mode} for ${mode}`);
    }
    return { status: "ok", response, grade: null, notes: "" };
  } catch (error) {
    return { status: "error", error: String(error) };
  }
}

function successfulPair(result: Result) {
  const { baseline, assembled } = result;
  if (baseline.status === "ok" && assembled.status === "ok") {
    return [{ baseline, assembled }];
  }
  return [];
}

function mean(values: number[]): string {
  if (values.length === 0) return "—";
  return (values.reduce((sum, value) => sum + value, 0) / values.length).toFixed(1);
}

function summarize(results: Result[]) {
  const pairs = results.flatMap(successfulPair);
  const graded = pairs.filter(
    ({ baseline, assembled }) => baseline.grade !== null && assembled.grade !== null,
  );
  // The chat API reports zero input tokens when provider usage is unavailable.
  const withInputUsage = pairs.filter(
    ({ baseline, assembled }) =>
      baseline.response.metrics.inputTokens > 0 &&
      assembled.response.metrics.inputTokens > 0,
  );
  console.log(`${pairs.length}/${results.length} successful pairs, ${graded.length} fully graded.`);
  console.table(
    Mode.options.map((mode) => ({
      mode,
      passed: graded.length
        ? `${graded.filter((pair) => pair[mode].grade === "pass").length}/${graded.length}`
        : "—",
      meanContextTokens: mean(pairs.map((pair) => pair[mode].response.metrics.contextTokens)),
      meanInputTokens: mean(withInputUsage.map((pair) => pair[mode].response.metrics.inputTokens)),
      meanLatencyMs: mean(pairs.map((pair) => pair[mode].response.metrics.latencyMs)),
    })),
  );
  if (withInputUsage.length < pairs.length) {
    console.log(`Input token averages use ${withInputUsage.length}/${pairs.length} successful pairs with usage from both modes.`);
  }
  if (pairs.length < results.length) process.exitCode = 1;
}

async function run() {
  const startedAt = new Date().toISOString();
  const backendUrl = (
    process.env.EVAL_BACKEND_URL || `http://127.0.0.1:${process.env.PORT || 3000}`
  ).replace(/\/+$/, "");
  const scenarios = z.array(Case).min(1).parse(await readJson("eval/cases.json"));

  const { customers } = z.object({ customers: z.array(z.object({ id: z.string() })) })
    .parse(await apiJson(`${backendUrl}/customers`));
  const customerIds = new Set(customers.map(({ id }) => id));
  const missing = [...new Set(scenarios.map(({ customerId }) => customerId))]
    .filter((id) => !customerIds.has(id));
  if (missing.length) {
    throw new Error(`Missing fixture customers: ${missing.join(", ")}. Load the seed data into a disposable Redis instance before running the eval.`);
  }

  const cases: Result[] = [];
  for (const [index, scenario] of scenarios.entries()) {
    console.log(`[${index + 1}/${scenarios.length}] ${scenario.id}`);
    // Alternate the first mode to reduce bias from warm-up and caching.
    const [first, second] = index % 2 === 0
      ? (["baseline", "assembled"] as const)
      : (["assembled", "baseline"] as const);
    const firstRun = await evaluate(backendUrl, scenario, first);
    const secondRun = await evaluate(backendUrl, scenario, second);
    cases.push({
      ...scenario,
      baseline: first === "baseline" ? firstRun : secondRun,
      assembled: first === "assembled" ? firstRun : secondRun,
    });
  }

  const directory = join("eval", "results");
  await mkdir(directory, { recursive: true });
  const path = join(directory, `${startedAt.replace(/:/g, "-")}-${randomUUID()}.json`);
  const report: z.infer<typeof Report> = { startedAt, backendUrl, cases };
  await writeFile(path, `${JSON.stringify(report, null, 2)}\n`, { flag: "wx" });
  console.log(`Report saved to ${path}`);
  summarize(cases);
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length === 0) {
    await run();
    return;
  }
  if (args.length === 2 && args[0] === "--summarize") {
    const report = Report.parse(await readJson(args[1]));
    summarize(report.cases);
    return;
  }
  throw new Error("Usage: npm run eval [-- --summarize <report.json>]");
}

main().catch((error: unknown) => {
  console.error("Evaluation failed:", error);
  process.exitCode = 1;
});
