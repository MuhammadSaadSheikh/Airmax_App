'use client';
import { useCallback, useEffect, useState } from 'react';
import { api } from './api';
import type { Envelope } from './backend';
export function useApi<T>(path: string) {
  const [revision, setRevision] = useState(0);
  const key = `${path}:${revision}`;
  const [state, setState] = useState<{
    key: string;
    result?: Envelope<T>;
    error?: string;
  }>();
  const reload = useCallback(() => setRevision(value => value + 1), []);
  useEffect(() => {
    let active = true;
    api<T>(path)
      .then(result => {
        if (active) setState({ key, result });
      })
      .catch(error => {
        if (active)
          setState({
            key,
            error:
              error instanceof Error ? error.message : 'Unable to load data',
          });
      });
    return () => {
      active = false;
    };
  }, [path, key]);
  const current = state?.key === key ? state : undefined;
  return {
    data: current?.result?.data,
    pagination: current?.result?.meta.pagination,
    error: current?.error,
    loading: !current,
    reload,
  };
}
