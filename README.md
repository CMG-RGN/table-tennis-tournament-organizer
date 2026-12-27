# Table Tennis Tournament Organizer

A tournament planner for table tennis clubs. The website itself is in Turkish; everything else in this repository is in English.

Site: https://cmg-rgn.github.io/table-tennis-tournament-organizer/

Built with React, TypeScript and Vite. Supabase provides the database, login and live updates. GitHub Pages hosts it.

## Commands
| Command | What it does |
|---|---|
| `npm install` | Installs dependencies |
| `npm run dev` | Runs the site locally |
| `npm test` | Tests the tournament rules |
| `npm run build` | Type-checks and builds for production |

Every push to `main` is tested and deployed by GitHub Actions.

## Where things are
| Path | Contents |
|---|---|
| `src/config.ts` | Supabase URL and publishable key. If empty, the site runs in demo mode. |
| `supabase/setup.sql` | Database for a new Supabase project. Run once in the SQL Editor. |
| `supabase/update.sql` | Upgrades an existing database and keeps its data. |
| `src/lib/rating.ts` | USATT exchange chart (the database applies it in `rating_points`) |
| `src/lib/groups.ts` | Snake seeding into groups |
| `src/lib/standings.ts` | Rankings and tie-breaks |
| `src/lib/tables.ts` | Gives matches to tables as they become free |
| `src/lib/bracket.ts` | Knockout seeding |
| `src/lib/model.ts` | Builds the whole tournament from entries and scores |

Standings, brackets and tables are never stored; they are computed from entries and scores.

Ratings change after every match. The database does this itself in the same transaction as the score, and keeps every change in `rating_history`. A player's rating is always the sum of those rows, so editing or deleting a score takes back exactly what it gave.

## People who may change data
| Role | Rights |
|---|---|
| `admin` | Everything |
| `scorekeeper` | Everything except changing ratings by hand and deleting history; new players start at 1200 |

To add someone:
1. Supabase > Authentication > Users > Add user, with auto-confirm on.
2. In the SQL Editor (lowercase address): `insert into public.editors (email, role) values ('person@example.com', 'scorekeeper');`
