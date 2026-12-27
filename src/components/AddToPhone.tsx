import { useEffect, useState } from 'react';

interface InstallEvent extends Event { prompt(): Promise<unknown> }
// Android browsers offer this once, soon after the page loads, so it is caught before anything is drawn.
let offer: InstallEvent | null = null;
const listeners = new Set<() => void>();
const set = (e: InstallEvent | null) => { offer = e; listeners.forEach((f) => f()); };
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); set(e as InstallEvent); });
window.addEventListener('appinstalled', () => set(null));

const opened = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;

/** Phones only: how to put the site's icon on the home screen. Hidden when it was opened from that icon. */
export default function AddToPhone() {
  const [, refresh] = useState(0);
  useEffect(() => { const f = () => refresh((n) => n + 1); listeners.add(f); return () => { listeners.delete(f); }; }, []);
  const ua = navigator.userAgent, iphone = /iPhone|iPad/.test(ua), android = /Android/.test(ua);
  if (opened() || !(iphone || android)) return null;
  return (
    <details className="card gap"><summary>Siteyi telefonun ana ekranına ekle</summary>
      {offer ? <button className="primary" onClick={async () => { const e = offer; set(null); await e?.prompt(); }}>Ana ekrana ekle</button>
        : iphone ? <ol className="steps">
          <li>Siteyi Safari’de açın.</li><li>Paylaş düğmesine dokunun. Görünmüyorsa önce adres çubuğundaki üç noktaya dokunun.</li><li>“Ana Ekrana Ekle”yi, ardından “Ekle”yi seçin.</li></ol> : <ul className="stack">
          <li><b>Samsung İnternet:</b> sağ alttaki menüyü açın, sayfa ekleme seçeneğine dokunup “Ana ekran”ı seçin.</li>
          <li><b>Chrome:</b> sağ üstteki üç noktaya dokunup “Ana ekrana ekle”yi seçin.</li></ul>}
      <p className="muted">Ana ekrandan ilk açışta yeniden giriş yapmanız gerekebilir.</p></details>
  );
}
