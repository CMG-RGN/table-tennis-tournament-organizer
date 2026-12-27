import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Alert } from '../components/ui';
import { store } from '../data/store';
import { useAction, useUser } from '../hooks';

export default function Account() {
  const { user } = useUser();
  const [email, setEmail] = useState(''), [password, setPassword] = useState('');
  const a = useAction(), go = useNavigate();
  if (user) return (
    <div className="card login"><h1>Hesap</h1>
      <p><b>{user.email}</b></p>
      <p className="muted">{user.admin ? 'Yönetici. Oyuncu puanları dahil her şeyi değiştirebilirsiniz.' : user.editor ? 'Skor görevlisi. Oyuncu puanlarını elle değiştirmek dışında her şeyi yapabilirsiniz.'
        : 'Bu hesap değişiklik yapmaya yetkili değil. Turnuva yöneticisinden adresinizi eklemesini isteyin.'}</p>
      <Alert>{a.error}</Alert>
      <button className="secondary" disabled={a.busy} onClick={() => a.run(() => store.signOut())}>Çıkış yap</button></div>);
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
