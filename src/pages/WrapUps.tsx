import { PageHeader } from "@/components/design/PageHeader";
import LoadingIndicator from "@/components/LoadingIndicator";
import { useRef, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { AppHeading } from '@/components/design';
import { Button } from '@/components/ui/button';
import { fetchWrapUpArchive } from '@/lib/wrapUpClient';
import { useWrapUpResource } from '@/hooks/useWrapUpResource';
import { defaultWrapUpMonth } from '@/lib/wrapUpPresentation';
import WrapUpMonthNavigation from '@/components/wrap-ups/WrapUpMonthNavigation';
import WrapUpSlide from '@/components/wrap-ups/WrapUpSlide';
import WrapUpDetails from './WrapUpDetails';
function SlidingWrapUps({ monthKey, onSelectMonth }: { monthKey?: string; onSelectMonth?: (month: string) => void }) {
  const { data, error, loading, retry } = useWrapUpResource('archive', fetchWrapUpArchive);
  if (loading) return <LoadingIndicator variant="section" label="Loading your months…" />;
  if (error) return <div role="alert" className="space-y-3"><p>{error}</p><Button onClick={retry}>Try again</Button></div>;
  if (!data) return null;
  const initial = monthKey ? undefined : defaultWrapUpMonth(data);
  if (!onSelectMonth && initial) return <Navigate to={`/wrap-ups/${initial}`} replace />;
  const displayedMonth = monthKey ?? initial;
  if (!displayedMonth) {
    return <div className="rounded-xl bg-muted/30 p-8"><AppHeading level={2}>Your story is getting started</AppHeading><p className="mt-3 text-muted-foreground">Wrap-ups will appear here once a month in your recorded reading history is complete.</p><Link className="mt-4 inline-block underline" to="/library">Visit your library</Link></div>;
  }
  return (
    <div className="space-y-6">
      {data.months.some(month => month.key === displayedMonth) && (
        <WrapUpMonthNavigation monthKey={displayedMonth} months={data.months.map(month => month.key)} onSelectMonth={onSelectMonth} />
      )}
      <WrapUpSlide monthKey={displayedMonth}>
        {key => <WrapUpDetails monthKey={key} onSelectMonth={onSelectMonth} />}
      </WrapUpSlide>
    </div>
  );
}

export default function WrapUps({ embedded = false }: { embedded?: boolean } = {}) {
  const { monthKey: routeMonth } = useParams();
  const [panelMonth, setPanelMonth] = useState<string>();
  const rootRef = useRef<HTMLDivElement>(null);

  function selectPanelMonth(month: string) {
    setPanelMonth(month);
    rootRef.current?.closest("[data-panel-scroll]")?.scrollTo(0, 0);
  }

  return (
    <div ref={rootRef} className="w-full space-y-8">
      {!embedded && <PageHeader title="Wrap-ups" info="Your reading, remembered." />}
      <SlidingWrapUps
        monthKey={embedded ? panelMonth : routeMonth}
        onSelectMonth={embedded ? selectPanelMonth : undefined}
      />
    </div>
  );
}
