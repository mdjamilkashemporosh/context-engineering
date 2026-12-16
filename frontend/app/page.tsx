"use client";

import Link from "next/link";
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";

type Mode = "assembled" | "baseline";

type ChatResponse = {
  reply: string;
  intent: string;
  metrics: {
    mode: Mode;
    contextTokens: number;
    inputTokens: number;
    outputTokens: number;
    latencyMs: number;
  };
};

type Summary = {
  subject: string;
  summary: string;
  intent: string;
  resolved: boolean;
};
type Exchange = { message: string; response: ChatResponse };
type SessionRecord = {
  sessionId: string;
  customerId: string;
  mode: Mode;
  exchanges: Exchange[];
  closed: boolean;
  summary: Summary | null;
};
type Connection = "checking" | "connected" | "offline";
type Customer = { id: string; name: string };
type CustomerList =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; customers: Customer[] };
type PromptIconName = "card" | "bolt" | "user" | "refund";

const modes: Record<Mode, { label: string; description: string }> = {
  assembled: {
    label: "Assembled",
    description: "Selects relevant context within a token budget.",
  },
  baseline: {
    label: "Baseline",
    description: "Uses a broader set of context for comparison.",
  },
};

const prompts: { category: string; icon: PromptIconName; message: string }[] = [
  {
    category: "Billing",
    icon: "card",
    message: "Why did my last invoice change?",
  },
  {
    category: "Technical",
    icon: "bolt",
    message: "How do I fix an API rate limit error?",
  },
  { category: "Account", icon: "user", message: "How do I reset my password?" },
  { category: "Refunds", icon: "refund", message: "What’s the refund policy?" },
];

async function checkConnection(signal?: AbortSignal): Promise<Connection> {
  try {
    const response = await fetch("/api/support/health", {
      cache: "no-store",
      signal: signal
        ? AbortSignal.any([signal, AbortSignal.timeout(5000)])
        : AbortSignal.timeout(5000),
    });
    return response.ok ? "connected" : "offline";
  } catch {
    return "offline";
  }
}

async function post<T>(path: string, body: Record<string, string>): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api/support/${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error(
      "Couldn’t reach the support API. Check the connection and try again.",
    );
  }

  if (!response.ok) {
    const result = await response.json().catch(() => null);
    const message =
      result?.error ??
      "The support API is unavailable. Check the connection and try again.";
    throw new Error(message);
  }
  return response.json();
}

async function fetchConversation(
  id: string,
  signal?: AbortSignal,
): Promise<SessionRecord> {
  let response: Response;
  try {
    response = await fetch(`/api/support/sessions/${encodeURIComponent(id)}`, {
      cache: "no-store",
      signal,
    });
  } catch {
    throw new Error(
      "Couldn’t reach the support API. Check the connection and try again.",
    );
  }
  if (!response.ok) {
    const result = await response.json().catch(() => null);
    throw new Error(result?.error ?? "Couldn’t load that conversation.");
  }
  return response.json();
}

function setSessionInUrl(id: string | null) {
  const url = new URL(window.location.href);
  if (id) url.searchParams.set("session", id);
  else url.searchParams.delete("session");
  window.history.replaceState(null, "", url);
}

