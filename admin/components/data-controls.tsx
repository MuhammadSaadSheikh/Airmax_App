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
        className="text-[#00c8ff] disabled:opacity-40"
      >
        Previous
      </button>
      <button
        disabled={!next || disabled}
        onClick={next}
        className="text-[#00c8ff] disabled:opacity-40"
      >
        Next
      </button>
    </div>
  );
}
export const fieldClass =
  'mt-2 w-full rounded-xl border border-[#20365e] bg-[#050b1e] p-3';
export const buttonClass =
  'rounded-xl bg-[#00c8ff] px-4 py-3 font-bold text-[#050b1e] disabled:opacity-40';
