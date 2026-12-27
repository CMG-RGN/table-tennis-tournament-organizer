import { useState } from 'react';
import { createPortal } from 'react-dom';
import { store } from '../data/store';
import { useAction } from '../hooks';
import { formatDate, isDate } from '../lib/dates';
import type { Tournament } from '../lib/types';
import { Alert, Dialog } from './ui';

/** The tournament date, with a button to correct it at any stage. */
export default function TournamentDate({ t, editor, onSaved }: { t: Tournament; editor: boolean; onSaved: () => Promise<void> }) {
  const [open, setOpen] = useState(false);
  return (
    <>{formatDate(t.played_on)}{editor && <> <button className="link" onClick={() => setOpen(true)} aria-label="Tarihi değiştir">Değiştir</button></>}
      {open && createPortal(<ChangeDate t={t} onClose={() => setOpen(false)} onSaved={onSaved} />, document.body)}</>
  );
}

function ChangeDate({ t, onClose, onSaved }: { t: Tournament; onClose: () => void; onSaved: () => Promise<void> }) {
  const [date, setDate] = useState(t.played_on);
  const a = useAction();
  const save = async () => { if (await a.run(async () => {
    if (!isDate(date)) throw new Error('Geçerli bir turnuva tarihi seçin.');
    if (date !== t.played_on) { await store.updateTournament(t.id, { played_on: date }); await onSaved(); }
  })) onClose(); };
  return (
    <Dialog title="Turnuva tarihi" onClose={onClose}>
      <label>Tarih<input type="date" value={date} min="2000-01-01" max="2100-12-31" onChange={(e) => setDate(e.target.value)} />{isDate(date) && <span className="muted hint">{formatDate(date)}</span>}</label>
      {t.status === 'finished' && <p className="muted">Puanlar değişmez, oyuncuların puan geçmişindeki tarih de düzeltilir.</p>}
      <Alert>{a.error}</Alert>
      <div className="between"><button className="link" onClick={onClose}>Vazgeç</button><button className="primary" disabled={a.busy} onClick={save}>Kaydet</button></div>
    </Dialog>
  );
}
