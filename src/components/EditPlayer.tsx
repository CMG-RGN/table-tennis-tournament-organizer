import { useState } from 'react';
import { store } from '../data/store';
import { useAction, useUser } from '../hooks';
import type { Player } from '../lib/types';
import { Alert, Dialog, parseRating } from './ui';

export default function EditPlayer({ p, onClose, onDeleted }: { p: Player; onClose: () => void; onDeleted?: () => void }) {
  const { user } = useUser();
  const [name, setName] = useState(p.name), [rating, setRating] = useState(String(p.rating)), [sure, setSure] = useState(false);
  const a = useAction();
  const save = async () => { if (await a.run(async () => {
    if (name.trim().length < 2) throw new Error('İsim en az 2 harf olmalı.');
    await store.updatePlayer(p.id, { name: name.trim().replace(/\s+/g, ' '), ...(user?.admin && rating !== String(p.rating) ? { rating: parseRating(rating) } : {}) });
  })) onClose(); };
  const remove = async () => {
    if (!sure) return setSure(true);
    if (await a.run(() => store.deletePlayer(p.id))) { onClose(); onDeleted?.(); }
  };
  return (
    <Dialog title="Oyuncuyu düzenle" onClose={onClose}>
      <label>İsim<input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} /></label>
      {user?.admin ? <label>Puan<input value={rating} onChange={(e) => setRating(e.target.value)} inputMode="numeric" maxLength={4} /></label>
        : <p className="muted">Puan: {p.rating}. Puanları yalnızca yöneticiler elle değiştirebilir.</p>}
      <Alert>{a.error}</Alert>
      <div className="between">
        <button className="link danger" disabled={a.busy} onClick={remove}>{sure ? 'Emin misiniz? Sil' : 'Oyuncuyu sil'}</button>
        <button className="primary" disabled={a.busy} onClick={save}>Kaydet</button>
      </div>
    </Dialog>
  );
}
