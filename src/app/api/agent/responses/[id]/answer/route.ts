import type { AgentAnswer } from "@fal-ai/client";
import { agent } from "@/lib/fal-server";
import { InvalidRequestError } from "@/lib/request";
import { jsonError, toSnapshot } from "@/lib/sse";

function parseAnswer(raw: unknown) {
  const body = (raw ?? {}) as { inputRequestId?: unknown; answer?: AgentAnswer; idempotencyKey?: unknown };
  if (typeof body.inputRequestId !== "string" || !body.inputRequestId) {
    throw new InvalidRequestError("Missing question ID.");
  }
  if (typeof body.idempotencyKey !== "string" || !body.idempotencyKey) {
    throw new InvalidRequestError("Missing request key.");
  }
  const answer = body.answer;
  if (answer?.kind === "approval") {
    if (answer.decision !== "approve" && answer.decision !== "reject") {
      throw new InvalidRequestError("Choose approve or reject.");
    }
  } else if (answer?.kind === "answers") {
    if (!Array.isArray(answer.answers) || answer.answers.length === 0) {
      throw new InvalidRequestError("Answer the question first.");
    }
  } else {
    throw new InvalidRequestError("Unknown answer type.");
  }
  return { inputRequestId: body.inputRequestId, answer, idempotencyKey: body.idempotencyKey };
}

/** Answers a question or approval. The browser then reconnects to the stream. */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const body = parseAnswer(await request.json());
    const view = await agent().responses.answer(
      id,
      { input_request_id: body.inputRequestId, answer: body.answer },
      { idempotencyKey: body.idempotencyKey },
    );
    return Response.json({ snapshot: toSnapshot(view) });
  } catch (error) {
    return jsonError(error);
  }
}
