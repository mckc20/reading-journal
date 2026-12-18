import { useEffect, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import {
  collectionItemKey, deleteCustomCollection, fetchCustomCollections, saveCollectionContents, saveCustomCollection, setCollectionMembership,
  type CollectionContentsChanges, type CollectionTarget,
} from "@/lib/customCollections";

type CollectionData = Awaited<ReturnType<typeof fetchCustomCollections>>;
type CollectionUpdate = (data: CollectionData, target?: CollectionTarget) => CollectionData;
type CollectionListener = (owner: string, update: CollectionUpdate) => void;
// Collection forms and detail dialogs can change a collection while its page is still mounted.
const collectionListeners = new Set<CollectionListener>();
const emptyData: CollectionData = { collections: [], memberships: [], seriesMemberships: [] };

function getCollectionActions(userId?: string) {
  function notify(update: CollectionUpdate) {
    if (userId) collectionListeners.forEach(listener => listener(userId, update));
  }

  async function saveContents(collectionId: string, changes: CollectionContentsChanges) {
    await saveCollectionContents(collectionId, changes);
    const positions = new Map(changes.ordered?.map((item, index) => [collectionItemKey(item), index + 1]));
    const removed = new Set(changes.removed.map(collectionItemKey));
    const addedAt = new Date().toISOString();
    notify((data, target) => {
      const byItem = (kind: CollectionTarget["kind"], id: string) => collectionItemKey({ kind, id });
      const memberships = data.memberships.filter(item =>
        item.collection_id !== collectionId || !removed.has(byItem("book", item.book_id)))
        .map(item => item.collection_id === collectionId
          ? { ...item, position: positions.get(byItem("book", item.book_id)) ?? item.position } : item);
      const seriesMemberships = data.seriesMemberships.filter(item =>
        item.collection_id !== collectionId || !removed.has(byItem("series", item.series_id)))
        .map(item => item.collection_id === collectionId
          ? { ...item, position: positions.get(byItem("series", item.series_id)) ?? item.position } : item);

      for (const item of changes.added) {
        if (target && (target.kind !== item.kind || target.id !== item.id)) continue;
        const position = positions.get(collectionItemKey(item)) ?? null;
        if (item.kind === "book") {
          if (!memberships.some(row => row.collection_id === collectionId && row.book_id === item.id)) {
            memberships.push({ collection_id: collectionId, book_id: item.id, position, added_at: addedAt });
          }
        } else if (!seriesMemberships.some(row => row.collection_id === collectionId && row.series_id === item.id)) {
          seriesMemberships.push({ collection_id: collectionId, series_id: item.id, position });
        }
      }
      return { ...data, memberships, seriesMemberships };
    });
  }

  return {
    async save(name: string, description: string, id?: string) {
      const collection = await saveCustomCollection(name, description, id);
      notify(data => ({
        ...data, collections: [...data.collections.filter(item => item.id !== collection.id), collection],
      }));
      return collection;
    },
    async remove(id: string) {
      await deleteCustomCollection(id);
      notify(data => ({
        collections: data.collections.filter(item => item.id !== id),
        memberships: data.memberships.filter(item => item.collection_id !== id),
        seriesMemberships: data.seriesMemberships.filter(item => item.collection_id !== id),
      }));
    },
    async setMembership(collectionId: string, target: CollectionTarget, included: boolean) {
      if (target.kind === "series") {
        return saveContents(collectionId, {
          added: included ? [target] : [],
          removed: included ? [] : [target],
        });
      }
      const membership = await setCollectionMembership(collectionId, target.id, included);
      notify((data, filter) => {
        if (filter && (filter.kind !== "book" || filter.id !== target.id)) return data;
        const memberships = data.memberships.filter(item => item.collection_id !== collectionId || item.book_id !== target.id);
        if (membership) memberships.push(membership);
        return { ...data, memberships };
      });
    },
    saveContents,
  };
}

export function useCustomCollectionActions() {
  const { user } = useAuth();
  return getCollectionActions(user?.id);
}

export function useCustomCollections(target?: CollectionTarget) {
  const { user } = useAuth();
  const userId = user?.id;
  const { kind, id } = target ?? {};
  const key = userId ? `${userId}/${kind ?? ""}/${id ?? ""}` : "";
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ key: string; attempt: number; data?: CollectionData }>();

  useEffect(() => {
    if (!userId) return;
    const filter = kind && id ? { kind, id } : undefined;
    let active = true;
    let updatesWhileLoading: CollectionUpdate[] | null = [];
    const listener: CollectionListener = (owner, update) => {
      if (owner !== userId) return;
      if (updatesWhileLoading) {
        updatesWhileLoading.push(update);
        return;
      }
      setResult(previous => previous?.key === key && previous.attempt === attempt && previous.data
        ? { ...previous, data: update(previous.data, filter) }
        : previous);
    };
    collectionListeners.add(listener);
    void fetchCustomCollections(userId, filter).then(
      data => {
        if (!active) return;
        const latest = updatesWhileLoading?.reduce((current, update) => update(current, filter), data) ?? data;
        updatesWhileLoading = null;
        setResult({ key, attempt, data: latest });
      },
      () => {
        updatesWhileLoading = null;
        if (active) setResult({ key, attempt });
      },
    );
    return () => {
      active = false;
      collectionListeners.delete(listener);
    };
  }, [attempt, id, key, kind, userId]);

  const current = result?.key === key && result.attempt === attempt ? result : undefined;
  return {
    ...(current?.data ?? emptyData),
    ...getCollectionActions(userId),
    loading: !current,
    error: Boolean(current && !current.data),
    retry: () => setAttempt(value => value + 1),
  };
}
