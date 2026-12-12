import React from 'react';

export default function PageSkeleton() {
  return (
    <div className="p-4 sm:p-6 space-y-4 w-full animate-pulse">
      {/* Header / Toolbar Skeleton */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200/80 flex items-center justify-between gap-4">
        <div className="h-9 bg-slate-100 rounded-xl w-64"></div>
        <div className="flex gap-2">
          <div className="h-9 bg-slate-100 rounded-xl w-24"></div>
          <div className="h-9 bg-slate-100 rounded-xl w-24"></div>
        </div>
      </div>

      {/* KPI Cards Skeleton */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[...Array(4)].map((_, i) => (
          <div key={i} className="bg-white p-4 rounded-2xl border border-slate-200/80 space-y-2">
            <div className="h-3 bg-slate-100 rounded w-1/2"></div>
            <div className="h-7 bg-slate-200/70 rounded w-1/3"></div>
          </div>
        ))}
      </div>

      {/* Table / Content Skeleton */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-3">
        <div className="h-10 bg-slate-100 rounded-xl w-full"></div>
        {[...Array(8)].map((_, i) => (
          <div key={i} className="h-11 bg-slate-50 rounded-xl w-full"></div>
        ))}
      </div>
    </div>
  );
}
