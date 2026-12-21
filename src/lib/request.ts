import type { AgentRequest } from "@fal-ai/client";
import type { Attachment, RespondBody } from "./types";

export const MAX_TEXT = 4000;
export const MAX_ATTACHMENTS = 4;

export class InvalidRequestError extends Error {
  name = "InvalidRequestError";
  status = 400;
}

function isHttpsUrl(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try {
    const url = new URL(value);
    // Demo uploads are served by this app, which is plain http on localhost.
    if (process.env.DEMO_MODE === "1" && url.protocol === "http:" && url.hostname === "localhost") return true;
    return url.protocol === "https:";
  } catch {
    return false;
  }
}

/** Checks the browser's body before anything is sent to fal. */
export function parseRespondBody(raw: unknown): RespondBody {
  const body = (raw ?? {}) as Partial<RespondBody>;
  const text = typeof body.text === "string" ? body.text.trim() : "";
  const attachments = Array.isArray(body.attachments) ? body.attachments : [];

  if (!text && attachments.length === 0) {
    throw new InvalidRequestError("Type what you'd like to create.");
  }
  if (text.length > MAX_TEXT) {
    throw new InvalidRequestError(`Keep your message under ${MAX_TEXT} characters.`);
  }
  if (attachments.length > MAX_ATTACHMENTS) {
    throw new InvalidRequestError(`Attach at most ${MAX_ATTACHMENTS} files per message.`);
  }
  for (const a of attachments as Attachment[]) {
    if (a.kind === "artifact") {
      if (typeof a.artifactId !== "string" || !a.artifactId) {
        throw new InvalidRequestError("An attached result is missing its ID.");
      }
    } else if (a.kind === "image" || a.kind === "file") {
      if (!isHttpsUrl(a.url)) {
        throw new InvalidRequestError("Attached links must start with https://");
      }
    } else {
      throw new InvalidRequestError("Unknown attachment type.");
    }
  }
  if (typeof body.idempotencyKey !== "string" || !body.idempotencyKey || body.idempotencyKey.length > 200) {
    throw new InvalidRequestError("Missing request key.");
  }
  if (body.conversationId !== undefined && typeof body.conversationId !== "string") {
    throw new InvalidRequestError("Invalid conversation.");
  }

  return {
    text,
    attachments: attachments as Attachment[],
    idempotencyKey: body.idempotencyKey,
    conversationId: body.conversationId || undefined,
  };
}

/** Converts our message format into the SDK's request input. */
export function toAgentRequest(body: RespondBody): AgentRequest {
  const attachments = body.attachments ?? [];
  const fal = { on_ambiguity: "ask" as const };

  if (attachments.length === 0) {
    return body.conversationId
      ? { conversation: body.conversationId, input: body.text, fal }
      : { input: body.text, fal };
  }

  type Part = Extract<AgentRequest["input"], unknown[]>[0]["content"][number];
  const content: Part[] = [];
  if (body.text) content.push({ type: "input_text", text: body.text });
  for (const a of attachments) {
    if (a.kind === "image") content.push({ type: "input_image", image_url: a.url });
    else if (a.kind === "file") content.push({ type: "input_file", file_url: a.url, mime_type: a.mimeType });
    else content.push({ type: "fal.input_artifact", artifact_id: a.artifactId });
  }
  // An attachment with no text still needs an instruction for the agent.
  if (!body.text) content.unshift({ type: "input_text", text: "Here is my reference." });

  const input: AgentRequest["input"] = [{ role: "user", content }];
  return body.conversationId
    ? { conversation: body.conversationId, input, fal }
    : { input, fal };
}
