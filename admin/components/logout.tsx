'use client';
import { useState } from 'react';
export function Logout() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function logout() {
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/session', { method: 'DELETE' });
      if (!response.ok) {
        setError(
          'Local session cleared. Server revocation could not be confirmed.',
        );
        return;
      }
      window.location.assign('/login');
    } catch {
      setError('Sign out failed. Please retry.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button
        disabled={busy}
        onClick={logout}
        className="mt-6 px-4 text-sm text-[#00c8ff]"
      >
        {busy ? 'Signing out…' : 'Sign out'}
      </button>
      {error && (
        <p role="alert" className="mt-3 text-sm text-rose-400">
          {error}
        </p>
      )}
    </>
  );
}
