import { agent } from "@/lib/fal-server";
import { jsonError } from "@/lib/sse";

/** Generation count and cost of a conversation, for the spend chip. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const summary = await agent().conversations.generationSummary(id);
    const counts = summary.counts;
    return Response.json({
      generations: counts.image + counts.video + counts.audio + counts.model3d,
      // fal reports billionths of a US dollar.
      usd: summary.totalCostNanoUsd / 1_000_000_000,
      unpriced: summary.unpricedRequestCount,
    });
  } catch (error) {
    return jsonError(error);
  }
}
