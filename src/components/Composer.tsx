"use client";

import { useEffect, useRef, useState } from "react";
import { demoFetch } from "@/lib/demo-api";
import { errorFrom } from "@/lib/sse-client";
import type { Attachment } from "@/lib/types";

type Props = {
  demo: boolean;
  busy: boolean;
  attachments: Attachment[];
  setAttachments: (update: (all: Attachment[]) => Attachment[]) => void;
  onSend: (text: string, attachments: Attachment[]) => void;
  onStop: () => void;
  draft: string;
  setDraft: (text: string) => void;
};

const MAX_ATTACHMENTS = 4;

function looksLikeImage(url: string) {
  return /\.(png|jpe?g|webp|gif|avif)(\?|$)/i.test(url);
}
function looksLikeVideo(url: string) {
  return /\.(mp4|webm|mov)(\?|$)/i.test(url);
}

function Chip({ attachment, onRemove }: { attachment: Attachment; onRemove: () => void }) {
  const preview =
    attachment.kind === "image" ? attachment.url : attachment.kind === "artifact" ? attachment.previewUrl : undefined;
  const isVideo =
    (attachment.kind === "file" && attachment.mimeType.startsWith("video/")) ||
    (attachment.kind === "artifact" && attachment.mediaType === "video");
  return (
    <span className="flex items-center gap-2 rounded-lg border border-white/10 bg-white/5 py-1 pl-1 pr-2 text-xs text-zinc-200">
      {preview && !isVideo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={preview} alt="" className="h-8 w-8 rounded object-cover" />
      ) : (
        <span className="flex h-8 w-8 items-center justify-center rounded bg-white/10 text-[10px] uppercase text-zinc-400">
          {isVideo ? "Video" : "File"}
        </span>
      )}
      <span className="max-w-[140px] truncate">{attachment.name}</span>
      <button type="button" onClick={onRemove} aria-label={`Remove ${attachment.name}`} className="text-zinc-400 hover:text-white">
        ✕
      </button>
    </span>
  );
}

export function Composer({ demo, busy, attachments, setAttachments, onSend, onStop, draft, setDraft }: Props) {
  const [uploading, setUploading] = useState(0);
  const [linkOpen, setLinkOpen] = useState(false);
  const [link, setLink] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);

  // Grow the box with its content, up to a limit.
  useEffect(() => {
    const el = textarea.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }, [draft]);

  const room = MAX_ATTACHMENTS - attachments.length;

  async function upload(files: FileList | File[]) {
    setNotice(null);
    const list = Array.from(files).slice(0, Math.max(room, 0));
    if (files.length > list.length) setNotice(`You can attach up to ${MAX_ATTACHMENTS} files.`);
    for (const file of list) {
      setUploading((n) => n + 1);
      try {
        const form = new FormData();
        form.append("file", file);
        const init = { method: "POST", body: form };
        const res = demo ? await demoFetch("/api/upload", init) : await fetch("/api/upload", init);
        if (!res.ok) {
          setNotice((await errorFrom(res)).detail);
          continue;
        }
        const { url, name, mimeType } = (await res.json()) as { url: string; name: string; mimeType: string };
        setAttachments((all) => [
          ...all,
          mimeType.startsWith("image/") ? { kind: "image", url, name } : { kind: "file", url, name, mimeType },
        ]);
      } catch {
        setNotice("The upload didn't go through. Check your connection and try again.");
      } finally {
        setUploading((n) => n - 1);
      }
    }
  }

  function addLink() {
    const url = link.trim();
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      setNotice("That doesn't look like a link. It should start with https://");
      return;
    }
    if (parsed.protocol !== "https:") {
      setNotice("Links must start with https://");
      return;
    }
    const name = decodeURIComponent(parsed.pathname.split("/").pop() || parsed.hostname).slice(0, 40);
    setAttachments((all) => [
      ...all,
      looksLikeImage(url)
        ? { kind: "image", url, name }
        : { kind: "file", url, name, mimeType: looksLikeVideo(url) ? "video/mp4" : "image/jpeg" },
    ]);
    setLink("");
    setLinkOpen(false);
    setNotice(null);
  }

  function submit() {
    if (busy || uploading > 0) return;
    if (!draft.trim() && attachments.length === 0) return;
    onSend(draft, attachments);
    setDraft("");
    setAttachments(() => []);
    setNotice(null);
  }

  return (
    <div
      className="rounded-2xl border border-white/10 bg-zinc-900/90 p-2 shadow-xl backdrop-blur"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        if (e.dataTransfer.files.length) void upload(e.dataTransfer.files);
      }}
    >
      {(attachments.length > 0 || uploading > 0) && (
        <div className="flex flex-wrap gap-2 px-1 pb-2">
          {attachments.map((a, i) => (
            <Chip key={i} attachment={a} onRemove={() => setAttachments((all) => all.filter((_, j) => j !== i))} />
          ))}
          {uploading > 0 && <span className="self-center text-xs text-zinc-400">Uploading…</span>}
        </div>
      )}

      {linkOpen && (
        <div className="flex gap-2 px-1 pb-2">
          <input
            autoFocus
            value={link}
            onChange={(e) => setLink(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") addLink();
              if (e.key === "Escape") setLinkOpen(false);
            }}
            placeholder="Paste an image or video link (https://…)"
            className="flex-1 rounded-lg border border-white/10 bg-black/30 px-3 py-1.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-violet-400 focus:outline-none"
          />
          <button type="button" onClick={addLink} className="rounded-lg bg-white/10 px-3 text-sm text-zinc-100 hover:bg-white/20">
            Add
          </button>
        </div>
      )}

      <textarea
        ref={textarea}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            submit();
          }
        }}
        onPaste={(e) => {
          const files = Array.from(e.clipboardData.files);
          if (files.length) {
            e.preventDefault();
            void upload(files);
          }
        }}
        rows={1}
        maxLength={4000}
        placeholder={attachments.length ? "Say what to do with it…" : "Describe an image or video to create…"}
        aria-label="Message"
        className="block w-full resize-none bg-transparent px-2 py-2 text-[15px] text-zinc-100 placeholder:text-zinc-500 focus:outline-none"
      />

      <div className="flex items-center gap-1 px-1">
        <input
          ref={fileInput}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm,video/quicktime"
          multiple
          hidden
          onChange={(e) => {
            if (e.target.files) void upload(e.target.files);
            e.target.value = "";
          }}
        />
        <button
          type="button"
          disabled={room <= 0}
          onClick={() => fileInput.current?.click()}
          className="rounded-lg px-2.5 py-1.5 text-sm text-zinc-300 hover:bg-white/10 disabled:opacity-40"
        >
          Attach
        </button>
        <button
          type="button"
          disabled={room <= 0}
          onClick={() => setLinkOpen((v) => !v)}
          className="rounded-lg px-2.5 py-1.5 text-sm text-zinc-300 hover:bg-white/10 disabled:opacity-40"
        >
          Link
        </button>
        {notice && <span className="ml-2 truncate text-xs text-amber-300" role="status">{notice}</span>}
        <span className="flex-1" />
        {busy ? (
          <button type="button" onClick={onStop} className="rounded-lg bg-white/15 px-4 py-1.5 text-sm font-semibold text-white hover:bg-white/25">
            Stop
          </button>
        ) : (
          <button
            type="button"
            onClick={submit}
            disabled={uploading > 0 || (!draft.trim() && attachments.length === 0)}
            className="rounded-lg bg-violet-500 px-4 py-1.5 text-sm font-semibold text-white hover:bg-violet-400 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Send
          </button>
        )}
      </div>
    </div>
  );
}
