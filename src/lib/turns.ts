import type { AgentActivity, AgentOutputItem, AgentStatus } from "@fal-ai/client";
import { executionError } from "./errors";
import type { Attachment, HistoryTurn, Snapshot, UserFacingError } from "./types";

export type UserTurn = Extract<HistoryTurn, { role: "user" }>;
export type AnswerTurn = Extract<HistoryTurn, { role: "answer" }>;

/** One agent reply in the thread, live or loaded from history. */
export type AgentTurn = {
  role: "agent";
  id: string;
  responseId?: string;
  output: AgentOutputItem[];
  status?: AgentStatus;
  phase?: Snapshot["fal"]["phase"];
  pendingInputIds: string[];
  activities: AgentActivity[];
  /** True while this turn is connected to a running task. */
  live: boolean;
  reconnecting?: boolean;
  error?: UserFacingError;
  /** What the user asked, so a failed task can be tried again. */
  request?: { text: string; attachments: Attachment[] };
  /** Answers given in this session, keyed by input request ID. */
  answers: Record<string, string>;
};

export type Turn = UserTurn | AnswerTurn | AgentTurn;

export function emptyAgentTurn(id: string, request?: AgentTurn["request"]): AgentTurn {
  return { role: "agent", id, output: [], pendingInputIds: [], activities: [], live: true, answers: {}, request };
}

/** Converts a history turn into a turn the thread can render. */
export function fromHistory(turn: HistoryTurn): Turn {
  if (turn.role !== "agent") return turn;
  return {
    role: "agent",
    id: turn.id,
    responseId: turn.responseId,
    output: turn.output,
    pendingInputIds: [],
    activities: [],
    live: false,
    answers: {},
  };
}

/**
 * Applies a complete snapshot to a turn. Snapshots replace state; they are
 * never appended, because each one already contains everything so far.
 */
export function applySnapshot(turn: AgentTurn, s: Snapshot): AgentTurn {
  const failed = s.status === "failed" && s.error ? executionError(s.error) : undefined;
  return {
    ...turn,
    responseId: s.id,
    output: s.output,
    status: s.status,
    phase: s.fal.phase,
    pendingInputIds: s.fal.pending_input_ids ?? [],
    activities: s.fal.activities ?? [],
    error: failed,
    reconnecting: false,
  };
}

/** The label to show while the agent works, from its newest running activity. */
export function currentActivity(turn: AgentTurn): string | null {
  const running = turn.activities.filter((a) => a.status === "running");
  const latest = running[running.length - 1];
  if (latest?.label) return latest.label;
  if (turn.phase === "queued") return "Waiting to start…";
  return null;
}

/** Media results in a turn, newest last. */
export function artifactsOf(turn: AgentTurn) {
  return turn.output.filter((o) => o.type === "fal.artifact");
}
