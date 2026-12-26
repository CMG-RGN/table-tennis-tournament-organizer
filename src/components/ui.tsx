import { useEffect, useRef, type FormEvent, type ReactNode } from 'react';
import { useState } from 'react';
import { store } from '../data/store';
import type { Player } from '../lib/types';
import { useAction } from '../hooks';

export const Alert = ({ children }: { children: ReactNode }) => (children ? <p role="alert" className="alert">{children}</p> : null);
export const Loading = ({ error }: { error: string }) => (error ? <Alert>{error}</Alert> : <p className="muted">Yükleniyor…</p>);

export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return (
    <dialog ref={ref} aria-label={title} onClose={onClose} onClick={(e) => { if (e.target === ref.current) onClose(); }}>
      <div className="dialog"><div className="between"><h2>{title}</h2><button className="x" aria-label="Kapat" onClick={onClose}>×</button></div>{children}</div>
    </dialog>
  );
}

export function parseRating(s: string): number {
  const n = Number(s.trim());
  if (!/^\d+$/.test(s.trim()) || n < 100 || n > 3000) throw new Error('Puan 100 ile 3000 arasında bir tam sayı olmalı.');
  return n;
}

export function NewPlayer({ onAdded }: { onAdded?: (p: Player) => void }) {
  const [name, setName] = useState(''), [rating, setRating] = useState('1200');
  const a = useAction();
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    await a.run(async () => {
      if (name.trim().length < 2) throw new Error('İsim en az 2 harf olmalı.');
      const p = await store.addPlayer(name.replace(/\s+/g, ' '), parseRating(rating));
      setName(''); setRating('1200'); onAdded?.(p);
    });
  };
  return (
    <form onSubmit={submit} className="stack">
      <div className="newplayer">
        <label>İsim<input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} /></label>
        <label>Puan<input value={rating} onChange={(e) => setRating(e.target.value)} inputMode="numeric" maxLength={4} /></label>
        <button className="primary" disabled={a.busy}>Ekle</button>
      </div>
      <Alert>{a.error}</Alert>
    </form>
  );
}
