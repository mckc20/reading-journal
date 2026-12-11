export default function ChartScrubGuide({ x, y }: { x: number; y?: number }) {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-[5]">
      <div className="absolute inset-y-0 border-l border-dashed border-primary/60" style={{ left: `${x}%` }} />
      {y !== undefined && (
        <div className="absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-background bg-primary" style={{ left: `${x}%`, top: y }} />
      )}
    </div>
  );
}
