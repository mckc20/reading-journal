const statAccents = {
  reading: "var(--primary)",
  pages: "var(--palette-plan, #506f88)",
  time: "var(--palette-goal, #8c546d)",
  achievement: "var(--rating)",
};

export function StatCard({
  label,
  value,
  detail,
  icon: Icon,
  tone = "reading",
  coverUrl,
  artwork,
  portrait = false,
}: {
  label: string;
  value: React.ReactNode;
  detail?: React.ReactNode;
  icon: React.ComponentType<{ className?: string }>;
  tone?: keyof typeof statAccents;
  coverUrl?: string | null;
  artwork?: React.ReactNode;
  portrait?: boolean;
}) {
  const accent = statAccents[tone];

  return (
    <div
      className="relative isolate flex min-h-28 min-w-0 items-start justify-between gap-3 overflow-hidden rounded-2xl p-4"
      style={{ backgroundColor: `color-mix(in oklab, ${accent} 18%, var(--card))` }}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-12 top-1/2 -z-10 -translate-y-1/2 -rotate-12 opacity-20"
        style={{ color: accent }}
      >
        <Icon className="size-44 stroke-[1.25]" />
      </div>
      <div className="min-w-0">
        <p className="rj-eyebrow font-medium">{label}</p>
        <div className="rj-display mt-1.5 wrap-anywhere text-2xl leading-tight">{value}</div>
        {detail && <div className="mt-1 text-xs text-muted-foreground">{detail}</div>}
      </div>
      {artwork ?? (coverUrl && (
        <div className="flex min-h-28 w-20 shrink-0 items-center justify-center self-stretch">
          <img src={coverUrl} alt="" className={portrait
            ? "aspect-square w-full rounded-full object-cover"
            : "max-h-32 w-full rounded-sm object-contain"} />
        </div>
      ))}
    </div>
  );
}
