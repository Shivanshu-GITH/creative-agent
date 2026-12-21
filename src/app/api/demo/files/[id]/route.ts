import { demoFile } from "@/lib/demo-agent";
import { isDemo } from "@/lib/fal-server";

/** Serves a file uploaded in demo mode. Not available outside demo mode. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const file = isDemo() ? demoFile(id) : undefined;
  if (!file) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(file.data), {
    headers: { "Content-Type": file.type, "Cache-Control": "private, max-age=3600" },
  });
}
