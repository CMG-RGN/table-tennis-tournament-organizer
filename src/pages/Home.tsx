import { useState } from 'react';
import { Link } from 'react-router-dom';
import { store } from '../data/store';
import { useAction, useLive, useUser } from '../hooks';
import type { Tournament } from '../lib/types';
import { Alert, Dialog, Loading } from '../components/ui';

const STATUS = { taslak: 'Hazırlanıyor', aktif: 'Devam ediyor', bitti: 'Tamamlandı' };
export default function Home() {
  const { data, error } = useLive(() => store.tournaments(), []);
  const { user } = useUser();
  const [del, setDel] = useState<Tournament | null>(null);
  const a = useAction();
  return (
    <>
      <div className="between head"><h1>Turnuvalar</h1>{user?.editor && <Link className="primary" to="/olustur">Yeni turnuva</Link>}</div>
      {!data ? <Loading error={error} /> : !data.length ? <p className="card">Henüz turnuva yok.</p> : (
        <ul className="tlist">{data.map((t) => (
          <li key={t.id} className="card">
            <Link to={`/turnuva/${t.id}/${t.status === 'taslak' ? 'gruplar' : t.status === 'bitti' ? 'sonuclar' : 'yapi'}`}><b>{t.name}</b>
              <span className="muted">{new Date(t.created_at).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' })}, {t.type === 'grup' ? 'gruplu' : 'herkes herkesle'}</span></Link>
            <span className={'status ' + t.status}>{STATUS[t.status]}</span>
            {user?.editor && t.status !== 'bitti' && <button className="link danger" aria-label={`${t.name} sil`} onClick={() => setDel(t)}>Sil</button>}
          </li>))}</ul>)}
      {del && <Dialog title="Turnuva silinsin mi?" onClose={() => setDel(null)}>
        <p><b>{del.name}</b> ve tüm skorları kalıcı olarak silinir. Bu işlem geri alınamaz.</p><Alert>{a.error}</Alert>
        <div className="between"><button className="link" onClick={() => setDel(null)}>Vazgeç</button><button className="primary red" disabled={a.busy} onClick={async () => { if (await a.run(() => store.deleteTournament(del.id))) setDel(null); }}>Sil</button></div>
      </Dialog>}
    </>
  );
}
