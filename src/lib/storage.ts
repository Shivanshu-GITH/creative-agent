// Conversation list kept in this browser. Version 1 has no login, so the
// browser remembers which fal conversations belong to this visitor.

export type SavedConversation = { id: string; title: string; updatedAt: number };

const LIST_KEY = "creative-agent.conversations";
const CURRENT_KEY = "creative-agent.current";

function read<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage full or blocked (private mode): history just isn't saved.
  }
}

function loadConversations(): SavedConversation[] {
  const list = read<SavedConversation[]>(LIST_KEY, []);
  return Array.isArray(list) ? list.filter((c) => c && typeof c.id === "string") : [];
}

const EMPTY: SavedConversation[] = [];
let cache: SavedConversation[] | null = null;
const listeners = new Set<() => void>();

/**
 * The saved chat list as a small store for useSyncExternalStore. The server
 * render sees an empty list; the browser reads localStorage. Changes made in
 * another tab arrive through the "storage" event.
 */
export const conversationStore = {
  subscribe(listener: () => void) {
    listeners.add(listener);
    const onStorage = (e: StorageEvent) => {
      if (e.key !== LIST_KEY) return;
      cache = null;
      listener();
    };
    window.addEventListener("storage", onStorage);
    return () => {
      listeners.delete(listener);
      window.removeEventListener("storage", onStorage);
    };
  },
  get(): SavedConversation[] {
    cache ??= loadConversations();
    return cache;
  },
  getServer(): SavedConversation[] {
    return EMPTY;
  },
  set(next: SavedConversation[]) {
    cache = next.slice(0, 100);
    write(LIST_KEY, cache);
    listeners.forEach((l) => l());
  },
};

/** Adds or moves a conversation to the top of the list. */
export function upsertConversation(
  list: SavedConversation[],
  id: string,
  title?: string,
): SavedConversation[] {
  const existing = list.find((c) => c.id === id);
  const next = {
    id,
    title: title ?? existing?.title ?? "Untitled chat",
    updatedAt: Date.now(),
  };
  return [next, ...list.filter((c) => c.id !== id)];
}

export function loadCurrent(): string | null {
  return read<string | null>(CURRENT_KEY, null);
}

export function saveCurrent(id: string | null) {
  if (id) write(CURRENT_KEY, id);
  else window.localStorage.removeItem(CURRENT_KEY);
}
