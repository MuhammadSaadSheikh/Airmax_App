'use client';
import { useState } from 'react';
export default function Login() {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier, password }),
      });
      if (!response.ok) {
        const body = await response.json();
        throw new Error(body.errors?.[0]?.message ?? 'Sign in failed');
      }
      window.location.assign('/');
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Unable to sign in');
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="grid min-h-screen place-items-center p-5">
      <form onSubmit={submit} className="panel w-full max-w-md p-8">
        <p className="text-sm font-black tracking-[.3em] text-[#00c8ff]">
          AIRMAX
        </p>
        <h1 className="mt-5 text-3xl font-black">Admin sign in</h1>
        <p className="muted mt-2 text-sm">
          Authorized operations personnel only.
        </p>
        <label className="mt-8 block text-sm font-bold">
          Email or phone
          <input
            autoComplete="username"
            required
            className="mt-2 w-full rounded-xl border border-[#20365e] bg-[#050b1e] p-4"
            value={identifier}
            onChange={event => setIdentifier(event.target.value)}
          />
        </label>
        <label className="mt-4 block text-sm font-bold">
          Password
          <input
            autoComplete="current-password"
            required
            type="password"
            className="mt-2 w-full rounded-xl border border-[#20365e] bg-[#050b1e] p-4"
            value={password}
            onChange={event => setPassword(event.target.value)}
          />
        </label>
        {error && (
          <p role="alert" className="mt-3 text-sm text-rose-400">
            {error}
          </p>
        )}
        <button
          disabled={busy}
          className="mt-6 w-full rounded-xl bg-[#00c8ff] p-4 font-black text-[#050b1e] disabled:opacity-40"
        >
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
    </main>
  );
}
