"use client";

import ReactMarkdown from "react-markdown";
import type { AgentOutputItem } from "@fal-ai/client";
import { currentActivity, type AgentTurn } from "@/lib/turns";
import type { AgentAnswer, Attachment } from "@/lib/types";
import { InputRequestCard } from "./InputRequestCard";
import { MediaCard } from "./MediaCard";

type Props = {
  turn: AgentTurn;
  isLast: boolean;
  onAnswer: (turn: AgentTurn, inputRequestId: string, answer: AgentAnswer, summary: string, key: string) => void;
  onEdit: (attachment: Attachment) => void;
  onRetry: (turn: AgentTurn) => void;
};

type Message = Extract<AgentOutputItem, { type: "message" }>;
type Operation = Extract<AgentOutputItem, { type: "fal.operation" }>;

function MessageView({ item }: { item: Message }) {
  return (
    <div className="space-y-3">
      {item.content.map((part, i) => {
        if (part.type === "output_text") {
          return (
            <div key={i} className="prose-chat">
              <ReactMarkdown>{part.text}</ReactMarkdown>
            </div>
          );
        }
        if (part.kind === "plan") {
          const data = part.data as { title?: string; steps?: { id: string; label: string; detail?: string }[] };
          return (
            <div key={part.id} className="rounded-xl border border-white/10 bg-white/5 p-4">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-zinc-400">{data.title || "Plan"}</p>
              <ol className="list-decimal space-y-1 pl-5 text-sm text-zinc-200">
                {(data.steps ?? []).map((s) => (
                  <li key={s.id}>
                    {s.label}
                    {s.detail && <span className="text-zinc-400"> · {s.detail}</span>}
                  </li>
                ))}
              </ol>
            </div>
          );
        }
        // A block kind this app doesn't know yet: show fal's readable fallback.
        return part.fallback_text ? (
          <div key={part.id} className="prose-chat">
            <ReactMarkdown>{part.fallback_text}</ReactMarkdown>
          </div>
        ) : null;
      })}
    </div>
  );
}

function OperationView({ item }: { item: Operation }) {
  const running = item.status === "queued" || item.status === "in_progress";
  const p = item.progress;
  const percent = p?.total ? Math.round((p.completed / p.total) * 100) : null;
  const label =
    item.status === "failed"
      ? "Failed"
      : item.status === "cancelled"
        ? "Stopped"
        : item.status === "completed"
          ? "Done"
          : item.status === "queued"
            ? "Waiting"
            : percent !== null
              ? `${percent}%`
              : "Working";

  return (
    <div className="rounded-xl border border-white/10 bg-white/5 px-4 py-3">
      <div className="flex items-center gap-3 text-sm">
        {running ? (
          <span className="h-2 w-2 animate-pulse rounded-full bg-violet-400" aria-hidden />
        ) : (
          <span className={`h-2 w-2 rounded-full ${item.status === "completed" ? "bg-emerald-400" : "bg-red-400"}`} aria-hidden />
        )}
        <span className="mr-auto text-zinc-200">{item.name || "Generating"}</span>
        <span className="text-xs text-zinc-400">{label}</span>
      </div>
      {running && (
        <div className="mt-2 h-1 overflow-hidden rounded-full bg-white/10">
          <div
            className={`h-full rounded-full bg-violet-400 ${percent === null ? "w-1/3 animate-[slide_1.4s_ease-in-out_infinite]" : "transition-all"}`}
            style={percent === null ? undefined : { width: `${percent}%` }}
          />
        </div>
      )}
      {p?.message && running && <p className="mt-1.5 text-xs text-zinc-400">{p.message}</p>}
      {item.error && <p className="mt-1.5 text-xs text-red-300">{item.error.message}</p>}
    </div>
  );
}

export function AgentTurnView({ turn, isLast, onAnswer, onEdit, onRetry }: Props) {
  const activity = currentActivity(turn);
  const nothingYet = turn.output.length === 0;
  const waitingOnUser = turn.phase === "waiting_for_input";

  return (
    <div className="space-y-3">
      {turn.output.map((item) => {
        switch (item.type) {
          case "message":
            return <MessageView key={item.id} item={item} />;
          case "fal.operation":
            return <OperationView key={item.id} item={item} />;
          case "fal.artifact":
            return <MediaCard key={item.id} artifact={item} onEdit={onEdit} />;
          case "fal.input_request":
            return (
              <InputRequestCard
                key={item.id}
                request={item}
                pending={isLast && turn.pendingInputIds.includes(item.id)}
                answered={turn.answers[item.id]}
                onAnswer={(answer, summary, key) => onAnswer(turn, item.id, answer, summary, key)}
              />
            );
        }
      })}

      {turn.live && !waitingOnUser && (
        <div className="flex items-center gap-2 text-sm text-zinc-400" role="status" aria-live="polite">
          <span className="flex gap-1" aria-hidden>
            <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-zinc-400 [animation-delay:-0.3s]" />
            <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-zinc-400 [animation-delay:-0.15s]" />
            <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-zinc-400" />
          </span>
          {turn.reconnecting ? "Reconnecting…" : activity ?? (nothingYet ? "Thinking…" : "Working…")}
        </div>
      )}

      {turn.status === "cancelled" && !turn.live && (
        <p className="text-xs text-zinc-500">Stopped. Anything already made is kept above.</p>
      )}
      {turn.status === "incomplete" && !turn.live && (
        <p className="text-xs text-zinc-500">The agent stopped before finishing this task.</p>
      )}

      {turn.error && (
        <div role="alert" className="rounded-xl border border-red-400/30 bg-red-400/5 p-4">
          <p className="text-sm font-medium text-red-200">{turn.error.title}</p>
          <p className="mt-1 text-sm text-zinc-300">{turn.error.detail}</p>
          {turn.error.retryable && turn.request && isLast && !turn.live && (
            <button
              type="button"
              onClick={() => onRetry(turn)}
              className="mt-3 rounded-lg bg-white/10 px-3 py-1.5 text-sm font-medium text-zinc-100 hover:bg-white/20"
            >
              Try again
            </button>
          )}
        </div>
      )}
    </div>
  );
}
