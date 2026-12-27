import type { Tournament } from '../lib/types';
import TournamentDate from './TournamentDate';

/** Facts about a tournament, one per line. */
export default function Details({ t, groups, players, editor, onSaved, name = false }: { t: Tournament; groups: number; players: number; editor: boolean; onSaved: () => Promise<void>; name?: boolean }) {
  return (
    <dl className="details">
      {name && <div><dt>Turnuva</dt><dd>{t.name}</dd></div>}
      <div><dt>Tarih</dt><dd><TournamentDate t={t} editor={editor} onSaved={onSaved} /></dd></div>
      <div><dt>Tür</dt><dd>{t.type === 'groups' ? 'Gruplu' : 'Herkes herkesle'}</dd></div>
      {t.type === 'groups' && <div><dt>Grup</dt><dd>{groups}</dd></div>}
      <div><dt>Oyuncu</dt><dd>{players}</dd></div>
      <div><dt>Masa</dt><dd>{t.tables}</dd></div>
    </dl>
  );
}
