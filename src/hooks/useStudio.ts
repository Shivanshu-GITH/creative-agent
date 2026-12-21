"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { demoFetch } from "@/lib/demo-api";
import { titleFromText } from "@/lib/history";
import { errorFrom, isStopped, NETWORK_ERROR, readEvents } from "@/lib/sse-client";
import { conversationStore, loadCurrent, saveCurrent, upsertConversation } from "@/lib/storage";
import {
  applySnapshot,
  emptyAgentTurn,
  fromHistory,
  type AgentTurn,
  type Turn,
} from "@/lib/turns";
import type { AgentAnswer, Attachment, HistoryTurn, RespondBody, UserFacingError } from "@/lib/types";

export type Cost = { generations: number; usd: number; unpriced: number };

const MAX_RECONNECTS = 5;
const newId = () => crypto.randomUUID();
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const realFetch = (url: string, init?: RequestInit) => fetch(url, init);

export function useStudio(demo = false) {
  // In demo mode the simulated agent answers the same /api calls in the browser.
  const call = demo ? demoFetch : realFetch;

  const conversations = useSyncExternalStore(
    conversationStore.subscribe,
    conversationStore.get,
    conversationStore.getServer,
  );
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<UserFacingError | null>(null);
  const [cost, setCost] = useState<Cost | null>(null);

  // The fetch of whichever task is being observed, so it can be aborted.
  const observer = useRef<AbortController | null>(null);
  const conversationRef = useRef<string | null>(null);

  const busy = turns.some((t) => t.role === "agent" && t.live);

  const updateAgent = useCallback((turnId: string, change: (t: AgentTurn) => AgentTurn) => {
    setTurns((all) => all.map((t) => (t.role === "agent" && t.id === turnId ? change(t) : t)));
  }, []);

  const refreshCost = useCallback(async (id: string) => {
    try {
      const res = await call(`/api/conversations/${id}/cost`);
      if (res.ok && conversationRef.current === id) setCost(await res.json());
    } catch {
      // The spend chip is informational; ignore failures.
    }
  }, [call]);

  const remember = useCallback((id: string, title?: string) => {
    conversationStore.set(upsertConversation(conversationStore.get(), id, title));
  }, []);

  /**
   * Reads one stream of events into a turn. Returns the last snapshot's
   * stopped state so the caller knows whether to reconnect.
   */
  const consume = useCallback(
    async (res: Response, turnId: string, title?: string) => {
      let stopped = false;
      for await (const event of readEvents(res)) {
        if (event.type === "accepted") {
          updateAgent(turnId, (t) => ({ ...t, responseId: event.responseId }));
          if (!conversationRef.current) {
            conversationRef.current = event.conversationId;
            setConversationId(event.conversationId);
            saveCurrent(event.conversationId);
          }
          remember(event.conversationId, title);
        } else if (event.type === "snapshot") {
          stopped = isStopped(event.snapshot);
          updateAgent(turnId, (t) => applySnapshot(t, event.snapshot));
        } else {
          updateAgent(turnId, (t) => ({ ...t, error: event.error }));
          return { stopped: !event.error.retryable, errored: true };
        }
      }
      return { stopped, errored: false };
    },
    [remember, updateAgent],
  );

  /** Ends observation of a turn and refreshes the cost chip. */
  const finish = useCallback(
    (turnId: string) => {
      updateAgent(turnId, (t) => ({ ...t, live: false, reconnecting: false }));
      if (conversationRef.current) void refreshCost(conversationRef.current);
    },
    [refreshCost, updateAgent],
  );

  /** Re-attaches to a running task, retrying with backoff if the network drops. */
  const reconnect = useCallback(
    async (turnId: string, responseId: string) => {
      const controller = new AbortController();
      observer.current = controller;
      for (let attempt = 0; attempt < MAX_RECONNECTS; attempt++) {
        if (controller.signal.aborted) return;
        if (attempt > 0) {
          updateAgent(turnId, (t) => ({ ...t, reconnecting: true }));
          await wait(Math.min(1000 * 2 ** (attempt - 1), 8000));
        }
        try {
          const res = await call(`/api/agent/responses/${responseId}/stream`, {
            signal: controller.signal,
          });
          if (!res.ok) {
            const error = await errorFrom(res);
            if (!error.retryable) {
              updateAgent(turnId, (t) => ({ ...t, error }));
              break;
            }
            continue;
          }
          const result = await consume(res, turnId);
          if (result.stopped) break;
        } catch {
          if (controller.signal.aborted) return;
        }
        if (attempt === MAX_RECONNECTS - 1) {
          updateAgent(turnId, (t) => ({
            ...t,
            error: {
              title: "Lost touch with the agent",
              detail: "Your task may still be running. Reload the chat to check on it.",
              retryable: false,
              code: "reconnect_failed",
            },
          }));
        }
      }
      finish(turnId);
    },
    [call, consume, finish, updateAgent],
  );

  /** Starts a task. On a lost connection, retries with the same key. */
  const start = useCallback(
    async (turnId: string, body: RespondBody, title?: string) => {
      const controller = new AbortController();
      observer.current = controller;
      let res: Response;
      try {
        res = await call("/api/agent/respond", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
          signal: controller.signal,
        });
      } catch {
        if (controller.signal.aborted) return;
        updateAgent(turnId, (t) => ({ ...t, error: NETWORK_ERROR, live: false }));
        return;
      }
      if (!res.ok) {
        const error = await errorFrom(res);
        updateAgent(turnId, (t) => ({ ...t, error, live: false }));
        return;
      }

      let result = { stopped: false, errored: false };
      try {
        result = await consume(res, turnId, title);
      } catch {
        if (controller.signal.aborted) return;
      }
      if (result.stopped || controller.signal.aborted) {
        finish(turnId);
        return;
      }
      // The stream ended early (platform time limit or network). The task is
      // still running on fal, so re-attach to it by response ID.
      let responseId: string | undefined;
      setTurns((all) => {
        const t = all.find((x) => x.id === turnId);
        if (t?.role === "agent") responseId = t.responseId;
        return all;
      });
      await wait(0);
      if (responseId) await reconnect(turnId, responseId);
      else finish(turnId);
    },
    [call, consume, finish, reconnect, updateAgent],
  );

  const send = useCallback(
    (text: string, attachments: Attachment[]) => {
      if (busy) return;
      const trimmed = text.trim();
      if (!trimmed && attachments.length === 0) return;
      const agentTurn = emptyAgentTurn(newId(), { text: trimmed, attachments });
      setTurns((all) => [
        ...all,
        { role: "user", id: newId(), text: trimmed, attachments },
        agentTurn,
      ]);
      const body: RespondBody = {
        conversationId: conversationRef.current ?? undefined,
        text: trimmed,
        attachments,
        idempotencyKey: newId(),
      };
      // Only a new chat gets a title; follow-ups keep the existing one.
      const title = conversationRef.current ? undefined : titleFromText(trimmed || "Edit of an image");
      void start(agentTurn.id, body, title);
    },
    [busy, start],
  );

  /** Sends the same request again as a new task. */
  const retry = useCallback(
    (turn: AgentTurn) => {
      if (!turn.request || busy) return;
      setTurns((all) => all.filter((t) => t.id !== turn.id));
      // Remove the user turn right before it too, then send fresh.
      setTurns((all) => {
        const last = all[all.length - 1];
        return last?.role === "user" ? all.slice(0, -1) : all;
      });
      send(turn.request.text, turn.request.attachments);
    },
    [busy, send],
  );

  const answer = useCallback(
    async (turn: AgentTurn, inputRequestId: string, value: AgentAnswer, summary: string, key: string) => {
      if (!turn.responseId) return;
      updateAgent(turn.id, (t) => ({ ...t, live: true, error: undefined, answers: { ...t.answers, [inputRequestId]: summary } }));
      try {
        const res = await call(`/api/agent/responses/${turn.responseId}/answer`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ inputRequestId, answer: value, idempotencyKey: key }),
        });
        if (!res.ok) {
          const error = await errorFrom(res);
          updateAgent(turn.id, (t) => {
            const answers = { ...t.answers };
            delete answers[inputRequestId];
            return { ...t, live: false, error, answers };
          });
          return;
        }
        const { snapshot } = await res.json();
        updateAgent(turn.id, (t) => applySnapshot(t, snapshot));
        await reconnect(turn.id, turn.responseId);
      } catch {
        updateAgent(turn.id, (t) => {
          const answers = { ...t.answers };
          delete answers[inputRequestId];
          return { ...t, live: false, error: NETWORK_ERROR, answers };
        });
      }
    },
    [call, reconnect, updateAgent],
  );

  const cancel = useCallback(async () => {
    const live = turns.find((t): t is AgentTurn => t.role === "agent" && t.live);
    if (!live) return;
    observer.current?.abort();
    if (!live.responseId) {
      updateAgent(live.id, (t) => ({ ...t, live: false, status: "cancelled" }));
      return;
    }
    try {
      const res = await call(`/api/agent/responses/${live.responseId}/cancel`, { method: "POST" });
      if (res.ok) {
        const { snapshot } = await res.json();
        updateAgent(live.id, (t) => applySnapshot(t, snapshot));
      }
    } finally {
      updateAgent(live.id, (t) => ({ ...t, live: false, status: t.status === "completed" ? t.status : "cancelled" }));
      if (conversationRef.current) void refreshCost(conversationRef.current);
    }
  }, [call, refreshCost, turns, updateAgent]);

  const open = useCallback(
    async (id: string) => {
      observer.current?.abort();
      setConversationId(id);
      conversationRef.current = id;
      saveCurrent(id);
      setTurns([]);
      setCost(null);
      setLoadError(null);
      setLoading(true);
      try {
        const res = await call(`/api/conversations/${id}`);
        if (!res.ok) {
          setLoadError(await errorFrom(res));
          return;
        }
        const data = (await res.json()) as {
          title: string | null;
          activeResponseIds: string[];
          turns: HistoryTurn[];
        };
        if (conversationRef.current !== id) return;
        const loaded = data.turns.map(fromHistory);
        setTurns(loaded);
        void refreshCost(id);

        // A task that was running when the page closed: show it live again.
        const active = data.activeResponseIds[0];
        if (active) {
          const turn = [...loaded].reverse().find(
            (t): t is AgentTurn => t.role === "agent" && t.responseId === active,
          );
          const turnId = turn?.id ?? newId();
          if (!turn) setTurns((all) => [...all, { ...emptyAgentTurn(turnId), responseId: active }]);
          else updateAgent(turnId, (t) => ({ ...t, live: true }));
          void reconnect(turnId, active);
        }
      } catch {
        setLoadError(NETWORK_ERROR);
      } finally {
        setLoading(false);
      }
    },
    [call, reconnect, refreshCost, updateAgent],
  );

  const newChat = useCallback(() => {
    observer.current?.abort();
    setConversationId(null);
    conversationRef.current = null;
    saveCurrent(null);
    setTurns([]);
    setCost(null);
    setLoadError(null);
  }, []);

  const remove = useCallback(
    async (id: string) => {
      conversationStore.set(conversationStore.get().filter((c) => c.id !== id));
      if (conversationRef.current === id) newChat();
      try {
        await call(`/api/conversations/${id}`, { method: "DELETE" });
      } catch {
        // Removed from this browser either way.
      }
    },
    [call, newChat],
  );

  // On first load: reopen the chat that was open last time. The saved ID
  // lives in localStorage, which only exists in the browser, so this has to
  // run after the first render rather than during it.
  useEffect(() => {
    const current = loadCurrent();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- restoring browser-only state after mount
    if (current) void open(current);
    return () => observer.current?.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return {
    conversations,
    conversationId,
    turns,
    busy,
    loading,
    loadError,
    cost,
    send,
    retry,
    answer,
    cancel,
    open,
    newChat,
    remove,
  };
}
