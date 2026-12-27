import { useState } from 'react';
import { Link } from 'react-router-dom';
import AddToPhone from '../components/AddToPhone';
import { Alert, Dialog, Loading } from '../components/ui';
import { store } from '../data/store';
import { useAction, useLive, useUser } from '../hooks';
import { formatDate } from '../lib/dates';
import type { Tournament } from '../lib/types';

const STATUS = { draft: 'Hazırlanıyor', active: 'Devam ediyor', finished: 'Tamamlandı' };
const status = (t: Tournament) => (t.ended_early ? 'Erken bitirildi' : STATUS[t.status]);
export default function Home() {
  const { data, error } = useLive(() => store.tournaments(), []);
  const { user } = useUser();
  const [del, setDel] = useState<Tournament | null>(null);
  const a = useAction();
  const list = (ts: Tournament[]) => (
    <ul className="fixtures">{ts.map((t) => (
      <li key={t.id}>
        <Link to={`/turnuva/${t.id}/${t.status === 'draft' ? 'gruplar' : t.status === 'finished' ? 'sonuclar' : 'yapi'}`}>
          <time dateTime={t.played_on}><b>{formatDate(t.played_on, { day: 'numeric' })}</b>{formatDate(t.played_on, { month: 'short' })} {t.played_on.slice(0, 4)}</time>
          <span className="who"><b>{t.name}</b><span className="muted">{t.type === 'groups' ? 'Gruplu' : 'Herkes herkesle'}</span><span className="muted">{t.tables} masa</span></span>
          <span className={'status ' + t.status}>{status(t)}</span></Link>
        {user?.editor && t.status !== 'finished' && <button className="x" aria-label={`${t.name} sil`} onClick={() => setDel(t)}>×</button>}
      </li>))}</ul>);
  const open = data?.filter((t) => t.status !== 'finished') ?? [], past = data?.filter((t) => t.status === 'finished') ?? [];
  return (
    <>
      <div className="head"><h1>Turnuvalar</h1>{user?.editor && <Link className="primary" to="/olustur">Yeni turnuva</Link>}</div>
      {!data ? <Loading error={error} /> : !data.length ? <p className="card">Henüz turnuva yok.</p> : <>
        {open.length > 0 && list(open)}
        {past.length > 0 && <><h2 className="gap">Tamamlananlar</h2>{list(past)}</>}</>}
      <AddToPhone />
      {del && <Dialog title="Turnuva silinsin mi?" onClose={() => setDel(null)}>
        <p><b>{del.name}</b> ve tüm skorları kalıcı olarak silinir. Bu maçlardan gelen puan değişiklikleri de geri alınır.</p><Alert>{a.error}</Alert>
        <div className="between"><button className="link" onClick={() => setDel(null)}>Vazgeç</button><button className="primary red" disabled={a.busy} onClick={async () => { if (await a.run(() => store.deleteTournament(del.id))) setDel(null); }}>Sil</button></div>
      </Dialog>}
    </>
  );
}
