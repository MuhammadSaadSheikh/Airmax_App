'use client';
import { useState } from 'react';
export function useCursor() {
  const [cursors, setCursors] = useState<string[]>(['']);
  return {
    query: `?limit=25${cursors.at(-1) ? `&cursor=${encodeURIComponent(cursors.at(-1)!)}` : ''}`,
    previous:
      cursors.length > 1
        ? () => setCursors(values => values.slice(0, -1))
        : undefined,
    next: (cursor: string) => setCursors(values => [...values, cursor]),
    /** Back to the first page, e.g. when the search term changes. */
    reset: () => setCursors(['']),
  };
}
export function Pagination({
  previous,
  next,
  disabled,
}: {
  previous?: () => void;
  next?: () => void;
  disabled?: boolean;
}) {
  return (
    <div className="my-5 flex gap-5">
      <button
        disabled={!previous || disabled}
        onClick={previous}
        className="text-blue-600 disabled:opacity-40"
      >
        Previous
      </button>
      <button
        disabled={!next || disabled}
        onClick={next}
        className="text-blue-600 disabled:opacity-40"
      >
        Next
      </button>
    </div>
  );
}
export const fieldClass =
  'mt-2 w-full rounded-xl border border-slate-200 bg-white p-3';
export const buttonClass =
  'rounded-xl bg-blue-600 px-4 py-3 font-bold text-white disabled:opacity-40';
export const linkButtonClass =
  'font-bold text-blue-600 hover:text-blue-700 disabled:opacity-40';
