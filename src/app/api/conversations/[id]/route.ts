import type { AgentConversationItem } from "@fal-ai/client";
import { agent } from "@/lib/fal-server";
import { buildTurns } from "@/lib/history";
import { InvalidRequestError } from "@/lib/request";
import { jsonError } from "@/lib/sse";

type Ctx = { params: Promise<{ id: string }> };

/** Reads a conversation's full history and rebuilds it as chat turns. */
export async function GET(_request: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    const client = agent();
    const conversation = await client.conversations.retrieve(id);

    const items: AgentConversationItem[] = [];
    let cursor: string | undefined;
    // A 409 means the history changed while paging: start again, at most twice.
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        items.length = 0;
        cursor = undefined;
        do {
          const page = await client.conversations.items.list(id, { cursor, limit: 100 });
          items.push(...page.data);
          cursor = page.next_cursor ?? undefined;
        } while (cursor);
        break;
      } catch (error) {
        if ((error as { status?: number }).status !== 409 || attempt === 2) throw error;
      }
    }

    return Response.json({
      id: conversation.id,
      title: conversation.title,
      activeResponseIds: conversation.active_response_ids,
      turns: buildTurns(items),
    });
  } catch (error) {
    return jsonError(error);
  }
}

/** Renames a conversation. */
export async function PATCH(request: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    const { title } = (await request.json()) as { title?: unknown };
    if (typeof title !== "string" || !title.trim()) {
      throw new InvalidRequestError("A title can't be empty.");
    }
    const updated = await agent().conversations.update(id, { title: title.trim().slice(0, 120) });
    return Response.json({ id: updated.id, title: updated.title });
  } catch (error) {
    return jsonError(error);
  }
}

/** Deletes a conversation. fal may need a second call while work stops. */
export async function DELETE(_request: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    let result = await agent().conversations.delete(id);
    if (!result.deleted) result = await agent().conversations.delete(id);
    return Response.json({ deleted: result.deleted });
  } catch (error) {
    return jsonError(error);
  }
}
