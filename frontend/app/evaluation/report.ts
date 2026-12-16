export const modes = ["baseline", "assembled"] as const;
export type Mode = (typeof modes)[number];
export type Grade = "pass" | "fail" | null;

const metricKeys = ["contextTokens", "inputTokens", "outputTokens", "latencyMs"] as const;

export type SuccessfulRun = {
  status: "ok";
  response: {
    reply: string;
    intent: string;
    metrics: Record<(typeof metricKeys)[number], number> & { mode: Mode };
  };
  grade: Grade;
  notes: string;
};

export type Run = SuccessfulRun | { status: "error"; error: string };

export type EvaluationCase = {
  id: string;
  customerId: string;
  question: string;
  rubric: string[];
} & Record<Mode, Run>;

export type Report = {
  startedAt: string;
  backendUrl: string;
  cases: EvaluationCase[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasText(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isGrade(value: unknown): value is Grade {
  return value === null || value === "pass" || value === "fail";
}

function isRun(value: unknown, mode: Mode): value is Run {
  if (!isRecord(value)) return false;
  if (value.status === "error") return typeof value.error === "string";

  if (value.status !== "ok" || !isGrade(value.grade) || typeof value.notes !== "string") {
    return false;
  }
  const { response } = value;
  if (!isRecord(response) || !hasText(response.reply) || typeof response.intent !== "string") {
    return false;
  }
  const { metrics } = response;
  return isRecord(metrics) && metrics.mode === mode && metricKeys.every((key) => {
    const number = metrics[key];
    return typeof number === "number" && Number.isFinite(number) && number >= 0;
  });
}

function isCase(value: unknown): value is EvaluationCase {
  return isRecord(value) &&
    hasText(value.id) && hasText(value.customerId) && hasText(value.question) &&
    Array.isArray(value.rubric) && value.rubric.length > 0 && value.rubric.every(hasText) &&
    modes.every((mode) => isRun(value[mode], mode));
}

export function isReport(value: unknown): value is Report {
  if (!isRecord(value) || !hasText(value.startedAt) || !Number.isFinite(Date.parse(value.startedAt)) ||
      typeof value.backendUrl !== "string" || !Array.isArray(value.cases) ||
      value.cases.length === 0 || !value.cases.every(isCase)) {
    return false;
  }
  return new Set(value.cases.map(({ id }) => id)).size === value.cases.length;
}

function hasReplies(testCase: EvaluationCase): testCase is EvaluationCase & Record<Mode, SuccessfulRun> {
  return testCase.baseline.status === "ok" && testCase.assembled.status === "ok";
}

export function hasDifferentGrades(testCase: EvaluationCase): boolean {
  return hasReplies(testCase) && testCase.baseline.grade !== null &&
    testCase.assembled.grade !== null && testCase.baseline.grade !== testCase.assembled.grade;
}

function mean(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

export function summarize(cases: EvaluationCase[]) {
  const pairs = cases.filter(hasReplies);
  const graded = pairs.filter(({ baseline, assembled }) => baseline.grade !== null && assembled.grade !== null);
  // The chat API reports zero when provider token usage is unavailable.
  const withInputUsage = pairs.filter(({ baseline, assembled }) =>
    baseline.response.metrics.inputTokens > 0 && assembled.response.metrics.inputTokens > 0,
  );

  return {
    successful: pairs.length,
    graded: graded.length,
    withInputUsage: withInputUsage.length,
    rows: modes.map((mode) => ({
      mode,
      passed: graded.filter((testCase) => testCase[mode].grade === "pass").length,
      contextTokens: mean(pairs.map((testCase) => testCase[mode].response.metrics.contextTokens)),
      inputTokens: mean(withInputUsage.map((testCase) => testCase[mode].response.metrics.inputTokens)),
      latencyMs: mean(pairs.map((testCase) => testCase[mode].response.metrics.latencyMs)),
    })),
  };
}
