"use client";

import { useEffect, useState } from "react";
import type { AgentArtifact, Attachment } from "@/lib/types";

/** Picks the file to show: the primary one, else the first. */
function mainFile(artifact: AgentArtifact) {
  const files = artifact.files ?? [];
  return files.find((f) => f.role === "primary" || f.role === "output") ?? files[0];
}

function extension(mime: string) {
  const sub = mime.split("/")[1] ?? "bin";
  return sub === "jpeg" ? "jpg" : sub === "quicktime" ? "mov" : sub.split("+")[0];
}

/** Downloads through a blob so the browser saves the file instead of opening it. */
async function download(url: string, name: string) {
  try {
    const blob = await (await fetch(url)).blob();
    const href = URL.createObjectURL(blob);
    const a = Object.assign(document.createElement("a"), { href, download: name });
    a.click();
    URL.revokeObjectURL(href);
  } catch {
    window.open(url, "_blank", "noopener");
  }
}

export function MediaCard({
  artifact,
  onEdit,
}: {
  artifact: AgentArtifact;
  onEdit: (attachment: Attachment) => void;
}) {
  const [open, setOpen] = useState(false);
  const [broken, setBroken] = useState(false);
  const file = mainFile(artifact);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  if (!file) return null;
  const type = artifact.media_type ?? file.mime_type.split("/")[0];
  const name = `creative-agent-${artifact.id.slice(-8)}.${extension(file.mime_type)}`;

  if (broken) {
    return (
      <div className="rounded-xl border border-white/10 bg-white/5 p-4 text-sm text-zinc-400">
        This result&apos;s file is no longer available to show.
      </div>
    );
  }

  let media: React.ReactNode;
  if (type === "image") {
    media = (
      <button type="button" onClick={() => setOpen(true)} className="block w-full cursor-zoom-in" aria-label="Open full size">
        {/* eslint-disable-next-line @next/next/no-img-element -- fal URLs are remote and change per result */}
        <img src={file.url} alt="Generated image" onError={() => setBroken(true)} className="max-h-[420px] w-full object-contain" />
      </button>
    );
  } else if (type === "video") {
    media = <video src={file.url} controls playsInline loop className="max-h-[420px] w-full bg-black" onError={() => setBroken(true)} />;
  } else if (type === "audio") {
    media = <audio src={file.url} controls className="w-full p-3" />;
  } else {
    media = (
      <a href={file.url} target="_blank" rel="noreferrer" className="block p-4 text-sm text-violet-300 underline">
        Open {type} file
      </a>
    );
  }

  const canEdit = type === "image" || type === "video";

  return (
    <figure className="overflow-hidden rounded-xl border border-white/10 bg-black/40">
      {media}
      <figcaption className="flex flex-wrap items-center gap-2 border-t border-white/10 px-3 py-2 text-xs">
        <span className="mr-auto capitalize text-zinc-400">{type}</span>
        {canEdit && (
          <button
            type="button"
            onClick={() =>
              onEdit({ kind: "artifact", artifactId: artifact.id, name: `This ${type}`, previewUrl: file.url, mediaType: type })
            }
            className="rounded-md bg-violet-500/20 px-2.5 py-1 font-medium text-violet-200 hover:bg-violet-500/30"
          >
            Edit this
          </button>
        )}
        <button
          type="button"
          onClick={() => download(file.url, name)}
          className="rounded-md bg-white/10 px-2.5 py-1 font-medium text-zinc-200 hover:bg-white/20"
        >
          Download
        </button>
      </figcaption>

      {open && type === "image" && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Full size image"
          onClick={() => setOpen(false)}
          className="fixed inset-0 z-50 flex cursor-zoom-out items-center justify-center bg-black/90 p-6"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={file.url} alt="Generated image, full size" className="max-h-full max-w-full object-contain" />
          <button type="button" onClick={() => setOpen(false)} className="absolute right-4 top-4 rounded-full bg-white/10 px-3 py-1 text-sm text-white">
            Close
          </button>
        </div>
      )}
    </figure>
  );
}
