-- «Cronologie» follows the club's file (§1102; the owner, 2026-12-10, of the tick «Ia textul din fișierul clubului la salvare» on
-- «Cronologie»: «fa tu asta pt mine… tine minte!»). Expand only, data alone: no table, no column. In «Despre noi»'s one
-- `platform_settings` row, `aboutPage` (`src/modules/content/about/page-settings.ts`), the text section whose id is `origins` —
-- «Cronologie», whose text the club's file writes (`aboutFileText`) — is marked `followsFile`, as its tick, which stays since
-- this release, now marks it: from the next read on the page shows the file's text as this release carries it, and every later
-- release's, until an editor unticks it. In this migration's one transaction:
--   1. the section marked, its stored text left as it is (the code reads the file's in its place), and the page's version moved
--      by one, so a form loaded before this release saves into a CONFLICT rather than over the change;
--   2. one audit row, `about_page.follows_file`, with no actor: the release did it; it names the section by id, never words.
-- Nothing happens where the page has no saved sections (it reads the file's text already), no such section, or one that follows.
INSERT INTO "audit_logs" ("action", "entity_type", "entity_id", "metadata_json")
SELECT
	'about_page.follows_file',
	'platform_setting',
	'00000000-0000-4000-8000-00000000e0fc'::uuid,
	jsonb_build_object('sections', jsonb_build_array('origins'), 'version', CASE WHEN jsonb_typeof("value" -> 'version') = 'number' AND ("value" ->> 'version') ~ '^[0-9]+$' THEN ("value" ->> 'version')::integer + 1 ELSE 2 END)
FROM "platform_settings"
WHERE "key" = 'aboutPage'
	AND jsonb_typeof("value" -> 'sections') = 'array'
	AND EXISTS (
		SELECT 1 FROM jsonb_array_elements("value" -> 'sections') AS "one"("section")
		WHERE "one"."section" ->> 'kind' = 'text' AND "one"."section" ->> 'id' = 'origins' AND ("one"."section" -> 'followsFile') IS DISTINCT FROM 'true'::jsonb
	);--> statement-breakpoint
UPDATE "platform_settings"
SET
	"value" = jsonb_set(
		jsonb_set(
			"value",
			'{sections}',
			(
				SELECT jsonb_agg(
					CASE WHEN "list"."section" ->> 'kind' = 'text' AND "list"."section" ->> 'id' = 'origins'
						THEN "list"."section" || '{"followsFile": true}'::jsonb
						ELSE "list"."section"
					END
					ORDER BY "list"."position"
				)
				FROM jsonb_array_elements("value" -> 'sections') WITH ORDINALITY AS "list"("section", "position")
			)
		),
		'{version}',
		to_jsonb(CASE WHEN jsonb_typeof("value" -> 'version') = 'number' AND ("value" ->> 'version') ~ '^[0-9]+$' THEN ("value" ->> 'version')::integer + 1 ELSE 2 END)
	),
	"updated_at" = now()
WHERE "key" = 'aboutPage'
	AND jsonb_typeof("value" -> 'sections') = 'array'
	AND EXISTS (
		SELECT 1 FROM jsonb_array_elements("value" -> 'sections') AS "one"("section")
		WHERE "one"."section" ->> 'kind' = 'text' AND "one"."section" ->> 'id' = 'origins' AND ("one"."section" -> 'followsFile') IS DISTINCT FROM 'true'::jsonb
	);
