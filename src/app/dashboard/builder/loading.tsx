export default function BuilderLoading() {
  return (
    <div className="mx-auto w-full max-w-[1920px]" aria-busy="true" aria-label="Loading Resume Builder">
      <div className="builder-loading-shell overflow-hidden rounded-lg border border-ui bg-surface shadow-card">
        <div className="flex min-h-14 items-center justify-between gap-4 border-b border-ui bg-surface-elevated px-3">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <span className="ui-skeleton h-8 w-8 rounded-md" />
            <span className="ui-skeleton h-4 w-44 max-w-[45vw] rounded" />
          </div>
          <div className="flex gap-2"><span className="ui-skeleton h-8 w-8 rounded-md" /><span className="ui-skeleton hidden h-8 w-20 rounded-md sm:block" /></div>
        </div>
        <div className="grid min-h-[620px] grid-cols-1 lg:grid-cols-[200px_minmax(0,1fr)_300px]">
          <aside className="hidden border-r border-ui bg-surface-elevated p-3 lg:block">
            <span className="ui-skeleton block h-4 w-20 rounded" />
            <div className="mt-6 space-y-3">{Array.from({ length: 6 }, (_, index) => <span key={index} className="ui-skeleton block h-12 rounded-md" />)}</div>
          </aside>
          <main className="bg-background/70 p-3 sm:p-5">
            <div className="ui-skeleton mx-auto mb-3 h-10 w-full max-w-3xl rounded-md" />
            <div className="ui-skeleton mx-auto aspect-[210/297] w-full max-w-[720px] rounded-sm bg-white/90" />
          </main>
          <aside className="hidden border-l border-ui bg-surface-elevated p-3 lg:block">
            <span className="ui-skeleton block h-4 w-24 rounded" />
            <div className="mt-6 space-y-3"><span className="ui-skeleton block h-10 rounded-md" /><span className="ui-skeleton block h-24 rounded-md" /><span className="ui-skeleton block h-32 rounded-md" /></div>
          </aside>
        </div>
        <div className="flex min-h-8 items-center gap-4 border-t border-ui bg-surface-elevated px-3"><span className="ui-skeleton h-3 w-16 rounded" /><span className="ui-skeleton h-3 w-28 rounded" /></div>
      </div>
      <span className="sr-only">Preparing the document editor</span>
    </div>
  );
}
