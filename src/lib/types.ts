// Types shared by the server routes and the browser. Only type imports from
// the SDK appear here, so nothing from @fal-ai/client is bundled for the browser.
import type {
  AgentAnswer,
  AgentArtifact,
  AgentInputRequest,
  AgentOutputItem,
  AgentResponse,
} from "@fal-ai/client";

export type { AgentAnswer, AgentArtifact, AgentInputRequest, AgentOutputItem };

/**
 * A response snapshot as sent to the browser. The SDK's convenience fields
 * (output_text, artifacts, pending_inputs) are getters that JSON.stringify
 * drops, so the server copies them in explicitly.
 */
export type Snapshot = AgentResponse & {
  output_text: string;
  artifacts: AgentArtifact[];
  pending_inputs: AgentInputRequest[];
};

/** Something the user attached to a message. */
export type Attachment =
  | { kind: "image"; url: string; name: string }
  | { kind: "file"; url: string; name: string; mimeType: string }
  | { kind: "artifact"; artifactId: string; name: string; previewUrl?: string; mediaType?: string };

/** Body of POST /api/agent/respond. */
export type RespondBody = {
  conversationId?: string;
  text: string;
  attachments?: Attachment[];
  idempotencyKey: string;
};

/** Body of POST /api/agent/responses/[id]/answer. */
export type AnswerBody = {
  inputRequestId: string;
  answer: AgentAnswer;
  idempotencyKey: string;
};

/** One server-sent event on our stream routes. */
export type StreamEvent =
  | { type: "accepted"; responseId: string; conversationId: string }
  | { type: "snapshot"; snapshot: Snapshot }
  | { type: "error"; error: UserFacingError };

/** An error written for the person using the app, not for a developer. */
export type UserFacingError = {
  title: string;
  detail: string;
  retryable: boolean;
  code?: string;
};

/** A past turn rebuilt from conversation history. */
export type HistoryTurn =
  | { role: "user"; id: string; text: string; attachments: Attachment[] }
  | { role: "answer"; id: string; inputRequestId: string; summary: string }
  | { role: "agent"; id: string; responseId: string; output: AgentOutputItem[] };
