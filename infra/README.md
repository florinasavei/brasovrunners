# `infra/` — the club's Azure, as code

What runs on Azure is written here, in Bicep, Microsoft's own language for it (`DECISIONS.md` §1130). One environment is one small file;
everything they share is in `environment.bicep` and the pieces it puts together.

| File | What it makes |
| --- | --- |
| `qa.bicepparam`, `production.bicepparam` | the two environments: only where they differ from the ordinary |
| `environment.bicep` | one whole environment: its resource group and all below |
| `server.bicep` | the small Linux server, about €12 a month |
| `site.bicep` | the site on it, the live one's console kept for a day, and GitHub's way to send it a release: an identity with no password and one right |
| `database.bicep` | the PostgreSQL server, about €17 a month |
| `alerts.bicep` | the emails when the site or its database stops, fails or fills up; free |
| `visits.bicep` | the visit counter behind «SEO» → «Vizitatori»; free, and capped so |
| `pictures.bicep` | a place for pictures beside Cloudflare's, about 2 cents a gigabyte a month; made only where the environment says `param pictures = true` (`SETUP.md` § 53); with `param privatePhotos = true`, the club's private photographs too, in an account of their own that is open to nobody (§ 54) |
| `overview.bicep`, `overview.workbook.json` | one page in the portal, «The site at a glance»: visits, speed, errors, memory and the database; free |

## The commands

```text
yarn infra qa            what would change; changes nothing, about half a minute
yarn infra qa --apply    makes it so; production wants --yes too
```

They use the club's own Azure account (`docs/AZURE.md` § Access) and refuse any other. They need `az`, `gh` and, once, `az bicep install`; the
passwords and the club's facts (`CLUB_…`) they use are in `.env.local`.

**Change the file, not the portal, and commit it.** A value written here and changed by hand shows up in the next dry run, and the next
`--apply` puts it back. A label or a setting somebody added by hand to a thing these files make shows as «remove», and `--apply` stops there:
write it in the file, or take it off by hand. With nothing to change, nothing is written; with one thing, `--apply` writes to the whole environment,
and Azure may start the site again: on `qa` first, never beside a release, and never on the day something else about the site changes.

**What it never does to `qa` or `production`**: touch their tables, which come with their data or by the gated workflow; change a password that
is in use; write GitHub's address and key for them over the ones it has.

## A whole new copy of the site

1. **Its file**, `infra/<name>.bicepparam`, the name of two to ten small letters:

   ```bicep
   using 'environment.bicep'

   param environment = '<name>'
   param databasePassword = readEnvironmentVariable('INFRA_DATABASE_PASSWORD', '')
   ```

2. **All that it stands on.** On the branch `qa`, just pulled, because the tables come from the branch you stand on: `yarn infra <name>`, to read what it
   would make and what it costs, then `yarn infra <name> --apply`. In eight or nine minutes it has its own server, a database with every table, its
   first settings and GitHub's leave to send it releases. Its passwords go to `.env.local`.
3. **The sample events**, if you want some: once, before the site is sent, in PowerShell:

   ```powershell
   $line = Select-String '^DATABASE_URL_<NAME>=(.+)' .env.local; if ($line) { $env:DATABASE_URL = $line.Matches.Groups[1].Value; yarn db:seed; Remove-Item Env:DATABASE_URL }
   ```

4. **The site**, with the line the command prints: `gh workflow run azure-site.yml --ref qa -f copy=<name> -f now=true`. Some seven minutes later it
   answers at `https://app-<club>-<name>.azurewebsites.net`; `<club>` is `slug` in `club/club.json`.
5. **The same day**, commit its file and give its group a row in `docs/AZURE.md` Part 6: it is a bill, and somebody has to know of it.

**A later release**: pull `qa`, `yarn db:migrate:env <name>`, then the line of step 4 without `-f now=true`. Nothing else brings a copy its new tables.

If Azure answers «RegionalAllocationFailed» or «CapacityNotAvailable», it has no room for a database in Warsaw at that hour (seen twice on
2026-12-23): run it again later, or say `param databaseLocation = 'northeurope'`, Dublin, which had room. What was made stays, and the next
run goes on from it.

It costs about €29 a month, €0.04 an hour, from the hour it exists. **It is a copy that harms nobody**: it is marked as a test site, it sends no
email, it shares no data, no picture and no key with the others, and nobody can sign in to it. **And it cannot become the club's real site**: only
`production` is built as one, and any other keeps the search engines out.

**To remove a copy**, all of it and for good. Never `shared`, every environment's own group, with the keys' vault in it; nor `qa` or `production`. In Git Bash:

```bash
export AZURE_CONFIG_DIR="$HOME/.azure-brasovrunners"   # the club's account, never the computer's own
az group delete -n rg-<club>-<name>
gh api -X DELETE "repos/{owner}/{repo}/environments/azure-<name>"
```

`az` asks once and does not say which group: read the name again before you answer. Everything in it goes, and GitHub's right to it. Then its file here,
its row in `docs/AZURE.md`, and its lines (`AZURE_PG_<NAME>_…`, `DATABASE_URL_<NAME>`) in `.env.local`.

## If something ever has to be made again

- **The site**, deleted or past repair (then delete it first: in the club's account, as above, `az webapp delete -g rg-<club>-<name>
  -n app-<club>-<name> --keep-empty-plan`): `yarn infra <name> --apply` makes it again beside its database, and prints the line that sends it the
  release. Rehearsed on 2026-12-23: three minutes for the command, six for the release, and the database kept what it held. It comes back with a
  new copy's settings: for `qa` and `production` the owner puts all of theirs back by hand, from the club's key vault, and the club's address and
  its certificate are bound again (`SETUP.md` § 51, step 7).
- **The database's server**: the same command makes an empty one, in another place if `param databaseLocation` says so. A server deleted by mistake:
  first ask Azure for its backup, within five days. Otherwise the data comes back only from a dump of our own, and no job makes one yet
  (`docs/AZURE.md` Part 2 § Moving the data, 7). Then, by hand, two addresses are turned to it: the site's own `DATABASE_URL`, and the one the
  migrations use (`gh secret set DATABASE_URL --env <name>`).
- **GitHub's identity**, deleted by itself, leaves its right behind, and Azure refuses the new one («RoleAssignmentUpdateNotPermitted»): in the
  portal, on the site → «Access control (IAM)» → «Role assignments», remove the one of «Identity not found», and run it again.
- **All of a region** is not covered here. While the database answers, the spare on Vercel can stand in for the site alone, once Vercel has
  switched it on again and production's project there has the new database's address (`docs/AZURE.md` Part 3 § The seat).

`qa` also needs the group `rg-<club>-shared`, where its server stands.

## What is not here, and why

- **The site's settings.** They are the club's secrets, and a file that lists even one makes Azure delete all the others.
- **The site's own database and its role**: Azure cannot make one that sorts as PostgreSQL itself does, so the command does, by SQL.
- **The club's address and its certificate**: bound by hand, once (`SETUP.md` § 51, step 7), so that no `--apply` can take HTTPS off the site.
- **Vercel's trust in the visits' identity, and the counter's second cap**: by hand (`SETUP.md` § 50, step 4; `docs/AZURE.md` Part 7).
- **The right to read what is left of the club's Azure credit**, and the setting that says which credit: given once, by hand, by an owner of the billing
  profile, for the live site alone (`SETUP.md` § 52).
- **The key vault, the monthly budget, the members' sign-in**: one of each for the club, not one for each copy (`docs/AZURE.md`).
