import React, { useState } from 'react';
import { verifyAccessCode } from '../services/geminiService';

interface AccessGateProps {
  onSuccess: () => void;
}

/**
 * Wird nur angezeigt, wenn serverseitig ein APP_ACCESS_CODE gesetzt ist
 * (oder ein API-Call mit 401 antwortet). Ohne gesetzten Code sieht der
 * Nutzer diesen Dialog nie.
 */
export const AccessGate: React.FC<AccessGateProps> = ({ onSuccess }) => {
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim() || checking) return;
    setChecking(true);
    setError(null);
    const result = await verifyAccessCode(code.trim());
    setChecking(false);
    if (result.ok) {
      onSuccess();
    } else {
      setError(result.error || 'Zugangscode ungültig.');
      setCode('');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="access-gate-heading"
      className="fixed inset-0 z-[100] bg-black/95 flex items-center justify-center p-4"
    >
      <form
        onSubmit={submit}
        className="w-full max-w-sm bg-hyrox-gray border border-neutral-700 rounded-lg p-6 space-y-4 shadow-2xl"
      >
        <div>
          <h2
            id="access-gate-heading"
            className="font-display text-3xl text-hyrox-yellow uppercase tracking-wider"
          >
            Zugang
          </h2>
          <p className="text-sm text-neutral-400 mt-1">
            Diese App ist durch einen Zugangscode geschützt.
          </p>
        </div>

        <input
          type="password"
          value={code}
          autoFocus
          onChange={(e) => setCode(e.target.value)}
          placeholder="Zugangscode"
          className="w-full bg-hyrox-black border border-neutral-700 rounded px-3 py-2 text-hyrox-light focus:border-hyrox-yellow focus:outline-none focus-visible:ring-2 focus-visible:ring-hyrox-yellow"
        />

        {error && <p className="text-sm text-red-500">{error}</p>}

        <button
          type="submit"
          disabled={checking || !code.trim()}
          className="w-full bg-hyrox-yellow text-hyrox-black font-bold uppercase tracking-wider py-2.5 rounded disabled:opacity-40 disabled:cursor-not-allowed hover:bg-yellow-400 transition-colors focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none min-h-[44px]"
        >
          {checking ? 'Prüfe…' : 'Entsperren'}
        </button>
      </form>
    </div>
  );
};
