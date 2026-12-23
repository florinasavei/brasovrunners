# `infra/` — the club's Azure, as code

What runs on Azure is written here, in Bicep, Microsoft's own language for it (`DECISIONS.md` §NNN). One environment is one small file;
everything they share is in `environment.bicep` and the pieces it puts together.

| File | What it makes |
| --- | --- |
| `qa.bicepparam`, `production.bicepparam` | the two environments: only where they differ from the ordinary |
| `environment.bicep` | one whole environment: its resource group and all below |
| `server.bicep` | the small Linux server, about €12 a month |
| `site.bicep` | the site on it, and GitHub's way to send it a release: an identity with no password and one right |
| `database.bicep` | the PostgreSQL server, about €17 a month |
| `alerts.bicep` | the emails when the site or its database stops, fails or fills up; free |
| `visits.bicep` | the visit counter behind «SEO» → «Vizitatori»; free, and capped so |

## The commands

```text
yarn infra qa            what differs between these files and Azure; changes nothing, about half a minute
yarn infra qa --apply    makes Azure as written; production wants --yes too
```

They use the club's own Azure account (`docs/AZURE.md` § Access) and refuse any other. They need `az`, `gh` and, once, `az bicep install`.

**Change the file, not the portal.** What these files say and somebody changed by hand shows up in the next dry run, and the next `--apply`
puts it back as written. What they do not say (§ What is not here) is never shown and never touched. With nothing to change, `--apply` writes
nothing; with one thing, it writes to the whole environment, and Azure may start the site again: on `qa` first, never beside a release, and
never on the day something else about the site changes.

## A whole new copy of the site

1. Write its file, `infra/<name>.bicepparam`, the name of two to ten small letters:

   ```bicep
   using 'environment.bicep'

   param environment = '<name>'
   param databasePassword = readEnvironmentVariable('INFRA_DATABASE_PASSWORD', '')
   ```

2. `yarn infra <name>`, to read what it would make, then `yarn infra <name> --apply`. In about ten minutes it has its own server, an empty
   database with every table, its first settings and GitHub's leave to send it releases. Its passwords go to `.env.local`.
3. Send it the site, with the line the command prints: `gh workflow run azure-site.yml --ref qa -f copy=<name> -f now=true`.
   Some ten minutes later it answers at `https://app-<club>-<name>.azurewebsites.net`.

If Azure answers «RegionalAllocationFailed», it has no room for a database in Warsaw at that hour (seen twice on 2026-12-23): run it again
later, or say `param databaseLocation = 'northeurope'`, Dublin, which had room. What was made stays, and the next run goes on from it.

It costs about €29 a month, €0.04 an hour, from the hour it exists. **It is a copy that harms nobody**: it is marked as a test site, it sends
no email, it shares no data, no picture and no key with the others, and nobody can sign in to it. To fill it, `yarn db:seed` with its
`DATABASE_URL`; to make it a real one, the providers' keys and the club's address are the owner's to give, `SETUP.md` § 51, steps 3 and 7.

**To remove a copy**, all of it and for good:

```bash
az group delete -n rg-<club>-<name>
gh api -X DELETE "repos/{owner}/{repo}/environments/azure-<name>"
```

and its file here, and its lines (`AZURE_PG_<NAME>_…`, `DATABASE_URL_<NAME>`) from `.env.local`.

## If a site ever has to be made again

The same command makes `qa` or `production` from nothing, in another place of Azure's if theirs is the trouble (`param location`). The data
comes back from a backup (`docs/AZURE.md` Part 2) and the settings from the club's key vault.

## What is not here, and why

- **The site's settings.** They are the club's secrets, and a file that lists even one makes Azure delete all the others.
- **The site's own database and its role**: Azure cannot make one that sorts as PostgreSQL itself does, so the command does, by SQL.
- **The club's address and its certificate**: bound by hand, once (`SETUP.md` § 51, step 7), so that no `--apply` can take HTTPS off the site.
- **The key vault, the monthly budget, the members' sign-in**: one of each for the club, not one for each copy (`docs/AZURE.md`).
