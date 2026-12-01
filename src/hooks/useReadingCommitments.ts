import { useEffect, useState } from "react";
import { fetchSeries } from "@/lib/books";
import { fetchReadingCommitments, fetchReadingPlans, readingCommitmentsChanged } from "@/lib/readingCommitmentsStore";
import type { ReadingPlan } from "@/lib/readingCommitments";
import type { Series } from "@/types";

type Commitments = Awaited<ReturnType<typeof fetchReadingCommitments>> & { series: Series[] };

function useCommitmentReload() {
  const [attempt, setAttempt] = useState(0);

  function reload() {
    setAttempt(value => value + 1);
  }

  useEffect(() => {
    window.addEventListener(readingCommitmentsChanged, reload);
    window.addEventListener("focus", reload);
    return () => {
      window.removeEventListener(readingCommitmentsChanged, reload);
      window.removeEventListener("focus", reload);
    };
  }, []);
  return { attempt, reload };
}

export function useReadingCommitments(userId: string, allSeries = true) {
  const [data, setData] = useState<Commitments | null>(null);
  const [error, setError] = useState(false);
  const { attempt, reload } = useCommitmentReload();

  useEffect(() => {
    const request = new AbortController();
    const { signal } = request;
    setError(false);
    async function load() {
      try {
        const [result, series] = await Promise.all([
          fetchReadingCommitments(userId, signal),
          allSeries ? fetchSeries(signal) : null,
        ]);
        if (signal.aborted) return;
        const availableSeries = series ?? (result.plans.some(plan => plan.series_id) ? await fetchSeries(signal) : []);
        if (!signal.aborted) setData({ ...result, series: availableSeries });
      } catch {
        if (!signal.aborted) setError(true);
      }
    }
    void load();
    return () => request.abort();
  }, [userId, allSeries, attempt]);

  return { data, error, reload };
}

export function useDetailReadingPlans(userId: string, kind: "book" | "series", id: string) {
  const [plans, setPlans] = useState<ReadingPlan[]>([]);
  const [error, setError] = useState(false);
  const { attempt, reload } = useCommitmentReload();

  useEffect(() => {
    const request = new AbortController();
    const { signal } = request;
    setError(false);
    void fetchReadingPlans(userId, signal, { kind, id }).then(data => {
      if (!signal.aborted) setPlans(data);
    }).catch(() => {
      if (!signal.aborted) setError(true);
    });
    return () => request.abort();
  }, [userId, kind, id, attempt]);

  return { plans, error, reload };
}
