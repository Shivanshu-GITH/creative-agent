"use client";

import { useState } from "react";
import type { AgentAnswer, AgentInputRequest } from "@/lib/types";

type Props = {
  request: AgentInputRequest;
  /** True when this request is still waiting on the user in a live task. */
  pending: boolean;
  /** The answer given in this session, if any. */
  answered?: string;
  onAnswer: (answer: AgentAnswer, summary: string, key: string) => void;
};

/** Shows the agent's question or approval request, and the answer once given. */
export function InputRequestCard({ request, pending, answered, onAnswer }: Props) {
  // One key per card, reused if the user clicks again after a network error,
  // so fal never records the same answer twice.
  const [key] = useState(() => crypto.randomUUID());
  const [selected, setSelected] = useState<Record<string, string[]>>({});
  const [texts, setTexts] = useState<Record<string, string>>({});
  const open = pending && !answered;

  const closedNote =
    answered ??
    (request.status === "answered"
      ? "Answered"
      : request.status === "expired"
        ? "This question expired"
        : request.status === "pending"
          ? "Waiting for an answer"
          : "Closed");

  if (request.kind === "approval") {
    return (
      <div className="rounded-xl border border-amber-400/30 bg-amber-400/5 p-4">
        <p className="text-sm text-zinc-100">{request.prompt || "The agent needs your approval to continue."}</p>
        {open ? (
          <div className="mt-3 flex gap-2">
            {request.accepted_answers.includes("approve") && (
              <button
                type="button"
                onClick={() => onAnswer({ kind: "approval", decision: "approve" }, "Approved", key)}
                className="rounded-lg bg-amber-400 px-4 py-1.5 text-sm font-semibold text-black hover:bg-amber-300"
              >
                Approve
              </button>
            )}
            {request.accepted_answers.includes("reject") && (
              <button
                type="button"
                onClick={() => onAnswer({ kind: "approval", decision: "reject" }, "Declined", key)}
                className="rounded-lg bg-white/10 px-4 py-1.5 text-sm font-medium text-zinc-100 hover:bg-white/20"
              >
                Decline
              </button>
            )}
          </div>
        ) : (
          <p className="mt-2 text-xs text-zinc-400">{closedNote}</p>
        )}
      </div>
    );
  }

  const toggle = (questionId: string, optionId: string, multiple: boolean) =>
    setSelected((all) => {
      const current = all[questionId] ?? [];
      const next = multiple
        ? current.includes(optionId)
          ? current.filter((id) => id !== optionId)
          : [...current, optionId]
        : [optionId];
      return { ...all, [questionId]: next };
    });

  const ready = request.questions.every(
    (q) => (selected[q.id]?.length ?? 0) > 0 || (q.allow_text && texts[q.id]?.trim()),
  );

  const submit = () => {
    if (!ready) return;
    const answers = request.questions.map((q) => ({
      question_id: q.id,
      selected_option_ids: selected[q.id] ?? [],
      ...(texts[q.id]?.trim() ? { text: texts[q.id].trim() } : {}),
    }));
    const summary = request.questions
      .map((q) => {
        const labels = (selected[q.id] ?? []).map((id) => q.options.find((o) => o.id === id)?.label ?? id);
        return [...labels, texts[q.id]?.trim()].filter(Boolean).join(", ");
      })
      .join(" · ");
    onAnswer({ kind: "answers", answers }, summary, key);
  };

  return (
    <div className="rounded-xl border border-violet-400/30 bg-violet-400/5 p-4">
      {request.prompt && <p className="mb-3 text-sm text-zinc-100">{request.prompt}</p>}
      <div className="space-y-4">
        {request.questions.map((q) => (
          <fieldset key={q.id} disabled={!open}>
            <legend className="mb-2 text-sm font-medium text-zinc-100">{q.text}</legend>
            <div className="flex flex-wrap gap-2">
              {q.options.map((o) => {
                const on = selected[q.id]?.includes(o.id);
                return (
                  <button
                    key={o.id}
                    type="button"
                    title={o.description}
                    aria-pressed={on}
                    onClick={() => toggle(q.id, o.id, q.multiple)}
                    className={`rounded-full border px-3 py-1.5 text-sm transition disabled:opacity-60 ${
                      on ? "border-violet-300 bg-violet-400/30 text-white" : "border-white/15 bg-white/5 text-zinc-200 hover:bg-white/10"
                    }`}
                  >
                    {o.label}
                  </button>
                );
              })}
            </div>
            {q.allow_text && open && (
              <input
                value={texts[q.id] ?? ""}
                onChange={(e) => setTexts((all) => ({ ...all, [q.id]: e.target.value }))}
                onKeyDown={(e) => e.key === "Enter" && submit()}
                placeholder={q.options.length ? "Or type your own answer" : "Type your answer"}
                className="mt-2 w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-violet-400 focus:outline-none"
              />
            )}
          </fieldset>
        ))}
      </div>
      {open ? (
        <button
          type="button"
          onClick={submit}
          disabled={!ready}
          className="mt-4 rounded-lg bg-violet-500 px-4 py-1.5 text-sm font-semibold text-white hover:bg-violet-400 disabled:cursor-not-allowed disabled:opacity-40"
        >
          Continue
        </button>
      ) : (
        <p className="mt-3 text-xs text-zinc-400">{closedNote}</p>
      )}
    </div>
  );
}
