import { useCallback, useEffect, useRef, useState } from 'react';
import { opsGet } from './ui';

// Empty is meaningful only when the current request returned a confirmed list.
export function useVerifiedRows<T>(view: string) {
  const [rows, setRows] = useState<T[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [error, setError] = useState('');
  const request = useRef(0);
  const reload = useCallback(async () => {
    const id = ++request.current;
    setState('loading'); setError('');
    const { data } = await opsGet(view);
    if (id !== request.current) return;
    if (data.error || !Array.isArray(data.rows)) {
      setError(data.error || 'Source did not return a verified list');
      setState('failed');
      return;
    }
    setRows(data.rows);
    setState('ready');
  }, [view]);
  useEffect(() => { void reload(); return () => { ++request.current; }; }, [reload]);
  return { rows, state, error, ready: state === 'ready', reload };
}
