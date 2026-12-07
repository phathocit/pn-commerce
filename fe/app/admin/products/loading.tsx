export default function AdminProductsLoading() {
  return (
    <div className="p-6 space-y-6">
      {/* Header Skeleton */}
      <div className="flex items-center justify-between">
        <div className="space-y-1">
          <div className="h-8 w-56 animate-pulse rounded bg-slate-200" />
          <div className="h-4 w-72 animate-pulse rounded bg-slate-200" />
        </div>
        <div className="h-10 w-36 animate-pulse rounded-lg bg-blue-100" />
      </div>

      {/* Filter / Search Bar Skeleton */}
      <div className="flex gap-4 rounded-lg border border-slate-200 bg-white p-4">
        <div className="h-10 flex-1 animate-pulse rounded-lg bg-slate-100" />
        <div className="h-10 w-44 animate-pulse rounded-lg bg-slate-100" />
        <div className="h-10 w-44 animate-pulse rounded-lg bg-slate-100" />
      </div>

      {/* Table Skeleton */}
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <div className="h-12 border-b border-slate-200 bg-slate-50" />
        <div className="divide-y divide-slate-100 p-4 space-y-4">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="flex items-center justify-between py-3">
              <div className="flex items-center gap-4">
                <div className="h-12 w-12 animate-pulse rounded bg-slate-100" />
                <div className="space-y-1.5">
                  <div className="h-5 w-48 animate-pulse rounded bg-slate-200" />
                  <div className="h-3.5 w-32 animate-pulse rounded bg-slate-200" />
                </div>
              </div>
              <div className="h-5 w-20 animate-pulse rounded-full bg-slate-200" />
              <div className="h-5 w-24 animate-pulse rounded bg-slate-200" />
              <div className="flex gap-2">
                <div className="h-8 w-8 animate-pulse rounded bg-slate-100" />
                <div className="h-8 w-8 animate-pulse rounded bg-slate-100" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
