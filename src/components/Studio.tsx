"use client";

import { useEffect, useRef, useState } from "react";
import { useStudio } from "@/hooks/useStudio";
import type { Attachment } from "@/lib/types";
import { AgentTurnView } from "./AgentTurnView";
import { Composer } from "./Composer";

const EXAMPLES = [
  { title: "Product shot", prompt: "A studio product photo of a matte black water bottle on a pastel background, soft shadows" },
  { title: "Poster", prompt: "A minimalist poster for a jazz night in Mumbai, warm colours, with the text \"Jazz Nights\"" },
  { title: "Short video", prompt: "A 5-second video of steam rising from a cup of masala chai on a rainy window sill" },
  { title: "Not sure yet", prompt: "I need a thumbnail for my YouTube video. Help me figure out what it should look like." },
];

function UserBubble({ text, attachments }: { text: string; attachments: Attachment[] }) {
  return (
    <div className="ml-auto max-w-[85%] space-y-2">
      {attachments.length > 0 && (
        <div className="flex flex-wrap justify-end gap-2">
          {attachments.map((a, i) => {
            const src = a.kind === "image" ? a.url : a.kind === "artifact" ? a.previewUrl : undefined;
            const video = (a.kind === "file" && a.mimeType.startsWith("video/")) || (a.kind === "artifact" && a.mediaType === "video");
            return src && !video ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={i} src={src} alt={a.name} className="h-20 w-20 rounded-lg border border-white/10 object-cover" />
            ) : (
              <span key={i} className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs text-zinc-300">
                {video ? "Video" : "File"}: {a.name}
              </span>
            );
          })}
        </div>
      )}
      {text && (
        <p className="whitespace-pre-wrap rounded-2xl rounded-br-md bg-violet-500/20 px-4 py-2.5 text-[15px] text-zinc-100">{text}</p>
      )}
    </div>
  );
}

