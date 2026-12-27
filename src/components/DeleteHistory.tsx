import { useState, type ReactNode } from 'react';
import { useAction } from '../hooks';
import { formatDate, isDate, tomorrow } from '../lib/dates';
import { Alert, Dialog } from './ui';

/** Asks for a date, shows what would be deleted, then deletes it. Only admins get to see this. */
export default function DeleteHistory({ title, preview, onDelete, onClose }: {
  title: string; preview: (before: string) => { empty: boolean; text: ReactNode }; onDelete: (before: string) => Promise<void>; onClose: () => void;
}) {
  const [date, setDate] = useState(''), [sure, setSure] = useState(false);
  const a = useAction(), valid = isDate(date) && date <= tomorrow(), p = valid ? preview(date) : null;
  return (
    <Dialog title={title} onClose={onClose}>
      <label>Bu tarihten öncesini sil<input type="date" value={date} min="2000-01-01" max={tomorrow()} onChange={(e) => { setDate(e.target.value); setSure(false); }} />
        <span className="muted hint">{valid ? `${formatDate(date)} ve sonrası kalır.` : date ? 'En geç yarının tarihi seçilebilir.' : 'Seçtiğiniz gün silinmez. Bugünü de silmek için yarını seçin.'}</span></label>
      {p?.text}
      {p && !p.empty && <label className="check"><input type="checkbox" checked={sure} onChange={() => setSure(!sure)} /><span><b>Kalıcı olarak silinsin</b>Bu işlem geri alınamaz.</span></label>}
      <Alert>{a.error}</Alert>
      <div className="between"><button className="link" onClick={onClose}>Vazgeç</button><button className="primary red" disabled={!p || p.empty || !sure || a.busy} onClick={async () => { if (await a.run(() => onDelete(date))) onClose(); }}>Geçmişi sil</button></div>
    </Dialog>
  );
}
