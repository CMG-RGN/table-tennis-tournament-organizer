import '@fontsource-variable/archivo/wdth.css';
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter, Link, NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Icon } from './components/icons';
import { store, type User } from './data/store';
import { UserContext } from './hooks';
import Account from './pages/Account';
import Create from './pages/Create';
import Home from './pages/Home';
import PlayerPage from './pages/Player';
import Players from './pages/Players';
import TournamentPage from './pages/Tournament';
import './style.css';

function App() {
  const [user, setUser] = useState<User | null>(null), [ready, setReady] = useState(false);
  useEffect(() => store.onUser((u) => { setUser(u); setReady(true); }), []);
  const { pathname } = useLocation();
  // Switching tabs inside a tournament keeps the scroll position near the tabs.
  const place = pathname.replace(/^(\/turnuva\/[^/]+)\/(yapi|masalar|sonuclar)$/, '$1');
  useEffect(() => { window.scrollTo(0, 0); }, [place]);
  const inTournament = pathname.startsWith('/turnuva/');
  return (
    <UserContext.Provider value={{ user, ready }}>
      <header className="top"><div>
        <Link className="brand" to="/"><img src="./logo.svg" alt="" width="34" height="34" />Turnuva Planlayıcı</Link>
        <nav aria-label="Ana menü">
          <NavLink to="/" end className={({ isActive }) => (isActive || inTournament ? 'active' : '')}><Icon name="tournaments" />Turnuvalar</NavLink>
          <NavLink to="/oyuncular"><Icon name="players" />Oyuncular</NavLink>
          {user?.editor && <NavLink to="/olustur"><Icon name="add" />Oluştur</NavLink>}
          {!store.demo && <NavLink to="/giris"><Icon name="account" />{user ? 'Hesap' : 'Giriş yap'}</NavLink>}
        </nav></div></header>
      {store.demo && <p className="demo">Deneme modu: Supabase bağlı değil, veriler yalnızca bu tarayıcıda saklanır.</p>}
      <main>
        <Routes>
          <Route path="/" element={<Home />} /><Route path="/oyuncular" element={<Players />} /><Route path="/oyuncular/:id" element={<PlayerPage />} />
          <Route path="/olustur" element={!ready ? null : user?.editor ? <Create /> : <Navigate to="/giris" replace />} />
          <Route path="/giris" element={<Account />} /><Route path="/turnuva/:id/:tab?" element={<TournamentPage />} />
          <Route path="*" element={<><h1>Sayfa bulunamadı</h1><Link to="/">Turnuvalara dön</Link></>} />
        </Routes></main>
    </UserContext.Provider>
  );
}
createRoot(document.getElementById('root')!).render(<StrictMode><HashRouter><App /></HashRouter></StrictMode>);
