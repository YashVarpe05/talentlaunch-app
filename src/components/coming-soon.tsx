export function ComingSoon({
  title,
  phase,
  children,
}: {
  title: string;
  phase: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="mx-auto max-w-2xl">
      <div className="flex items-center gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 font-mono text-[10px] uppercase tracking-wider text-foreground/40">
          {phase}
        </span>
      </div>
      <div className="mt-6 rounded-2xl border border-dashed border-white/12 p-8 text-center text-foreground/55">
        {children ?? "This flow is coming up in a later phase."}
      </div>
    </div>
  );
}
