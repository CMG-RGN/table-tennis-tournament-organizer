import { useState, type FormEvent } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { store } from '../data/store';
import { useAction, useUser } from '../hooks';
import { Alert } from '../components/ui';

export default function Login() {
  const { user } = useUser();
  const [email, setEmail] = useState(''), [pw, setPw] = useState('');
  const a = useAction();
  if (user?.editor) return <Navigate to="/" replace />;
  if (user) return <div className="card login"><h1>Yetki gerekli</h1><p>{user.email} hesabı skor girmeye yetkili değil. Turnuva yöneticisinden bu adresi yetkililer listesine eklemesini isteyin.</p><button className="primary" onClick={() => a.run(() => store.signOut())}>Çıkış yap</button></div>;
  return (
    <form className="card login" onSubmit={(e: FormEvent) => { e.preventDefault(); void a.run(() => store.signIn(email, pw)); }}>
      <h1>Giriş yap</h1>
      <p className="muted">Skor girmek için kayıtlı e-posta gerekir. Turnuvayı izlemek için giriş yapmanız gerekmez.</p>
      <label>E-posta<input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
      <label>Şifre<input type="password" autoComplete="current-password" required value={pw} onChange={(e) => setPw(e.target.value)} /></label>
      <Alert>{a.error}</Alert>
      <button className="primary big" disabled={a.busy}>Giriş yap</button>
      <Link to="/">Giriş yapmadan izle</Link>
    </form>
  );
}
