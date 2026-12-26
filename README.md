# Masa Tenisi Turnuva Planlayıcı

Site: https://cmg-rgn.github.io/table-tennis-tournament-organizer/

React + TypeScript + Vite, Supabase (veritabanı, giriş, canlı güncelleme), GitHub Pages.

| Komut | Ne yapar |
|---|---|
| `npm install` | Bağımlılıkları kurar |
| `npm run dev` | Siteyi bilgisayarda açar |
| `npm test` | Turnuva kurallarını test eder |
| `npm run build` | Yayın sürümünü üretir |

- `src/config.ts`: Supabase adresi ve publishable key. Boşsa site deneme modunda açılır.
- `supabase/kurulum.sql`: veritabanı. SQL Editor'da bir kez çalıştırılır.
- `supabase/guncelleme-2.sql`: eski kurulumu bu sürüme taşır. Bir kez çalıştırılır, veriler korunur.
- `src/lib/`: kurallar. `rating.ts` USATT puanı, `standings.ts` eşitlik bozma, `groups.ts` S düzeni, `schedule.ts` tur sırası ve masalar, `bracket.ts` eleme yerleşimi, `model.ts` hepsini birleştirir.

Veritabanında yalnızca katılımcılar ve girilen skorlar durur. Sıralama, eleme tabloları ve masa programı her seferinde bunlardan hesaplanır.

## Yeni skor görevlisi eklemek
1. Supabase > Authentication > Users > Add user (Auto Confirm açık).
2. SQL Editor: `insert into public.yetkililer (email) values ('kisi@example.com');` (küçük harfle)
