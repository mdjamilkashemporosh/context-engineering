"use client";

import Link from "next/link";
import { useRef, useState, type ChangeEvent } from "react";
import {
  hasDifferentGrades,
  isReport,
  modes,
  summarize,
  type Mode,
  type Report,
  type Run,
  type SuccessfulRun,
} from "./report";

const modeLabel: Record<Mode, string> = { baseline: "Baseline", assembled: "Assembled" };
const labels = { pass: "Pass", fail: "Fail" };
const gradeStyle = {
  pass: "border-brand/30 bg-brand/10 text-brand",
  fail: "border-plum/30 bg-plum/10 text-plum",
  error: "border-amber/30 bg-amber/10 text-amber",
  pending: "border-line bg-panel-2 text-muted",
};
const number = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });
const date = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" });

function metric(value: number | null, unit = "") {
  return value === null ? "—" : `${number.format(value)}${unit}`;
}

function GradeBadge({ run, mode }: { run: Run; mode?: Mode }) {
  const status = run.status === "error" ? "error" : run.grade ?? "pending";
  const label = { ...labels, error: "Error", pending: "Ungraded" }[status];
  return (
    <span className={`rounded border px-1.5 py-0.5 text-[11px] font-medium ${gradeStyle[status]}`}>
      {mode && `${modeLabel[mode]} · `}{label}
    </span>
  );
}

