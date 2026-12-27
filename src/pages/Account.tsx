import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import DeleteHistory from '../components/DeleteHistory';
import { Alert, Loading } from '../components/ui';
import { store } from '../data/store';
import { useAction, useLive, useUser } from '../hooks';

/** Admins only: deletes the history of everyone before a date. */
function History() {
  const { data, error } = useLive(() => store.tournaments(), []);
  const [open, setOpen] = useState(false), [done, setDone] = useState(false);
  if (!data) return <Loading error={error} />;
  const names = (ts: typeof data) => ts.slice(0, 5).map((t) => t.name).join(', ') + (ts.length > 5 ? ` ve ${ts.length - 5} turnuva daha` : '');
  const preview = (before: string) => {
    const old = data.filter((t) => t.played_on < before), past = old.filter((t) => t.status === 'finished'), running = old.filter((t) => t.status !== 'finished');
    return { empty: false, text: <>
      <p>{past.length ? <>Skorlarıyla birlikte silinecek <b>{past.length} turnuva</b>: {names(past)}.</> : 'Bu tarihten önce tamamlanmış turnuva yok.'} Bütün oyuncuların bu tarihten önceki puan geçmişi de silinir.</p>
      <p>Oyuncular ve şimdiki puanları kalır. Silinen maçlar maç ve galibiyet sayılarından düşer.</p>
      {running.length > 0 && <p className="muted">Bitirilmemiş turnuvalar silinmez: {names(running)}. Bunları önce bitirin ya da listeden silin.</p>}</> };
  };
  return (
    <div className="card login"><h2>Eski geçmişi sil</h2>
      <p className="muted">Seçtiğiniz tarihten önceki bütün turnuvaları, skorları ve puan geçmişini siler. Oyuncuların şimdiki puanları değişmez.</p>
      {done && <p role="status" className="note">Geçmiş silindi.</p>}
      <button className="secondary danger" onClick={() => { setDone(false); setOpen(true); }}>Tarih seç</button>
      {open && <DeleteHistory title="Bütün geçmişi sil" preview={preview} onDelete={async (d) => { await store.deleteAllHistory(d); setDone(true); }} onClose={() => setOpen(false)} />}
    </div>
  );
}

export default function Account() {
  const { user } = useUser();
  const [email, setEmail] = useState(''), [password, setPassword] = useState('');
  const a = useAction(), go = useNavigate();
  if (user) return (<>
    <div className="card login"><h1>Hesap</h1>
      <p><b>{user.email}</b></p>
      <p className="muted">{user.admin ? 'Yönetici. Oyuncu puanları dahil her şeyi değiştirebilirsiniz.' : user.editor ? 'Skor görevlisi. Oyuncu puanlarını elle değiştirmek ve geçmişi silmek dışında her şeyi yapabilirsiniz.'
        : 'Bu hesap değişiklik yapmaya yetkili değil. Turnuva yöneticisinden adresinizi eklemesini isteyin.'}</p>
      <Alert>{a.error}</Alert>
      <button className="secondary" disabled={a.busy} onClick={() => a.run(() => store.signOut())}>Çıkış yap</button></div>
    {user.admin && <History />}</>);
  return (
    <form className="card login" onSubmit={async (e: FormEvent) => { e.preventDefault(); if (await a.run(() => store.signIn(email, password))) go('/'); }}>
      <h1>Giriş yap</h1>
      <p className="muted">Skor girmek için kayıtlı e-posta gerekir. Turnuvayı izlemek için giriş yapmanız gerekmez.</p>
      <label>E-posta<input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
      <label>Şifre<input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></label>
      <Alert>{a.error}</Alert>
      <button className="primary" disabled={a.busy}>Giriş yap</button>
      <Link to="/">Giriş yapmadan izle</Link>
    </form>
  );
}