export function Studio({ demo = false }: { demo?: boolean }) {
  const studio = useStudio(demo);
  const [draft, setDraft] = useState("");
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);

  const lastTurn = studio.turns[studio.turns.length - 1];
  // Scroll to the bottom whenever the thread grows or the last reply changes
  // state (new output, an error, finishing), so nothing ends up behind the composer.
  const scrollKey =
    lastTurn?.role === "agent"
      ? `${studio.turns.length}:${lastTurn.output.length}:${lastTurn.status}:${lastTurn.error?.code ?? ""}:${lastTurn.live}`
      : `${studio.turns.length}`;
  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [scrollKey]);

  const addAttachment = (a: Attachment) => {
    setAttachments((all) => (all.length >= 4 ? all : [...all, a]));
    document.querySelector<HTMLTextAreaElement>('textarea[aria-label="Message"]')?.focus();
  };

  const lastAgentIndex = studio.turns.map((t) => t.role).lastIndexOf("agent");

  return (
    <div className="flex h-dvh bg-zinc-950 text-zinc-100">
      {/* Sidebar: conversation history kept in this browser */}
      <aside
        className={`${sidebarOpen ? "translate-x-0" : "-translate-x-full"} fixed inset-y-0 left-0 z-40 flex w-72 flex-col border-r border-white/10 bg-zinc-900 transition-transform md:static md:translate-x-0`}
      >
        <div className="flex items-center justify-between p-4">
          <span className="text-sm font-semibold tracking-tight">Creative Agent</span>
          <button type="button" className="text-zinc-400 md:hidden" onClick={() => setSidebarOpen(false)} aria-label="Close menu">
            ✕
          </button>
        </div>
        <div className="px-3">
          <button
            type="button"
            onClick={() => {
              studio.newChat();
              setSidebarOpen(false);
            }}
            className="w-full rounded-lg border border-white/10 px-3 py-2 text-left text-sm hover:bg-white/5"
          >
            + New chat
          </button>
        </div>
        <nav className="mt-3 flex-1 overflow-y-auto px-3 pb-4" aria-label="Past chats">
          {studio.conversations.length === 0 ? (
            <p className="px-2 text-xs text-zinc-500">Your chats will appear here.</p>
          ) : (
            <ul className="space-y-0.5">
              {studio.conversations.map((c) => (
                <li key={c.id} className="group flex items-center">
                  <button
                    type="button"
                    onClick={() => {
                      void studio.open(c.id);
                      setSidebarOpen(false);
                    }}
                    className={`flex-1 truncate rounded-lg px-2 py-2 text-left text-sm ${
                      c.id === studio.conversationId ? "bg-white/10 text-white" : "text-zinc-300 hover:bg-white/5"
                    }`}
                    title={c.title}
                  >
                    {c.title}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (window.confirm(`Delete "${c.title}"? This can't be undone.`)) void studio.remove(c.id);
                    }}
                    className="ml-1 rounded px-1.5 text-xs text-zinc-500 opacity-0 hover:text-red-300 focus:opacity-100 group-hover:opacity-100"
                    aria-label={`Delete ${c.title}`}
                  >
                    Delete
                  </button>
                </li>
              ))}
            </ul>
          )}
        </nav>
        <p className="border-t border-white/10 p-3 text-[11px] leading-relaxed text-zinc-500">
          Chats are saved in this browser. Generations run on fal.ai.
        </p>
      </aside>
      {sidebarOpen && <div className="fixed inset-0 z-30 bg-black/50 md:hidden" onClick={() => setSidebarOpen(false)} />}

      <main className="flex min-w-0 flex-1 flex-col">
        {demo && (
          <div className="border-b border-amber-400/30 bg-amber-400/10 px-4 py-2 text-center text-xs text-amber-200">
            Demo mode: a simulated agent with sample results. Nothing is generated by AI and nothing is charged.
          </div>
        )}
        <header className="flex items-center gap-3 border-b border-white/10 px-4 py-3">
          <button type="button" className="text-sm text-zinc-300 md:hidden" onClick={() => setSidebarOpen(true)}>
            Menu
          </button>
          <h1 className="truncate text-sm font-medium text-zinc-300">
            {studio.conversations.find((c) => c.id === studio.conversationId)?.title ?? "New chat"}
          </h1>
          <span className="flex-1" />
          {studio.cost && studio.cost.generations > 0 && (
            <span
              className="rounded-full border border-white/10 px-2.5 py-1 text-xs text-zinc-400"
              title="Generations in this chat and what fal charged for them"
            >
              {studio.cost.generations} generation{studio.cost.generations === 1 ? "" : "s"} · ${studio.cost.usd.toFixed(2)}
            </span>
          )}
        </header>

        <div className="flex-1 overflow-y-auto">
          <div className="mx-auto max-w-3xl space-y-6 px-4 py-6">
            {studio.loading && <p className="text-center text-sm text-zinc-500">Loading chat…</p>}

            {studio.loadError && (
              <div role="alert" className="rounded-xl border border-red-400/30 bg-red-400/5 p-4 text-sm">
                <p className="font-medium text-red-200">{studio.loadError.title}</p>
                <p className="mt-1 text-zinc-300">{studio.loadError.detail}</p>
                <button type="button" onClick={studio.newChat} className="mt-3 rounded-lg bg-white/10 px-3 py-1.5 hover:bg-white/20">
                  Start a new chat
                </button>
              </div>
            )}

            {!studio.loading && !studio.loadError && studio.turns.length === 0 && (
              <div className="pt-[10vh] text-center">
                <h2 className="text-2xl font-semibold tracking-tight">What would you like to make?</h2>
                <p className="mt-2 text-sm text-zinc-400">
                  Describe an image or video, or attach a photo to edit. The agent asks when something&apos;s unclear.
                </p>
                <div className="mx-auto mt-8 grid max-w-xl gap-3 sm:grid-cols-2">
                  {EXAMPLES.map((e) => (
                    <button
                      key={e.title}
                      type="button"
                      onClick={() => studio.send(e.prompt, [])}
                      className="rounded-xl border border-white/10 bg-white/5 p-4 text-left hover:border-violet-400/50 hover:bg-white/10"
                    >
                      <span className="text-sm font-medium text-zinc-100">{e.title}</span>
                      <span className="mt-1 block text-xs leading-relaxed text-zinc-400">{e.prompt}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {studio.turns.map((turn, i) => {
              if (turn.role === "user") return <UserBubble key={turn.id} text={turn.text} attachments={turn.attachments} />;
              if (turn.role === "answer")
                return (
                  <p key={turn.id} className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md bg-violet-500/20 px-4 py-2 text-sm text-zinc-100">
                    {turn.summary}
                  </p>
                );
              return (
                <AgentTurnView
                  key={turn.id}
                  turn={turn}
                  isLast={i === lastAgentIndex}
                  onAnswer={studio.answer}
                  onEdit={addAttachment}
                  onRetry={studio.retry}
                />
              );
            })}
            <div ref={bottom} />
          </div>
        </div>

        <div className="mx-auto w-full max-w-3xl px-4 pb-4">
          <Composer
            demo={demo}
            busy={studio.busy}
            attachments={attachments}
            setAttachments={(update) => setAttachments(update)}
            onSend={studio.send}
            onStop={() => void studio.cancel()}
            draft={draft}
            setDraft={setDraft}
          />
          <p className="mt-2 text-center text-[11px] text-zinc-500">
            {demo
              ? "Demo results are samples. Nothing is generated or charged."
              : "Each generation uses fal credit. Videos take a minute or more."}
          </p>
        </div>
      </main>
    </div>
  );
}
