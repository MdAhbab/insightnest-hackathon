import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useSession } from "../providers/SessionProvider";
import { useToast } from "../components/Toast";
import { ApiError } from "../api/client";
import {
  savedItemsCreate,
  savedItemsDelete,
  savedItemsList,
  type SavedItemDto,
  type SavedItemType,
} from "../api/endpoints";

export interface SavedItemsContextValue {
  items: SavedItemDto[];
  loading: boolean;
  isSaved: (type: SavedItemType, id: number) => boolean;
  findSaved: (type: SavedItemType, id: number) => SavedItemDto | undefined;
  toggle: (type: SavedItemType, id: number, optimisticMeta?: Partial<SavedItemDto>) => Promise<void>;
  removeById: (savedId: number) => Promise<void>;
  clearAll: () => Promise<void>;
  refresh: () => Promise<void>;
}

const VALID_SAVED_TYPES = new Set<SavedItemType>([
  "UNIVERSITY",
  "PROGRAM",
  "SCHOLARSHIP",
  "RESEARCH_PROJECT",
  "WEBINAR",
  "RESOURCE",
  "BLOG_POST",
  "FUNDING_CAMPAIGN",
  "VENUE",
]);

function isValidSavedItem(raw: unknown): raw is SavedItemDto {
  if (!raw || typeof raw !== "object") return false;
  const candidate = raw as Partial<SavedItemDto>;
  return (
    typeof candidate.id === "number" &&
    Number.isFinite(candidate.id) &&
    typeof candidate.itemId === "number" &&
    Number.isFinite(candidate.itemId) &&
    typeof candidate.itemType === "string" &&
    VALID_SAVED_TYPES.has(candidate.itemType as SavedItemType)
  );
}

