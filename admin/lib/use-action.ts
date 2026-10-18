'use client';
import { useCallback, useState } from 'react';

/** Runs one admin action at a time and keeps its error message for display. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = useCallback(
    async (action: () => Promise<unknown>, onDone?: () => void) => {
      if (busy) return false;
      setBusy(true);
      setError('');
      try {
        await action();
        onDone?.();
        return true;
      } catch (caught) {
        setError(caught instanceof Error ? caught.message : 'Request failed');
        return false;
      } finally {
        setBusy(false);
      }
    },
    [busy],
  );
  return { busy, error, run };
}

/** Same key for retries of one submission; a new submission gets a new key. */
export function newIdempotencyKey() {
  return `admin-${crypto.randomUUID()}`;
}
