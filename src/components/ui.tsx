import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { store } from '../data/store';
import { useAction, useUser } from '../hooks';
import { START_RATING } from '../lib/rating';
import type { Player } from '../lib/types';

export const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');
export const Alert = ({ children }: { children: ReactNode }) => (children ? <p role="alert" className="alert">{children}</p> : null);
export const Loading = ({ error }: { error: string }) => (error ? <Alert>{error}</Alert> : <p className="muted">Yükleniyor…</p>);

/** A window in the middle of the screen; on phones it slides up from the bottom. */
export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return (
    <dialog ref={ref} aria-label={title} onClose={onClose} onClick={(e) => { if (e.target === ref.current) onClose(); }}>
      <div className="dialog"><div className="between"><h2>{title}</h2><button className="x" aria-label="Kapat" onClick={onClose}>×</button></div>{children}</div>
    </dialog>
  );
}

/** One choice out of a few. */
export function Segments<T extends string | number>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return <div className="segments" role="group" aria-label={label}>{options.map(([v, text]) => <button key={v} type="button" aria-pressed={v === value} onClick={() => onChange(v)}>{text}</button>)}</div>;
}

export function parseRating(s: string): number {
  const n = Number(s.trim());
  if (!/^\d+$/.test(s.trim()) || n < 100 || n > 3000) throw new Error('Puan 100 ile 3000 arasında bir tam sayı olmalı.');
  return n;
}

/** Only admins can choose the starting rating. */
export function NewPlayer({ onAdded }: { onAdded?: (p: Player) => void }) {
  const { user } = useUser();
  const [name, setName] = useState(''), [rating, setRating] = useState(String(START_RATING));
  const a = useAction();
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    await a.run(async () => {
      if (name.trim().length < 2) throw new Error('İsim en az 2 harf olmalı.');
      const p = await store.addPlayer(name.replace(/\s+/g, ' '), user?.admin ? parseRating(rating) : undefined);
      setName(''); setRating(String(START_RATING)); onAdded?.(p);
    });
  };
  return (
    <form onSubmit={submit} className="stack">
      <div className="newplayer">
        <label>İsim<input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} /></label>
        {user?.admin && <label>Puan<input value={rating} onChange={(e) => setRating(e.target.value)} inputMode="numeric" maxLength={4} /></label>}
        <button className="primary" disabled={a.busy}>Ekle</button>
      </div>
      {!user?.admin && <p className="muted">Yeni oyuncu {START_RATING} puanla başlar.</p>}
      <Alert>{a.error}</Alert>
    </form>
  );
}
