# Status — PR #884, identitatea asociației, copyright și SEO

Scris 2026-12-01, pentru sesiunea locală. Fișier de predare, comis în PR; se șterge după ce PR-ul ajunge în producție.

## Unde e

- **PR:** #884, `ccr-ad8d04f6-iz86dv` → `qa` — https://github.com/florinasavei/brasovrunners/pull/884
- **Stare:** deschis, fără conflicte, fără eticheta `ship`. Nu e în QA și nici în producție.
- **CI pe `55376dd`:** `tested-tree` și Vercel verzi; `unit` 1–4, `e2e` 1–12 și `checks` încă rulau la scriere.
- **Migrație:** niciuna.

## Commit-urile, în ordine

| Commit | Ce face |
| --- | --- |
| `7a4105a` | președinta în `club/legal.json`, Termeni §1 și §7, rândul de identitate, © în subsol, LICENSE și README (crawlerele AI blocate la început) |
| `3e94928` | „Asociația Sportivă Alergători cu Jumătate de Normă (Brașov Runners) · CIF 52207751” în LICENSE și README |
| `7fdec81` | statusul în `docs/QUEUE.md` § «Where things stand» |
| `55376dd` | crawlerele AI **permise**, inclusiv pentru antrenare (decizia ta: «why not?») |

## Ce conține

1. **`club/legal.json`** — câmpuri noi: `president` (Enescu Ardeleanu Amalia Florentina) și `identity` (numele clubului, «BVR» și semnele lui sunt ale asociației).
2. **Termeni** (`src/modules/legal-documents/templates/terms.ts`):
   - §1: clubul e „reprezentat de președintele ei, Enescu Ardeleanu Amalia Florentina”.
   - §7: sigla și numele scoase din fraza cu dreptul de autor (sigla e disputată), plus clauza de identitate: nimeni nu vorbește, nu organizează, nu strânge înscrieri sau bani și nu deschide conturi sau pagini în numele clubului fără acord scris.
3. **Site:** „Președinte asociație: …” ia numele din fișier când caseta din «Pagini» → «Contact» e goală (`src/shared/ui/ClubIdentity.tsx`), deci apare peste tot unde e bifat.
4. **Subsol:** „© {an} Brașov Runners. Toate drepturile rezervate.” (`SiteFooter.tsx`, cheia `Footer.copyright` în ro și en).
5. **`robots.txt` pe producție:** nu numește niciun crawler AI; antrenarea, căutarea asistenților și motoarele de căutare au aceeași regulă.
6. **`LICENSE`, `README.md` § Ownership:** denumirea, CIF-ul, președinta și faptul că nimeni nu se poate prezenta drept club.
7. **`BUSINESS.md` §9:** întrebarea despre crawlerele AI e marcată ca decisă (permise).
8. **Release:** `.release/ccr-ad8d04f6-iz86dv.json` (decizia, linia de CHANGELOG, criteriul BR-REQ-070-03). `§NNN` îl numerotează landing-ul.

## Teste

- Trec: `yarn check:static`, `yarn test:fork`, cele 48 de fișiere rulate de pre-commit, `tests/unit/seo` (88).
- `yarn test:fast` complet n-a terminat în 10 minute în container: fără rezultat; suita întreagă e în CI.
- Schimbate intenționat: hash-ul Termenilor (`filled-hash-parity.test.ts`), limita Termenilor 12000 → 12600, lista câmpurilor din `legal.json`, lista textelor cu `{club}`; în testele de identitate și subsol numele din fișier e pus pe null, cu un test separat pentru varianta cu numele din fișier.

## Următorii pași

1. Aștepți CI verde pe #884, apoi eticheta `ship` (sau `yarn ship`).
2. După producție: aprobi noua versiune a Termenilor în `/admin/legal` (cea aprobată nu se schimbă singură).
3. Verifici pe Vercel, proiectul de producție, `CLUB_LEGAL_NAME` și `CLUB_REGISTRATION_NUMBER`; fără ele nu apare rândul cu denumirea și CIF-ul. Neverificat de mine.
4. Ale clubului, nu ale codului: marca la OSIM sau EUIPO, un avocat pentru clauza din §7, logo-ul nou.

## De știut

- Branch-ul are numele generat de sesiunea din cloud, nu unul după conținut (regula §988); poate fi redenumit la landing.
- `.githooks/pre-push` nu e executabil în clone-ul din cloud; local rulează `yarn setup` dacă apare la fel.
- Local: `git fetch origin ccr-ad8d04f6-iz86dv`, apoi `yarn handoff` și `docs/QUEUE.md` § «Where things stand».