function ReplyCard({
  mode,
  run,
  onReview,
}: {
  mode: Mode;
  run: Run;
  onReview: (change: Partial<Pick<SuccessfulRun, "grade" | "notes">>) => void;
}) {
  const reviewId = `${mode}-review`;

  return (
    <article className={`flex min-w-0 flex-col overflow-hidden rounded-xl border bg-panel ${mode === "assembled" ? "border-brand/25" : "border-line"}`}>
      <header className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
        <h3 className={`font-semibold ${mode === "assembled" ? "text-brand" : "text-ink"}`}>{modeLabel[mode]}</h3>
        <GradeBadge run={run} />
      </header>
      {run.status === "error" ? (
        <p className="p-4 text-sm break-words text-amber">Request failed. {run.error}</p>
      ) : (
        <>
          <p className="flex-1 px-4 py-4 text-sm leading-relaxed wrap-anywhere whitespace-pre-wrap">{run.response.reply}</p>
          <dl className="grid grid-cols-2 gap-x-3 gap-y-2 border-y border-line px-4 py-3 text-xs">
            <div><dt className="text-muted">Context tokens</dt><dd className="mt-0.5 font-mono">{metric(run.response.metrics.contextTokens)}</dd></div>
            <div><dt className="text-muted">Input tokens</dt><dd className="mt-0.5 font-mono">{metric(run.response.metrics.inputTokens || null)}</dd></div>
            <div><dt className="text-muted">Output tokens</dt><dd className="mt-0.5 font-mono">{metric(run.response.metrics.outputTokens || null)}</dd></div>
            <div><dt className="text-muted">Latency</dt><dd className="mt-0.5 font-mono">{metric(run.response.metrics.latencyMs, " ms")}</dd></div>
          </dl>
          <div className="space-y-3 p-4">
            <fieldset>
              <legend className="mb-2 text-xs font-medium text-muted"><span className="sr-only">{modeLabel[mode]} </span>Grade</legend>
              <div className="flex flex-wrap gap-1.5">
                {([null, "pass", "fail"] as const).map((grade) => (
                  <label key={grade ?? "pending"} className="cursor-pointer">
                    <input
                      type="radio"
                      className="peer sr-only"
                      name={`${reviewId}-grade`}
                      value={grade ?? ""}
                      checked={run.grade === grade}
                      onChange={() => onReview({ grade })}
                    />
                    <span className={`block rounded-md border px-2.5 py-1.5 text-xs font-medium peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand ${run.grade === grade ? gradeStyle[grade ?? "pending"] : "border-line text-muted hover:text-ink"}`}>
                      {grade ? labels[grade] : "Ungraded"}
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
            <div>
              <label htmlFor={`${reviewId}-notes`} className="mb-1.5 block text-xs font-medium text-muted"><span className="sr-only">{modeLabel[mode]} </span>Notes</label>
              <textarea
                id={`${reviewId}-notes`}
                rows={2}
                className="block w-full resize-y rounded-md border border-line bg-canvas p-2 text-sm"
                placeholder="Add a grading note"
                value={run.notes}
                onChange={(event) => onReview({ notes: event.target.value })}
              />
            </div>
          </div>
        </>
      )}
    </article>
  );
}

export default function EvaluationPage() {
  const [report, setReport] = useState<Report | null>(null);
  const [fileName, setFileName] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState("");
  const [hasEdits, setHasEdits] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const summary = report && summarize(report.cases);
  const orderedCases = report && [...report.cases].sort(
    (left, right) => Number(hasDifferentGrades(right)) - Number(hasDifferentGrades(left)),
  );
  const selected = orderedCases?.find((testCase) => testCase.id === selectedId);

  async function importReport(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;

    setError("");
    setImporting(true);
    try {
      const parsed: unknown = JSON.parse(await file.text());
      if (!isReport(parsed)) {
        setError("This file doesn’t match a Support Studio evaluation report.");
        return;
      }
      setReport(parsed);
      setFileName(file.name);
      setSelectedId((parsed.cases.find(hasDifferentGrades) ?? parsed.cases[0]).id);
      setHasEdits(false);
    } catch {
      setError("Couldn’t read the report. Choose a valid JSON file.");
    } finally {
      setImporting(false);
    }
  }

  function review(mode: Mode, change: Partial<Pick<SuccessfulRun, "grade" | "notes">>) {
    setReport((current) => {
      if (!current) return current;
      const cases = current.cases.map((testCase) => {
        const run = testCase[mode];
        return testCase.id === selectedId && run.status === "ok"
          ? { ...testCase, [mode]: { ...run, ...change } }
          : testCase;
      });
      return { ...current, cases };
    });
    setHasEdits(true);
  }

  function downloadReport() {
    if (!report) return;
    const blob = new Blob([`${JSON.stringify(report, null, 2)}\n`], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${fileName.replace(/(?:-graded)?\.json$/i, "")}-graded.json`;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setHasEdits(false);
  }

  const importLabel = importing ? "Reading report…" : "Import report";

  return (
    <div className="flex h-dvh min-w-0 flex-col bg-canvas">
      <header className="shrink-0 border-b border-line bg-sidebar">
        <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-4 px-4 sm:px-6 xl:px-8">
          <Link href="/" className="text-sm font-bold tracking-tight text-ink hover:text-brand sm:text-base">Support Studio</Link>
          <nav aria-label="Workspace" className="flex items-center gap-1 text-sm font-semibold">
            <Link href="/" className="rounded-lg px-3 py-2 text-muted hover:text-ink">Chat</Link>
            <Link href="/evaluation" aria-current="page" className="rounded-lg bg-brand/10 px-3 py-2 text-brand">Evaluation</Link>
          </nav>
        </div>
      </header>

      <main className="app-backdrop min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <div className="mx-auto max-w-[1440px] px-4 py-7 sm:px-6 sm:py-9 xl:px-8">
          <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
            <div className="min-w-0">
              <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Evaluation</h1>
              {report && <p className="mt-2 text-sm break-words text-muted">{fileName} · {date.format(new Date(report.startedAt))}</p>}
            </div>
            <input ref={fileInput} type="file" accept=".json,application/json" className="hidden" aria-label="Evaluation report JSON" onChange={importReport} />
            {report && (
              <div className="flex flex-wrap items-center gap-2">
                {hasEdits && <p role="status" className="text-xs text-amber">Undownloaded edits</p>}
                <button type="button" disabled={importing} onClick={() => fileInput.current?.click()} className="rounded-lg border border-line bg-panel px-3 py-2 text-sm font-semibold hover:border-brand/40 disabled:opacity-60">{importLabel}</button>
                <button type="button" onClick={downloadReport} className="rounded-lg bg-brand px-3 py-2 text-sm font-bold text-canvas hover:bg-brand-hover">Download report</button>
              </div>
            )}
          </div>

          {error && <p role="alert" className="mb-4 rounded-lg border border-plum/30 bg-plum/10 p-3 text-sm text-plum">{error}</p>}

          {report && summary && orderedCases && selected ? (
            <>
              <section aria-labelledby="evaluation-summary" className="mb-6 overflow-hidden rounded-xl border border-line bg-panel">
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2 px-4 py-4 sm:px-5">
                  <h2 id="evaluation-summary" className="text-lg font-bold">Run summary</h2>
                  <p aria-live="polite" className="text-sm text-muted">{summary.successful}/{report.cases.length} successful pairs · {summary.graded}/{summary.successful} fully graded</p>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[32rem] text-left text-sm">
                    <thead className="border-y border-line text-xs text-muted">
                      <tr>
                        {["Mode", "Pass rate", "Avg. context tokens", "Avg. input tokens", "Avg. latency"].map((label) => <th scope="col" key={label} className="px-4 py-2.5 font-medium sm:px-5">{label}</th>)}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {summary.rows.map((row) => (
                        <tr key={row.mode} className={row.mode === "assembled" ? "bg-brand/5" : undefined}>
                          <th scope="row" className={`px-4 py-3 font-semibold sm:px-5 ${row.mode === "assembled" ? "text-brand" : "text-ink"}`}>{modeLabel[row.mode]}</th>
                          <td className="px-4 py-3 font-mono sm:px-5">{summary.graded ? `${row.passed}/${summary.graded} (${number.format(100 * row.passed / summary.graded)}%)` : "—"}</td>
                          <td className="px-4 py-3 font-mono sm:px-5">{metric(row.contextTokens)}</td>
                          <td className="px-4 py-3 font-mono sm:px-5">{metric(row.inputTokens)}</td>
                          <td className="px-4 py-3 font-mono sm:px-5">{metric(row.latencyMs, " ms")}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {summary.withInputUsage < summary.successful && <p className="border-t border-line px-4 py-2.5 text-xs text-muted sm:px-5">Input token usage was available for both modes in {summary.withInputUsage} of {summary.successful} successful pairs.</p>}
              </section>

              <div className="grid items-start gap-5 lg:grid-cols-[minmax(14rem,0.35fr)_minmax(0,1fr)]">
                <section aria-labelledby="evaluation-cases" className="min-w-0 overflow-hidden rounded-xl border border-line bg-panel">
                  <h2 id="evaluation-cases" className="border-b border-line px-4 py-3 font-bold">Cases</h2>
                  <ul className="max-h-64 divide-y divide-line overflow-y-auto lg:max-h-[70dvh]">
                    {orderedCases.map((testCase) => (
                      <li key={testCase.id}>
                        <button
                          type="button"
                          aria-current={testCase.id === selectedId ? "true" : undefined}
                          onClick={() => setSelectedId(testCase.id)}
                          className="block w-full border-l-2 border-transparent px-4 py-3 text-left outline-offset-[-3px] hover:bg-panel-2 aria-[current=true]:border-brand aria-[current=true]:bg-tint"
                        >
                          <span className="block text-sm leading-snug font-medium wrap-anywhere">{testCase.question}</span>
                          <span className="mt-2 flex flex-wrap gap-1.5">
                            {modes.map((mode) => <GradeBadge key={mode} run={testCase[mode]} mode={mode} />)}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>

                <section aria-labelledby="evaluation-question" className="min-w-0 space-y-4">
                  <div className="rounded-xl border border-line bg-panel px-4 py-4 sm:px-5">
                    <p className="mb-2 font-mono text-xs wrap-anywhere text-muted">{selected.customerId}</p>
                    <h2 id="evaluation-question" className="text-lg font-bold wrap-anywhere sm:text-xl">{selected.question}</h2>
                    <h3 className="mt-4 text-sm font-semibold">Grading checklist</h3>
                    <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm leading-relaxed wrap-anywhere text-muted marker:text-brand">
                      {selected.rubric.map((item, index) => <li key={index}>{item}</li>)}
                    </ul>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {modes.map((mode) => <ReplyCard key={mode} mode={mode} run={selected[mode]} onReview={(change) => review(mode, change)} />)}
                  </div>
                </section>
              </div>
            </>
          ) : (
            <div className="mx-auto mt-8 max-w-xl rounded-xl border border-line bg-panel px-6 py-10 text-center sm:mt-14">
              <h2 className="text-xl font-bold">Import an evaluation report</h2>
              <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-muted">Run <code className="font-mono text-ink">npm run eval</code> in <code className="font-mono text-ink">backend/</code> and select the JSON file from <code className="font-mono text-ink">eval/results/</code>.</p>
              <button type="button" disabled={importing} onClick={() => fileInput.current?.click()} className="mt-5 rounded-lg bg-brand px-4 py-2.5 text-sm font-bold text-canvas hover:bg-brand-hover disabled:opacity-60">{importLabel}</button>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
