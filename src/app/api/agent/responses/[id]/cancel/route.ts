import { agent } from "@/lib/fal-server";
import { jsonError, toSnapshot } from "@/lib/sse";

/** Stops a running task on fal (closing the stream alone would not). */
export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const view = await agent().responses.cancel(id);
    return Response.json({ snapshot: toSnapshot(view) });
  } catch (error) {
    return jsonError(error);
  }
}
