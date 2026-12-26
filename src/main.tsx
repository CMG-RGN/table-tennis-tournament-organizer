import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter, Link, NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { store, type User } from './data/store';
import { UserContext, message } from './hooks';
import Create from './pages/Create';
import Home from './pages/Home';
import Login from './pages/Login';
import PlayerPage from './pages/Player';
import Players from './pages/Players';
import TournamentPage from './pages/Tournament';
import './style.css';

function App() {
  const [user, setUser] = useState<User | null>(null), [ready, setReady] = useState(false), [error, setError] = useState('');
  useEffect(() => store.onUser((u) => { setUser(u); setReady(true); }), []);
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  const id = pathname.match(/^\/turnuva\/([^/]+)/)?.[1];
  return (
    <UserContext.Provider value={{ user, ready }}>
      <header><div className="bar"><Link className="brand" to="/">Turnuva Planlayıcı</Link>
        <nav><NavLink to="/" end>Turnuvalar</NavLink><NavLink to="/oyuncular">Oyuncular</NavLink>{user?.editor && <NavLink to="/olustur">Oluştur</NavLink>}
          {id && <span className="wide"><NavLink to={`/turnuva/${id}/yapi`}>Turnuva yapısı</NavLink><NavLink to={`/turnuva/${id}/masalar`}>Masalar</NavLink><NavLink to={`/turnuva/${id}/sonuclar`}>Sonuçlar</NavLink></span>}
          {!store.demo && (user ? <button onClick={() => store.signOut().catch((e) => setError(message(e)))}>Çıkış yap</button> : <NavLink to="/giris">Giriş yap</NavLink>)}</nav></div></header>
      {store.demo && <p className="demo">Deneme modu: Supabase bağlı değil, veriler yalnızca bu tarayıcıda saklanır.</p>}
      <main>{error && <p role="alert" className="alert">{error}</p>}
        <Routes>
          <Route path="/" element={<Home />} /><Route path="/oyuncular" element={<Players />} /><Route path="/oyuncular/:id" element={<PlayerPage />} />
          <Route path="/olustur" element={!ready ? null : user?.editor ? <Create /> : <Navigate to="/giris" replace />} />
          <Route path="/giris" element={<Login />} /><Route path="/turnuva/:id/:tab?" element={<TournamentPage />} />
          <Route path="*" element={<><h1>Sayfa bulunamadı</h1><Link to="/">Turnuvalara dön</Link></>} />
        </Routes></main>
    </UserContext.Provider>
  );
}
createRoot(document.getElementById('root')!).render(<StrictMode><HashRouter><App /></HashRouter></StrictMode>);