export default function Home() {
  const [connection, setConnection] = useState<Connection>("checking");
  const [customerId, setCustomerId] = useState("");
  const [customerList, setCustomerList] = useState<CustomerList>({
    status: "loading",
  });
  const [customerListAttempt, setCustomerListAttempt] = useState(0);
  const [mode, setMode] = useState<Mode>("assembled");
  const [sessionId, setSessionId] = useState("");
  const [exchanges, setExchanges] = useState<Exchange[]>([]);
  const [draft, setDraft] = useState("");
  const [pendingMessage, setPendingMessage] = useState("");
  const [closing, setClosing] = useState(false);
  const [closed, setClosed] = useState(false);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [error, setError] = useState("");
  const [showPanels, setShowPanels] = useState(false);
  const [openSessionId, setOpenSessionId] = useState("");
  const [loadingSession, setLoadingSession] = useState(false);
  const [openError, setOpenError] = useState("");
  const [copiedId, setCopiedId] = useState("");
  const copyTimer = useRef<number | null>(null);
  const composer = useRef<HTMLTextAreaElement>(null);
  const feed = useRef<HTMLDivElement>(null);
  const requestInFlight = useRef(false);
  const latest = exchanges.at(-1)?.response;
  const busy = !!pendingMessage || closing;
  const hasConversation = !!(exchanges.length || pendingMessage);
  const selectedCustomer =
    customerList.status === "ready"
      ? customerList.customers.find((customer) => customer.id === customerId)
      : undefined;
  const canSend = !!draft.trim() && !!customerId && !busy;

  useEffect(() => {
    const controller = new AbortController();
    void checkConnection(controller.signal).then((status) => {
      if (!controller.signal.aborted) setConnection(status);
    });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("session");
    if (!id) return;
    const controller = new AbortController();
    void fetchConversation(id, controller.signal)
      .then((record) => {
        if (controller.signal.aborted) return;
        setSessionId(record.sessionId);
        setCustomerId(record.customerId);
        setMode(record.mode);
        setExchanges(record.exchanges);
        setClosed(record.closed);
        setSummary(record.summary);
        setShowPanels(false);
      })
      .catch((cause) => {
        if (controller.signal.aborted) return;
        setOpenSessionId(id);
        setOpenError(
          cause instanceof Error
            ? cause.message
            : "Couldn’t load that conversation.",
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingSession(false);
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const signal = AbortSignal.any([
      controller.signal,
      AbortSignal.timeout(8000),
    ]);

    async function loadCustomers() {
      const response = await fetch("/api/support/customers", {
        signal,
        cache: "no-store",
      });
      if (!response.ok) throw new Error("Couldn’t load customers.");
      const { customers }: { customers: Customer[] } = await response.json();
      if (!controller.signal.aborted)
        setCustomerList({ status: "ready", customers });
    }

    void loadCustomers().catch(() => {
      if (!controller.signal.aborted) setCustomerList({ status: "error" });
    });
    return () => controller.abort();
  }, [customerListAttempt]);

  useEffect(() => {
    if (feed.current && (exchanges.length || pendingMessage || closed)) {
      feed.current.scrollTop = feed.current.scrollHeight;
    }
  }, [exchanges, pendingMessage, closed]);

  useEffect(() => {
    return () => {
      if (copyTimer.current) window.clearTimeout(copyTimer.current);
    };
  }, []);

  async function refreshConnection() {
    setConnection("checking");
    setConnection(await checkConnection());
  }

  async function copySessionId() {
    if (!sessionId) return;
    try {
      await navigator.clipboard.writeText(sessionId);
    } catch {
      const area = document.createElement("textarea");
      area.value = sessionId;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      document.execCommand("copy");
      area.remove();
    }
    setCopiedId(sessionId);
    if (copyTimer.current) window.clearTimeout(copyTimer.current);
    copyTimer.current = window.setTimeout(() => setCopiedId(""), 1600);
  }

  async function loadConversation(id: string) {
    const target = id.trim();
    if (!target || requestInFlight.current || loadingSession) return;
    if (
      target !== sessionId &&
      !closed &&
      exchanges.length &&
      !window.confirm(
        "Open another conversation? The current conversation will leave this workspace.",
      )
    )
      return;
    setLoadingSession(true);
    setOpenError("");
    try {
      const record = await fetchConversation(target);
      setSessionId(record.sessionId);
      setCustomerId(record.customerId);
      setMode(record.mode);
      setExchanges(record.exchanges);
      setClosed(record.closed);
      setSummary(record.summary);
      setDraft("");
      setPendingMessage("");
      setError("");
      setShowPanels(false);
      setOpenSessionId("");
      setSessionInUrl(record.sessionId);
    } catch (cause) {
      setOpenError(
        cause instanceof Error
          ? cause.message
          : "Couldn’t load that conversation.",
      );
    } finally {
      setLoadingSession(false);
    }
  }

  async function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const message = draft.trim();
    if (!message || !customerId || closed || requestInFlight.current) return;

    requestInFlight.current = true;
    const id =
      sessionId ||
      Array.from(window.crypto.getRandomValues(new Uint8Array(16)), (byte) =>
        byte.toString(16).padStart(2, "0"),
      ).join("");
    setSessionId(id);
    if (!sessionId) setSessionInUrl(id);
    setPendingMessage(message);
    setDraft("");
    setError("");
    try {
      const response = await post<ChatResponse>("chat", {
        message,
        customerId,
        sessionId: id,
        mode,
      });
      setExchanges((current) => [...current, { message, response }]);
      setConnection("connected");
    } catch (cause) {
      setDraft(message);
      setError(
        cause instanceof Error ? cause.message : "Couldn’t send your message.",
      );
    } finally {
      setPendingMessage("");
      requestInFlight.current = false;
    }
  }

  async function endSession() {
    if (!sessionId || !exchanges.length || closed || requestInFlight.current)
      return;
    requestInFlight.current = true;
    setClosing(true);
    setShowPanels(false);
    setError("");
    try {
      const result = await post<{ summary: Summary | null }>(
        `sessions/${encodeURIComponent(sessionId)}/close`,
        {
          customerId,
        },
      );
      setSummary(result.summary);
      setClosed(true);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Couldn’t close this session.",
      );
    } finally {
      setClosing(false);
      requestInFlight.current = false;
    }
  }

  function newConversation() {
    if (requestInFlight.current) return;
    if (
      !closed &&
      exchanges.length &&
      !window.confirm(
        "Start a new conversation? The current conversation will leave this workspace.",
      )
    )
      return;
    setSessionId("");
    setSessionInUrl(null);
    setOpenSessionId("");
    setOpenError("");
    setExchanges([]);
    setDraft("");
    setClosed(false);
    setSummary(null);
    setError("");
    setShowPanels(false);
  }

  const number = new Intl.NumberFormat("en-US");
  const stats = [
    {
      label: "Context tokens",
      value: latest && number.format(latest.metrics.contextTokens),
    },
    {
      label: "Input tokens",
      value: latest && number.format(latest.metrics.inputTokens),
    },
    {
      label: "Output tokens",
      value: latest && number.format(latest.metrics.outputTokens),
    },
    {
      label: "Latency",
      value: latest && `${number.format(latest.metrics.latencyMs)} ms`,
    },
  ];
  const connectionLabel =
    connection === "connected"
      ? "API online"
      : connection === "offline"
        ? "API offline"
        : "Checking";
  const connectionDot =
    connection === "connected"
      ? "bg-brand shadow-[0_0_8px_rgba(201,255,77,0.8)]"
      : connection === "offline"
        ? "bg-plum shadow-[0_0_8px_rgba(255,107,129,0.8)]"
        : "animate-pulse bg-muted";
  const connectionPill =
    connection === "connected"
      ? "border-brand/40 bg-brand/10 text-brand"
      : connection === "offline"
        ? "border-plum/40 bg-plum/10 text-plum"
        : "border-line bg-panel text-muted";

  return (
    <div className="flex h-dvh overflow-clip bg-canvas">
      <aside
        id="session-panels"
        aria-label="Session settings and response metrics"
        className={`${showPanels ? "flex" : "hidden"} min-h-0 w-full shrink-0 flex-col border-r border-line bg-sidebar lg:flex lg:w-[272px] xl:w-[320px] 2xl:w-[360px]`}
      >
        <div className="flex h-16 shrink-0 items-center justify-between gap-2 px-4 xl:h-[72px] xl:px-5 2xl:h-20">
          <div className="flex min-w-0 items-center gap-2.5">
            <BrandMark className="size-8 xl:size-9 2xl:size-10" />
            <span className="truncate text-[15px] font-bold tracking-tight xl:text-base 2xl:text-lg">
              Support Studio
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <span className="hidden rounded border border-line px-1.5 py-0.5 font-mono text-[9px] font-semibold tracking-wider text-muted uppercase sm:inline xl:text-[10px]">
              v1
            </span>
            <button
              type="button"
              onClick={() => setShowPanels(false)}
              aria-label="Back to chat"
              className="grid size-8 place-items-center rounded-lg border border-line text-muted transition-colors hover:border-brand/40 hover:text-brand xl:size-9 lg:hidden"
            >
              <BackIcon className="size-4" />
            </button>
          </div>
        </div>

        <div className="shrink-0 px-3 pb-1 xl:px-4 xl:pb-1.5">
          <button
            type="button"
            aria-label="New conversation"
            onClick={newConversation}
            disabled={busy}
            className="flex h-10 w-full items-center justify-center gap-1.5 rounded-lg bg-brand px-3 text-sm font-bold text-[#0a0b08] transition hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-40 xl:h-11 xl:px-4 xl:text-[15px] 2xl:h-12"
          >
            <PlusIcon className="size-4 xl:size-5" />
            New conversation
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-3 py-4 xl:space-y-6 xl:px-4 xl:py-5 2xl:py-6">
          <div>
            <p className="mb-2 px-1 font-mono text-[9px] font-semibold tracking-[0.18em] text-muted uppercase xl:mb-2.5 xl:text-[10px] 2xl:text-[11px]">
              Session
            </p>
            <label
              htmlFor="customer"
              className="mb-1.5 block px-1 font-mono text-[9px] font-semibold tracking-[0.14em] text-muted uppercase xl:text-[10px] 2xl:text-[11px]"
            >
              Customer
            </label>
            {customerList.status === "error" ? (
              <button
                id="customer"
                type="button"
                className="flex w-full items-center justify-between gap-2 rounded-lg border border-plum/40 bg-plum/10 px-3 py-2 text-left text-sm font-medium text-plum transition-colors hover:bg-plum/20 xl:py-2.5 xl:text-[15px]"
                onClick={() => {
                  setCustomerList({ status: "loading" });
                  setCustomerListAttempt((attempt) => attempt + 1);
                }}
              >
                <span>Retry loading customers</span>
                <RefreshIcon className="size-4 shrink-0 xl:size-5" />
              </button>
            ) : (
              <div className="relative">
                <select
                  id="customer"
                  value={customerId}
                  disabled={
                    !!sessionId ||
                    customerList.status !== "ready" ||
                    !customerList.customers.length
                  }
                  onChange={(event) => setCustomerId(event.target.value)}
                  className="w-full appearance-none rounded-lg border border-line bg-panel py-2 pr-8 pl-3 text-sm text-ink transition-colors hover:border-brand/40 focus:border-brand focus:ring-2 focus:ring-brand/15 focus-visible:outline-none disabled:cursor-not-allowed disabled:bg-panel disabled:text-muted disabled:opacity-60 xl:py-2.5 xl:pr-10 xl:pl-3.5 xl:text-[15px]"
                >
                  <option value="" disabled>
                    {customerList.status === "loading"
                      ? "Loading customers…"
                      : customerList.customers.length
                        ? "Select a customer"
                        : "No customers available"}
                  </option>
                  {customerList.status === "ready" &&
                    customerList.customers.map((customer) => (
                      <option key={customer.id} value={customer.id}>
                        {customer.name} ({customer.id})
                      </option>
                    ))}
                </select>
                <ChevronDownIcon className="pointer-events-none absolute top-1/2 right-2.5 size-3.5 -translate-y-1/2 text-muted xl:right-3 xl:size-4" />
              </div>
            )}
          </div>

          <fieldset disabled={busy || closed} className="disabled:opacity-60">
            <legend className="mb-2 px-1 font-mono text-[9px] font-semibold tracking-[0.18em] text-muted uppercase xl:mb-2.5 xl:text-[10px] 2xl:text-[11px]">
              Context mode
            </legend>
            <div className="grid grid-cols-2 gap-1 rounded-lg border border-line bg-panel p-1">
              {(["assembled", "baseline"] as const).map((value) => (
                <label key={value} className="min-w-0">
                  <input
                    className="peer sr-only"
                    type="radio"
                    name="mode"
                    value={value}
                    checked={mode === value}
                    onChange={() => setMode(value)}
                  />
                  <span className="block cursor-pointer rounded-md px-2 py-1.5 text-center font-mono text-[10px] font-bold tracking-wider uppercase text-muted transition-colors hover:text-ink peer-checked:bg-brand peer-checked:text-[#0a0b08] peer-focus-visible:ring-2 peer-focus-visible:ring-brand/40 xl:py-2 xl:text-xs">
                    {modes[value].label}
                  </span>
                </label>
              ))}
            </div>
            <p className="mt-2 px-1 text-[11px] leading-relaxed text-muted xl:text-xs 2xl:text-[13px]">
              {modes[mode].description}
            </p>
          </fieldset>

          <div className="flex items-center justify-between gap-2 px-1">
            <span className="shrink-0 font-mono text-[9px] font-semibold tracking-[0.14em] text-muted uppercase xl:text-[10px] 2xl:text-[11px]">
              Session ID
            </span>
            {sessionId ? (
              <div className="flex min-w-0 items-center gap-1.5">
                <span
                  title={sessionId}
                  className="truncate font-mono text-[10px] text-ink xl:text-[11px] 2xl:text-xs"
                >
                  {sessionId.slice(0, 8)}
                </span>
                <button
                  type="button"
                  onClick={() => void copySessionId()}
                  aria-label="Copy conversation ID"
                  title={
                    copiedId === sessionId
                      ? "Conversation ID copied"
                      : "Copy conversation ID"
                  }
                  className="inline-flex shrink-0 items-center gap-1 rounded-md border border-line bg-panel px-1.5 py-0.5 font-mono text-[9px] font-semibold tracking-wider text-muted uppercase transition hover:border-brand/40 hover:text-brand"
                >
                  {copiedId === sessionId ? (
                    <CheckIcon className="size-3 text-brand" />
                  ) : (
                    <CopyIcon className="size-3" />
                  )}
                  {copiedId === sessionId ? "Copied" : "Copy"}
                </button>
              </div>
            ) : (
              <span className="truncate font-mono text-[10px] text-ink xl:text-[11px] 2xl:text-xs">
                —
              </span>
            )}
          </div>

          <form
            className="space-y-1.5"
            onSubmit={(event) => {
              event.preventDefault();
              void loadConversation(openSessionId);
            }}
          >
            <label
              htmlFor="open-session"
              className="block px-1 font-mono text-[9px] font-semibold tracking-[0.14em] text-muted uppercase xl:text-[10px] 2xl:text-[11px]"
            >
              Open conversation
            </label>
            <div className="flex gap-1.5">
              <input
                id="open-session"
                value={openSessionId}
                onChange={(event) => {
                  setOpenSessionId(event.target.value);
                  if (openError) setOpenError("");
                }}
                placeholder="Paste session ID"
                autoComplete="off"
                spellCheck={false}
                className="min-w-0 flex-1 rounded-lg border border-line bg-panel px-2.5 py-2 font-mono text-[10px] text-ink transition-colors placeholder:text-muted/70 hover:border-brand/40 focus:border-brand focus:ring-2 focus:ring-brand/15 focus-visible:outline-none xl:text-[11px]"
              />
              <button
                type="submit"
                disabled={!openSessionId.trim() || loadingSession}
                className="shrink-0 rounded-lg border border-brand/40 bg-brand/10 px-3 py-2 font-mono text-[10px] font-bold tracking-wider text-brand uppercase transition hover:bg-brand/20 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {loadingSession ? "…" : "Open"}
              </button>
            </div>
            {openError && (
              <p
                role="alert"
                className="px-1 text-[11px] leading-snug text-plum"
              >
                {openError}
              </p>
            )}
          </form>

          <button
            type="button"
            onClick={endSession}
            disabled={!exchanges.length || busy || closed}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-line bg-transparent px-3 py-2 font-mono text-[10px] font-bold tracking-wider text-muted uppercase transition hover:border-plum/50 hover:text-plum disabled:cursor-not-allowed disabled:opacity-40 xl:py-2.5 xl:text-[11px]"
          >
            {closed && <CheckIcon className="size-3.5 text-brand xl:size-4" />}
            {closing
              ? "Closing session…"
              : closed
                ? "Session closed"
                : "End session"}
          </button>

          <div>
            <p className="mb-2 px-1 font-mono text-[9px] font-semibold tracking-[0.18em] text-muted uppercase xl:mb-2.5 xl:text-[10px] 2xl:text-[11px]">
              Response metrics
            </p>
            <dl className="grid grid-cols-2 gap-2 xl:gap-2.5">
              {stats.map(({ label, value }) => (
                <div
                  key={label}
                  className="rounded-lg border border-line bg-panel p-3 xl:p-3.5 2xl:p-4"
                >
                  <dt className="font-mono text-[9px] leading-tight font-semibold tracking-[0.1em] text-muted uppercase xl:text-[10px]">
                    {label}
                  </dt>
                  <dd className="mt-1.5 text-lg leading-none font-bold text-brand tabular-nums xl:text-xl 2xl:text-2xl">
                    {value ?? "—"}
                  </dd>
                </div>
              ))}
            </dl>
            {latest ? (
              <p className="mt-2 px-1 text-[11px] leading-relaxed text-muted xl:text-xs">
                Latest reply <span aria-hidden="true">·</span>{" "}
                <span className="text-ink">
                  {modes[latest.metrics.mode].label}
                </span>{" "}
                <span aria-hidden="true">·</span>{" "}
                <span className="text-ink capitalize">{latest.intent}</span>
              </p>
            ) : (
              <p className="mt-2 px-1 text-[11px] text-muted xl:text-xs">
                Metrics appear after the first reply.
              </p>
            )}
          </div>
        </div>

        <div className="m-3 shrink-0 rounded-xl border border-line bg-panel p-3.5 xl:m-4 xl:p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[9px] font-semibold tracking-[0.18em] text-muted uppercase xl:text-[10px] 2xl:text-[11px]">
              Connection
            </span>
            <button
              type="button"
              onClick={refreshConnection}
              disabled={connection === "checking"}
              aria-label={`API ${connection}. Check connection`}
              title="Check API connection"
              className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-mono text-[9px] font-bold tracking-wider uppercase transition disabled:cursor-default xl:px-2.5 xl:text-[10px] ${connectionPill}`}
            >
              <span
                aria-hidden="true"
                className={`size-1.5 rounded-full ${connectionDot}`}
              />
              {connectionLabel}
            </button>
          </div>
          <dl className="mt-3 space-y-1.5 font-mono text-[10px] xl:mt-4 xl:space-y-2 xl:text-[11px] 2xl:text-xs">
            <div className="flex items-center justify-between gap-2">
              <dt className="shrink-0 text-muted uppercase">Customer</dt>
              <dd className="min-w-0 truncate text-ink">
                {selectedCustomer?.name ?? "—"}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="shrink-0 text-muted uppercase">Mode</dt>
              <dd className="text-ink">{modes[mode].label}</dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="shrink-0 text-muted uppercase">Session</dt>
              <dd className="truncate text-ink">
                {sessionId ? sessionId.slice(0, 8) : "—"}
              </dd>
            </div>
          </dl>
        </div>
      </aside>

      <main
        aria-label="Conversation"
        className={`${showPanels ? "hidden" : "flex"} min-h-0 min-w-0 flex-1 flex-col bg-canvas lg:flex`}
      >
        <div className="flex h-16 shrink-0 items-center justify-between gap-3 border-b border-line px-4 sm:px-6 xl:h-[72px] xl:px-8 2xl:h-20 2xl:px-10">
          <div className="flex min-w-0 items-center gap-3">
            <BrandMark className="size-8 lg:hidden" />
            <div className="min-w-0">
              <h1 className="truncate text-sm font-semibold text-ink sm:text-[15px] xl:text-lg 2xl:text-xl">
                {selectedCustomer
                  ? selectedCustomer.name
                  : "Support conversation"}
              </h1>
              <p className="font-mono text-[9px] font-semibold tracking-[0.18em] text-muted uppercase xl:text-[10px] 2xl:text-[11px]">
                {exchanges.length}{" "}
                {exchanges.length === 1 ? "message" : "messages"}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <Link
              href="/evaluation"
              aria-label="Evaluation"
              title="Evaluation"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-panel px-2.5 font-mono text-[10px] font-semibold tracking-wider text-ink uppercase transition-colors hover:border-brand/40 hover:text-brand xl:h-9 xl:px-3 xl:text-[11px]"
            >
              <SvgIcon className="size-3.5 xl:size-4">
                <path d="M4 19h16M7 15v-4m5 4V6m5 9V9" />
              </SvgIcon>
              <span className="hidden min-[420px]:inline">Evaluation</span>
            </Link>
            <span className="hidden items-center rounded-full border border-line bg-panel px-2.5 py-1 font-mono text-[9px] font-semibold tracking-wider text-muted uppercase md:inline-flex xl:px-3 xl:py-1.5 xl:text-[10px]">
              {modes[mode].label} mode
            </span>
            <button
              type="button"
              onClick={refreshConnection}
              disabled={connection === "checking"}
              aria-label={`API ${connection}. Check connection`}
              title="Check API connection"
              className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-2.5 font-mono text-[9px] font-bold tracking-wider uppercase transition disabled:cursor-default xl:h-9 xl:px-3 xl:text-[10px] 2xl:h-10 ${connectionPill}`}
            >
              <span
                aria-hidden="true"
                className={`size-1.5 rounded-full ${connectionDot}`}
              />
              <span className="hidden sm:inline">{connectionLabel}</span>
            </button>
            <button
              type="button"
              aria-label="Session settings"
              aria-expanded={showPanels}
              aria-controls="session-panels"
              onClick={() => setShowPanels(true)}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-panel px-2.5 font-mono text-[10px] font-semibold tracking-wider text-ink uppercase transition-colors hover:border-brand/40 xl:h-9 xl:px-3 xl:text-[11px] lg:hidden"
            >
              <SlidersIcon className="size-3.5 xl:size-4" />
              <span className="hidden min-[420px]:inline">Settings</span>
            </button>
            <button
              type="button"
              aria-label="New conversation"
              onClick={newConversation}
              disabled={busy}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-line bg-transparent px-2.5 font-mono text-[10px] font-semibold tracking-wider text-muted uppercase transition hover:border-brand/40 hover:text-brand disabled:cursor-not-allowed disabled:opacity-40 xl:h-9 xl:px-3 xl:text-[11px]"
            >
              <PlusIcon className="size-3.5 xl:size-4" />
              <span className="hidden sm:inline">New</span>
            </button>
          </div>
        </div>

        <div
          ref={feed}
          className={`min-h-0 flex-1 ${hasConversation ? "overflow-y-auto overscroll-contain bg-canvas" : "app-backdrop"}`}
        >
          {hasConversation ? (
            <div
              role="log"
              aria-label="Chat messages"
              className="mx-auto flex w-full max-w-[760px] flex-col gap-5 px-4 py-6 sm:gap-6 sm:px-6 xl:max-w-[900px] xl:gap-8 xl:px-8 xl:py-9 2xl:max-w-[1040px] 2xl:py-10"
            >
              {exchanges.map(({ message, response }, index) => (
                <div
                  key={index}
                  className="flex flex-col gap-4 sm:gap-5 xl:gap-7"
                >
                  <Message user>{message}</Message>
                  <Message>{response.reply}</Message>
                </div>
              ))}
              {pendingMessage && (
                <>
                  <Message user>{pendingMessage}</Message>
                  <Message>
                    <span className="inline-flex items-center gap-2.5 text-muted">
                      <span aria-hidden="true" className="flex gap-1">
                        <span className="size-1.5 animate-bounce rounded-full bg-brand [animation-delay:-0.3s]" />
                        <span className="size-1.5 animate-bounce rounded-full bg-brand [animation-delay:-0.15s]" />
                        <span className="size-1.5 animate-bounce rounded-full bg-brand" />
                      </span>
                      <span>Working on a reply…</span>
                    </span>
                  </Message>
                </>
              )}
              {closed && (
                <div className="rounded-xl border border-brand/30 bg-panel p-4 sm:p-5 xl:p-6 2xl:p-7">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="grid size-6 shrink-0 place-items-center rounded-md bg-brand text-[#0a0b08] xl:size-7">
                        <CheckIcon className="size-3.5 xl:size-4" />
                      </span>
                      <h3 className="min-w-0 break-words text-sm font-bold text-ink xl:text-base 2xl:text-lg">
                        {summary?.subject ?? "Session closed"}
                      </h3>
                    </div>
                    {summary && (
                      <span
                        className={`shrink-0 rounded-full border px-2 py-0.5 font-mono text-[9px] font-bold tracking-wider uppercase xl:text-[10px] ${
                          summary.resolved
                            ? "border-brand/40 bg-brand/10 text-brand"
                            : "border-amber/40 bg-amber/10 text-amber"
                        }`}
                      >
                        {summary.resolved ? "Resolved" : "Open ticket"}
                      </span>
                    )}
                  </div>
                  {summary && (
                    <>
                      <p className="mt-2 text-sm leading-relaxed text-muted xl:text-[15px] 2xl:text-base">
                        {summary.summary}
                      </p>
                      <p className="mt-2 font-mono text-[10px] text-muted uppercase xl:text-[11px]">
                        Intent{" "}
                        <span className="text-ink">{summary.intent}</span>
                      </p>
                    </>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="flex h-full items-center justify-center px-4 py-8 sm:px-6">
              <div className="w-full max-w-[620px] xl:max-w-[760px] 2xl:max-w-[880px]">
                <div className="mb-7 text-center xl:mb-10">
                  <BrandMark className="mx-auto mb-4 size-12 xl:mb-5 xl:size-14 2xl:size-16" />
                  <h2 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl xl:text-4xl 2xl:text-5xl">
                    How can we help today?
                  </h2>
                  <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-muted xl:mt-3 xl:max-w-md xl:text-base 2xl:text-lg">
                    Pick a common topic below or type a message to start a
                    support conversation.
                  </p>
                </div>
                <div className="grid grid-cols-1 gap-3 min-[520px]:grid-cols-2 xl:gap-4">
                  {prompts.map(({ category, icon, message }) => (
                    <button
                      key={category}
                      type="button"
                      aria-label={`${category}. ${message}`}
                      onClick={() => {
                        setDraft(message);
                        composer.current?.focus();
                      }}
                      className="group flex min-w-0 items-center gap-3 rounded-xl border border-line bg-panel p-3.5 text-left transition hover:border-brand/50 hover:bg-panel-2 xl:gap-4 xl:p-4 2xl:p-5"
                    >
                      <span
                        aria-hidden="true"
                        className="grid size-10 shrink-0 place-items-center rounded-lg bg-brand text-[#0a0b08] xl:size-12 2xl:size-14"
                      >
                        <PromptIcon name={icon} className="size-5 xl:size-6" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block font-mono text-[9px] font-bold tracking-[0.16em] text-brand uppercase xl:text-[10px] 2xl:text-[11px]">
                          {category}
                        </span>
                        <span className="mt-0.5 block text-sm leading-snug font-medium text-ink xl:text-[15px] 2xl:text-base">
                          {message}
                        </span>
                      </span>
                      <ArrowUpRightIcon className="size-4 shrink-0 text-muted transition-colors group-hover:text-brand xl:size-5" />
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="shrink-0 border-t border-line bg-canvas px-4 py-3 sm:px-6 sm:py-4 xl:px-8 xl:py-5 2xl:py-6">
          <form
            className="mx-auto max-w-[760px] xl:max-w-[900px] 2xl:max-w-[1040px]"
            onSubmit={sendMessage}
          >
            {error && (
              <div
                role="alert"
                className="mb-2 flex items-start gap-2 rounded-lg border border-plum/40 bg-plum/10 px-3 py-2 text-xs text-plum xl:text-sm"
              >
                <AlertIcon className="mt-px size-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}
            {closed ? (
              <div className="flex flex-col items-center justify-between gap-3 rounded-xl border border-line bg-panel px-4 py-3 sm:flex-row">
                <p className="text-sm text-muted xl:text-base">
                  This session is closed. Start a new conversation to continue.
                </p>
                <button
                  type="button"
                  onClick={newConversation}
                  className="shrink-0 rounded-lg bg-brand px-4 py-2 text-sm font-bold text-[#0a0b08] transition hover:bg-brand-dark xl:px-5 xl:py-2.5 xl:text-base"
                >
                  Start a new conversation
                </button>
              </div>
            ) : (
              <>
                <div className="rounded-xl border border-line bg-panel p-2 transition focus-within:border-brand/50 focus-within:ring-2 focus-within:ring-brand/15 xl:p-2.5">
                  <label htmlFor="message" className="sr-only">
                    Message
                  </label>
                  <textarea
                    id="message"
                    ref={composer}
                    rows={1}
                    maxLength={2000}
                    value={draft}
                    disabled={busy}
                    onChange={(event) => setDraft(event.target.value)}
                    onKeyDown={(event) => {
                      if (
                        event.key === "Enter" &&
                        !event.shiftKey &&
                        !event.nativeEvent.isComposing
                      ) {
                        event.preventDefault();
                        event.currentTarget.form?.requestSubmit();
                      }
                    }}
                    placeholder="Ask a support question…"
                    className="block max-h-32 min-h-10 w-full resize-none bg-transparent px-2 pt-1.5 text-base leading-6 text-ink outline-none placeholder:text-muted focus-visible:outline-none disabled:opacity-50 sm:text-sm xl:max-h-40 xl:min-h-12 xl:px-3 xl:pt-2 xl:text-[15px] xl:leading-7 2xl:min-h-14 2xl:text-base supports-[field-sizing:content]:field-sizing-content"
                  />
                  <div className="mt-1 flex items-center gap-2 px-2 pb-0.5 xl:mt-2 xl:px-2.5">
                    {customerId ? (
                      <span className="hidden font-mono text-[9px] font-semibold tracking-[0.16em] text-muted uppercase sm:inline xl:text-[10px] 2xl:text-[11px]">
                        Enter to send <span aria-hidden="true">·</span>{" "}
                        Shift+Enter for new line
                      </span>
                    ) : (
                      <button
                        type="button"
                        className="inline-flex items-center gap-1.5 font-mono text-[9px] font-bold tracking-[0.14em] text-brand uppercase hover:underline xl:text-[10px] 2xl:text-[11px]"
                        onClick={() => {
                          setShowPanels(true);
                          requestAnimationFrame(() =>
                            document.getElementById("customer")?.focus(),
                          );
                        }}
                      >
                        <AlertIcon className="size-3" />
                        Choose a customer to start
                      </button>
                    )}
                    <span className="ml-auto font-mono text-[9px] text-muted tabular-nums xl:text-[10px]">
                      {draft.length} / 2,000
                    </span>
                    <button
                      type="submit"
                      disabled={!canSend}
                      aria-label="Send message"
                      className={`grid size-9 shrink-0 place-items-center rounded-lg transition xl:size-10 2xl:size-11 ${
                        canSend
                          ? "bg-brand text-[#0a0b08] hover:bg-brand-dark"
                          : "border border-line bg-panel-2 text-muted"
                      }`}
                    >
                      <ArrowUpIcon className="size-4 xl:size-5" />
                    </button>
                  </div>
                </div>
                <p className="mt-2 text-center font-mono text-[9px] font-semibold tracking-[0.18em] text-muted/70 uppercase xl:mt-3 xl:text-[10px] 2xl:text-[11px]">
                  {modes[mode].label} context <span aria-hidden="true">·</span>{" "}
                  Close session to save summary
                </p>
              </>
            )}
          </form>
        </div>
      </main>
    </div>
  );
}

function Message({
  user = false,
  children,
}: {
  user?: boolean;
  children: ReactNode;
}) {
  if (user) {
    return (
      <div className="flex justify-end">
        <div className="max-w-[85%] rounded-xl bg-brand px-4 py-2.5 text-sm leading-relaxed font-medium text-[#0a0b08] wrap-anywhere whitespace-pre-wrap xl:max-w-[80%] xl:px-5 xl:py-3 xl:text-[15px] 2xl:px-6 2xl:py-3.5 2xl:text-base">
          {children}
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-w-0 items-start gap-3 xl:gap-4">
      <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-lg bg-brand text-[#0a0b08] xl:size-8 2xl:size-9">
        <ChatIcon className="size-3.5 xl:size-4" />
      </span>
      <div className="min-w-0 max-w-[88%] rounded-xl border border-line bg-panel px-4 py-3 text-sm leading-relaxed text-ink wrap-anywhere whitespace-pre-wrap sm:max-w-[85%] xl:max-w-[82%] xl:px-5 xl:py-4 xl:text-[15px] 2xl:px-6 2xl:py-5 2xl:text-base">
        {children}
      </div>
    </div>
  );
}

function BrandMark({ className }: { className: string }) {
  return (
    <span
      aria-hidden="true"
      className={`grid shrink-0 place-items-center rounded-lg bg-brand text-[#0a0b08] shadow-[0_0_20px_-6px_rgba(201,255,77,0.6)] ${className}`}
    >
      <ChatIcon className="size-[56%]" />
    </span>
  );
}

function PromptIcon({
  name,
  className,
}: {
  name: PromptIconName;
  className?: string;
}) {
  const props = {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
    className,
  };
  switch (name) {
    case "card":
      return (
        <svg {...props}>
          <rect x="3" y="5" width="18" height="14" rx="2.5" />
          <path d="M3 10h18M7 15h3.5" />
        </svg>
      );
    case "bolt":
      return (
        <svg {...props}>
          <path d="M13 2.5 4.5 13.5H11l-1 8 8.5-11H12l1-8Z" />
        </svg>
      );
    case "user":
      return (
        <svg {...props}>
          <circle cx="12" cy="8" r="3.5" />
          <path d="M5 20c.7-3.2 3.5-5 7-5s6.3 1.8 7 5" />
        </svg>
      );
    case "refund":
      return (
        <svg {...props}>
          <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
          <path d="M3 3v5h5" />
        </svg>
      );
  }
}

function SvgIcon({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      {children}
    </svg>
  );
}

function ChatIcon({ className }: { className?: string }) {
  return (
    <SvgIcon className={className}>
      <path d="M4.5 5.5h15A1.5 1.5 0 0 1 21 7v9a1.5 1.5 0 0 1-1.5 1.5H11L6.5 21v-3.5h-2A1.5 1.5 0 0 1 3 16V7a1.5 1.5 0 0 1 1.5-1.5Z" />
      <path d="M7.5 10h9M7.5 13.5h5.5" />
    </SvgIcon>
  );
}

function SlidersIcon({ className }: { className?: string }) {
  return (
    <SvgIcon className={className}>
      <path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
      <circle cx="15" cy="7" r="2" />
      <circle cx="9" cy="17" r="2" />
    </SvgIcon>
  );
}

function PlusIcon({ className }: { className?: string }) {
  return (
    <SvgIcon className={className}>
      <path d="M12 5v14M5 12h14" />
    </SvgIcon>
  );
}

function BackIcon({ className }: { className?: string }) {
  return (
    <SvgIcon className={className}>
      <path d="M19 12H5M11 6l-6 6 6 6" />
    </SvgIcon>
  );
}

function ArrowUpIcon({ className }: { className?: string }) {
  return (
    <SvgIcon className={className}>
      <path d="M12 19V5M6 11l6-6 6 6" />
    </SvgIcon>
  );
}

function ArrowUpRightIcon({ className }: { className?: string }) {
  return (
    <SvgIcon className={className}>
      <path d="M7 17 17 7M8 7h9v9" />
    </SvgIcon>
  );
}

function ChevronDownIcon({ className }: { className?: string }) {
  return (
    <SvgIcon className={className}>
      <path d="m6 9 6 6 6-6" />
    </SvgIcon>
  );
}

function CheckIcon({ className }: { className?: string }) {
  return (
    <SvgIcon className={className}>
      <path d="m5 12.5 4.5 4.5L19 7.5" />
    </SvgIcon>
  );
}

function AlertIcon({ className }: { className?: string }) {
  return (
    <SvgIcon className={className}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 8v5M12 16.5v.01" />
    </SvgIcon>
  );
}

function CopyIcon({ className }: { className?: string }) {
  return (
    <SvgIcon className={className}>
      <rect x="9" y="9" width="11" height="11" rx="2" />
      <path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1" />
    </SvgIcon>
  );
}

function RefreshIcon({ className }: { className?: string }) {
  return (
    <SvgIcon className={className}>
      <path d="M4 12a8 8 0 0 1 13.66-5.66L20 8.5" />
      <path d="M20 4v4.5h-4.5" />
      <path d="M20 12a8 8 0 0 1-13.66 5.66L4 15.5" />
      <path d="M4 20v-4.5h4.5" />
    </SvgIcon>
  );
}