function normalizeSavedItems(raw: unknown): SavedItemDto[] {
  const source = Array.isArray(raw)
    ? raw
    : raw && typeof raw === "object" && Array.isArray((raw as { content?: unknown }).content)
      ? (raw as { content: unknown[] }).content
      : [];
  const seen = new Set<string>();
  const out: SavedItemDto[] = [];
  for (const entry of source) {
    if (!isValidSavedItem(entry)) continue;
    const key = `${entry.itemType}:${entry.itemId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(entry);
  }
  return out;
}

const SavedItemsCtx = createContext<SavedItemsContextValue | null>(null);

// Shared module-level store so standalone callers (before App.tsx mounts SavedItemsProvider)
// still share a single fetched list and stay synchronized across components on the same page.
let sharedUserId: number | null = null;
let sharedItems: SavedItemDto[] = [];
let sharedLoading = false;
let sharedInflight: Promise<SavedItemDto[]> | null = null;
let sharedGeneration = 0;
const sharedPendingKeys = new Set<string>();
const sharedListeners = new Set<() => void>();

function notifyListeners() {
  sharedListeners.forEach((fn) => fn());
}

function setSharedState(nextItems: SavedItemDto[], nextLoading = sharedLoading) {
  sharedItems = Array.isArray(nextItems) ? nextItems : [];
  sharedLoading = nextLoading;
  notifyListeners();
}

function resetSharedForUserSwitch(nextUserId: number | null) {
  sharedGeneration += 1;
  sharedUserId = nextUserId;
  sharedInflight = null;
  sharedPendingKeys.clear();
  setSharedState([], false);
}

function useSavedItemsController(enabled = true): SavedItemsContextValue {
  const { session } = useSession();
  const toast = useToast();
  const [, forceRender] = useState(0);
  const mountedRef = useRef(true);

  useEffect(() => {
    if (!enabled) return;
    mountedRef.current = true;
    const listener = () => {
      if (mountedRef.current) forceRender((n) => n + 1);
    };
    sharedListeners.add(listener);
    return () => {
      mountedRef.current = false;
      sharedListeners.delete(listener);
    };
  }, [enabled]);

  const userId = session.signedIn ? (session.user?.id ?? -1) : null;

  const refresh = useCallback(async () => {
    if (!session.signedIn) {
      resetSharedForUserSwitch(null);
      return;
    }

    if (sharedUserId !== userId) {
      resetSharedForUserSwitch(userId);
    }

    if (sharedInflight) {
      await sharedInflight;
      return;
    }

    const gen = sharedGeneration;
    sharedLoading = true;
    notifyListeners();

    const p = savedItemsList()
      .then((raw) => {
        const list = normalizeSavedItems(raw);
        if (gen === sharedGeneration) {
          sharedUserId = userId;
          setSharedState(list, false);
        }
        return list;
      })
      .catch(() => {
        if (gen === sharedGeneration) {
          setSharedState(sharedItems, false);
        }
        return sharedItems;
      })
      .finally(() => {
        if (gen === sharedGeneration) {
          sharedInflight = null;
        }
      });

    sharedInflight = p;
    await p;
  }, [session.signedIn, userId]);

  useEffect(() => {
    if (!enabled) return;
    if (!session.signedIn) {
      if (sharedUserId !== null || sharedItems.length > 0 || sharedLoading) {
        resetSharedForUserSwitch(null);
      }
      return;
    }

    if (sharedUserId !== userId) {
      resetSharedForUserSwitch(userId);
      void refresh();
    }
  }, [enabled, session.signedIn, userId, refresh]);

  const safeItems = Array.isArray(sharedItems) ? sharedItems : [];

  const findSaved = useCallback(
    (type: SavedItemType, id: number) =>
      (Array.isArray(sharedItems) ? sharedItems : []).find(
        (s) => s.itemType === type && s.itemId === id
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [safeItems]
  );

  const isSaved = useCallback(
    (type: SavedItemType, id: number) => findSaved(type, id) != null,
    [findSaved]
  );

  const toggle = useCallback(
    async (type: SavedItemType, id: number, optimisticMeta?: Partial<SavedItemDto>) => {
      if (!type || !VALID_SAVED_TYPES.has(type) || !Number.isFinite(id) || id <= 0) {
        return;
      }
      if (!session.signedIn) {
        const here = window.location.hash.replace(/^#/, "") || "/";
        window.location.hash = `#/login?next=${encodeURIComponent(here)}`;
        return;
      }

      const key = `${type}:${id}`;
      if (sharedPendingKeys.has(key)) return;
      sharedPendingKeys.add(key);

      const gen = sharedGeneration;
      const currentList = Array.isArray(sharedItems) ? sharedItems : [];
      const existing = currentList.find((s) => s.itemType === type && s.itemId === id);
      const previous = currentList;

      if (existing) {
        setSharedState(previous.filter((s) => !(s.itemType === type && s.itemId === id)));
      } else {
        const placeholder: SavedItemDto = {
          id: -Math.abs(id || 1),
          itemType: type,
          itemId: id,
          createdAt: new Date().toISOString(),
          ...optimisticMeta,
        };
        setSharedState([placeholder, ...previous]);
      }

      try {
        if (existing) {
          if (existing.id > 0) {
            await savedItemsDelete(existing.id);
          } else {
            await refresh();
          }
        } else {
          const created = await savedItemsCreate({ itemType: type, itemId: id });
          if (gen === sharedGeneration) {
            if (isValidSavedItem(created)) {
              const merged: SavedItemDto = {
                ...optimisticMeta,
                ...created,
                title: created.title ?? optimisticMeta?.title ?? null,
                subtitle: created.subtitle ?? optimisticMeta?.subtitle ?? null,
                deadline: created.deadline ?? optimisticMeta?.deadline ?? null,
                route: created.route ?? optimisticMeta?.route ?? null,
              };
              setSharedState(
                (Array.isArray(sharedItems) ? sharedItems : []).map((s) =>
                  s.itemType === type && s.itemId === id ? merged : s
                )
              );
            } else {
              await refresh();
            }
          }
        }
      } catch (err) {
        if (gen !== sharedGeneration) return;
        if (err instanceof ApiError && err.status === 409) {
          // Already saved on server; reconcile idempotently without error toast
          await refresh();
        } else if (err instanceof ApiError && err.status === 404 && existing) {
          // Already removed on server; keep optimistic removal
        } else {
          setSharedState(previous);
          toast("Couldn't update your saved items. Please try again.", "err");
        }
      } finally {
        sharedPendingKeys.delete(key);
      }
    },
    [session.signedIn, refresh, toast]
  );

  const removeById = useCallback(
    async (savedId: number) => {
      if (!session.signedIn || !Number.isFinite(savedId) || savedId <= 0) return;
      const currentList = Array.isArray(sharedItems) ? sharedItems : [];
      const target = currentList.find((s) => s.id === savedId);
      const key = target ? `${target.itemType}:${target.itemId}` : `id:${savedId}`;
      if (sharedPendingKeys.has(key)) return;
      sharedPendingKeys.add(key);

      const gen = sharedGeneration;
      const previous = currentList;
      setSharedState(previous.filter((s) => s.id !== savedId));

      try {
        await savedItemsDelete(savedId);
      } catch (err) {
        if (gen === sharedGeneration && !(err instanceof ApiError && err.status === 404)) {
          setSharedState(previous);
          toast("Couldn't remove saved item. Please try again.", "err");
        }
      } finally {
        sharedPendingKeys.delete(key);
      }
    },
    [session.signedIn, toast]
  );

  const clearAll = useCallback(async () => {
    const currentList = Array.isArray(sharedItems) ? sharedItems : [];
    if (!session.signedIn || currentList.length === 0) return;
    const realIds = currentList.filter((s) => s.id > 0).map((s) => s.id);
    setSharedState([]);
    try {
      await Promise.all(realIds.map((id) => savedItemsDelete(id).catch(() => {})));
    } catch {
      await refresh();
    }
  }, [session.signedIn, refresh]);

  return {
    items: safeItems,
    loading: sharedLoading,
    isSaved,
    findSaved,
    toggle,
    removeById,
    clearAll,
    refresh,
  };
}

export function SavedItemsProvider({ children }: { children: ReactNode }) {
  const value = useSavedItemsController(true);
  return createElement(SavedItemsCtx.Provider, { value }, children);
}

/**
 * Shared saved-items hook. Uses `SavedItemsProvider` context when mounted inside one,
 * and gracefully falls back to the synchronized module store if rendered outside the provider.
 */
export function useSavedItems(): SavedItemsContextValue {
  const ctx = useContext(SavedItemsCtx);
  const fallback = useSavedItemsController(ctx === null);
  return ctx ?? fallback;
}
