function Block({ className = "" }: { className?: string }) {
  return <div aria-hidden="true" className={`motion-safe:animate-pulse rounded-[2px] bg-slate-200 ${className}`} />;
}

function ProductCardSkeleton() {
  return <div className="overflow-hidden rounded-[2px] border border-slate-200 bg-white p-2.5 sm:p-4"><Block className="aspect-[4/3] w-full bg-slate-100 sm:aspect-square"/><Block className="mt-3 h-3 w-1/3"/><Block className="mt-2 h-4 w-full"/><Block className="mt-1 h-4 w-4/5"/><Block className="mt-2 h-3 w-20"/><Block className="mt-3 h-5 w-1/2"/><Block className="mt-2 h-9 w-full sm:mt-3"/></div>;
}

export default function ProductsLoading() {
  return <main aria-busy="true" aria-label="Đang tải sản phẩm" className="min-h-screen bg-vnx-bg py-6 sm:py-8"><div className="mx-auto max-w-[1440px] space-y-5 px-4 sm:px-6 lg:px-8">
    <div className="flex gap-2"><Block className="h-4 w-16"/><Block className="h-4 w-28"/></div>
    <div className="flex flex-wrap items-center justify-between gap-4 rounded-[2px] border border-slate-200 bg-white p-4"><div className="space-y-2"><Block className="h-6 w-48"/><Block className="h-4 w-36"/></div><div className="flex gap-2"><Block className="h-10 w-32"/><Block className="h-10 w-32"/></div></div>
    <div className="grid gap-4 lg:grid-cols-[220px_minmax(0,1fr)] 2xl:gap-5"><aside className="hidden self-start rounded-[2px] border border-slate-200 bg-white p-3 lg:block 2xl:p-4"><Block className="h-5 w-36"/>{Array.from({length:6},(_,i)=><div key={i} className="mt-5 border-b border-slate-100 pb-4"><Block className="h-4 w-3/4"/>{Array.from({length:3},(_,j)=><Block key={j} className="mt-3 h-4 w-full"/>)}</div>)}</aside><section className="min-w-0"><div className="mb-3 flex flex-wrap gap-2"><Block className="h-10 min-w-40 flex-1"/><Block className="h-10 w-36"/><Block className="h-10 w-32"/></div><div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">{Array.from({length:8},(_,i)=><ProductCardSkeleton key={i}/>)}</div><div className="mt-5 flex justify-center gap-2"><Block className="h-9 w-9"/><Block className="h-9 w-9"/><Block className="h-9 w-9"/><Block className="h-9 w-9"/></div></section></div>
  </div></main>;
}
