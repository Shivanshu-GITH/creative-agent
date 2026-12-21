import { demoUpload } from "@/lib/demo-agent";
import { fal, isDemo } from "@/lib/fal-server";
import { checkUpload, visitorId } from "@/lib/limits";
import { InvalidRequestError } from "@/lib/request";
import { jsonError } from "@/lib/sse";

// Hosting platforms cap request bodies (about 4.5 MB on Vercel), so larger
// videos are attached by pasting a link instead. Direct browser-to-storage
// uploads are listed in Version 2.
const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
const ALLOWED = /^(image\/(png|jpeg|webp|gif)|video\/(mp4|webm|quicktime))$/;

/** Stores a user's image or video on fal storage and returns its URL. */
export async function POST(request: Request) {
  try {
    checkUpload(visitorId(request));
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) throw new InvalidRequestError("Choose a file to upload.");
    if (!ALLOWED.test(file.type)) {
      throw new InvalidRequestError("Upload a PNG, JPG, WebP or GIF image, or an MP4, WebM or MOV video.");
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      throw new InvalidRequestError(
        "That file is over 4 MB. For a bigger video, upload it somewhere public and paste the link instead.",
      );
    }
    const url = isDemo() ? await demoUpload(file, new URL(request.url).origin) : await fal().storage.upload(file);
    return Response.json({ url, name: file.name, mimeType: file.type });
  } catch (error) {
    return jsonError(error);
  }
}
