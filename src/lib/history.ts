import type {
  AgentConversationItem,
  AgentInputRequest,
  AgentOutputItem,
} from "@fal-ai/client";
import type { Attachment, HistoryTurn } from "./types";

/** Short label for a URL, used as an attachment name. */
function nameFromUrl(url: string) {
  try {
    const last = new URL(url).pathname.split("/").filter(Boolean).pop();
    return last ? decodeURIComponent(last).slice(0, 40) : "link";
  } catch {
    return "link";
  }
}

/** Finds the first file URL of an artifact, to show a thumbnail for references. */
function artifactPreview(outputs: Map<string, AgentOutputItem>, artifactId: string) {
  const item = outputs.get(artifactId);
  if (item?.type !== "fal.artifact") return {};
  return { previewUrl: item.files?.[0]?.url, mediaType: item.media_type };
}

function describeAnswer(
  item: Extract<AgentConversationItem, { type: "answer" }>,
  requests: Map<string, AgentInputRequest>,
) {
  const answer = item.answer;
  if (answer.kind === "approval") {
    return answer.decision === "approve" ? "Approved" : "Declined";
  }
  const request = requests.get(item.input_request_id);
  const parts = answer.answers.map((a) => {
    const question =
      request?.kind === "clarification"
        ? request.questions.find((q) => q.id === a.question_id)
        : undefined;
    const labels = a.selected_option_ids.map(
      (id) => question?.options.find((o) => o.id === id)?.label ?? id,
    );
    return [...labels, a.text].filter(Boolean).join(", ");
  });
  return parts.filter(Boolean).join(" · ") || "Answered";
}

/**
 * Rebuilds the chat thread from a conversation's history items.
 * User inputs become user turns, answers become small answer turns, and the
 * output items of each response are grouped into one agent turn, so the same
 * renderer is used for live and past conversations.
 */
export function buildTurns(items: AgentConversationItem[]): HistoryTurn[] {
  const sorted = [...items].sort((a, b) => a.sequence_number - b.sequence_number);

  // First pass: index every output item and input request by ID.
  const outputs = new Map<string, AgentOutputItem>();
  const requests = new Map<string, AgentInputRequest>();
  const answered = new Set<string>();
  for (const item of sorted) {
    if (item.type === "answer") answered.add(item.input_request_id);
    if (item.type !== "output") continue;
    outputs.set(item.item.id, item.item);
    if (item.item.type === "fal.input_request") requests.set(item.item.id, item.item);
  }

  const turns: HistoryTurn[] = [];
  const agentTurns = new Map<string, Extract<HistoryTurn, { role: "agent" }>>();

  for (const item of sorted) {
    if (item.type === "input") {
      const input = item.input;
      if (typeof input === "string") {
        turns.push({ role: "user", id: item.id, text: input, attachments: [] });
        continue;
      }
      const texts: string[] = [];
      const attachments: Attachment[] = [];
      for (const part of input[0]?.content ?? []) {
        if (part.type === "input_text") texts.push(part.text);
        else if (part.type === "input_image")
          attachments.push({ kind: "image", url: part.image_url, name: nameFromUrl(part.image_url) });
        else if (part.type === "input_file")
          attachments.push({
            kind: "file",
            url: part.file_url,
            name: nameFromUrl(part.file_url),
            mimeType: part.mime_type ?? "application/octet-stream",
          });
        else
          attachments.push({
            kind: "artifact",
            artifactId: part.artifact_id,
            name: "Earlier result",
            ...artifactPreview(outputs, part.artifact_id),
          });
      }
      turns.push({ role: "user", id: item.id, text: texts.join("\n"), attachments });
    } else if (item.type === "answer") {
      turns.push({
        role: "answer",
        id: item.id,
        inputRequestId: item.input_request_id,
        summary: describeAnswer(item, requests),
      });
    } else {
      const responseId = item.response_id ?? "unknown";
      let turn = agentTurns.get(responseId);
      // Start a new agent turn for each response, and also after an answer,
      // so the agent's reply to an answer appears below it.
      if (!turn || turns[turns.length - 1] !== turn) {
        turn = { role: "agent", id: `${responseId}:${item.id}`, responseId, output: [] };
        agentTurns.set(responseId, turn);
        turns.push(turn);
      }
      // A question stored before it was answered still says "pending";
      // the saved answer is the proof it was answered.
      let output = item.item;
      if (output.type === "fal.input_request" && output.status === "pending" && answered.has(output.id)) {
        output = { ...output, status: "answered" };
      }
      // Later revisions of the same item replace earlier ones.
      const existing = turn.output.findIndex((o) => o.id === output.id);
      if (existing >= 0) turn.output[existing] = output;
      else turn.output.push(output);
    }
  }
  return turns;
}

/** A title for the sidebar, from the first user message. */
export function titleFromText(text: string) {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return "Untitled chat";
  return clean.length > 48 ? `${clean.slice(0, 45)}…` : clean;
}
