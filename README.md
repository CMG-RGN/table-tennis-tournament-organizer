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
| `src/lib/rating.ts` | USATT ratings |
| `src/lib/groups.ts` | Snake seeding into groups |
| `src/lib/standings.ts` | Rankings and tie-breaks |
| `src/lib/schedule.ts` | Round order and tables for round robins |
| `src/lib/bracket.ts` | Knockout seeding |
| `src/lib/model.ts` | Builds the whole tournament from entries and scores |

Only players, entries and scores are stored. Standings, brackets and the table plan are always computed from them.

## Adding a scorekeeper
1. Supabase > Authentication > Users > Add user, with auto-confirm on.
2. In the SQL Editor: `insert into public.editors (email) values ('person@example.com');` (lowercase)
