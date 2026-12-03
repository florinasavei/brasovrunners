-- «Despre noi» becomes a standard page (§1063; the owner, 2026-12-03: «pagina "despre noi" trebuie să fie o pagină standard … și
-- să putem avea o secțiune "rădăcini"»; asked what of the club's own page: «Mut textul și redirecționez»). Expand only, data
-- alone: no table, no column. The club's custom page whose Romanian address is `despre-noi` moves into the standard page's one
-- `platform_settings` row, `aboutPage` (`src/modules/content/about/page-settings.ts`), in this migration's one transaction:
--   1. the row: the page's text in both languages as it is stored (the code reads the custom pages' older shape of sections
--      too), its state — published stays published, anything else is a draft —, version 1, «Rădăcini» empty, and the page's
--      addresses, which the custom pages' route answers with a permanent redirect to the new page, and its id;
--   2. the custom page archived: off the site, out of the menu and the sitemap, its text kept until the club deletes it;
--   3. its place in «Ordinea meniului» given to the standard page's key, `about`, so the menu keeps its order;
--   4. one audit row, `about_page.moved`, with no actor: the release did it.
-- Nothing happens where no such page exists, where it is archived already, or where the row is already written.
INSERT INTO "platform_settings" ("key", "value", "updated_at")
SELECT
	'aboutPage',
	jsonb_build_object(
		'status', CASE WHEN "p"."editorial_status" = 'PUBLISHED' THEN 'PUBLISHED' ELSE 'DRAFT' END,
		'version', 1,
		'body', jsonb_build_object(
			'ro', COALESCE("ro"."body_json", '{"type":"doc","content":[]}'::jsonb),
			'en', COALESCE("en"."body_json", '{"type":"doc","content":[]}'::jsonb)
		),
		'roots', jsonb_build_object('ro', '{"type":"doc","content":[]}'::jsonb, 'en', '{"type":"doc","content":[]}'::jsonb),
		'movedFrom', jsonb_build_object('ro', "ro"."slug", 'en', "en"."slug", 'pageId', "p"."id"::text)
	),
	now()
FROM "pages" AS "p"
JOIN "page_translations" AS "ro" ON "ro"."page_id" = "p"."id" AND "ro"."locale" = 'ro'
LEFT JOIN "page_translations" AS "en" ON "en"."page_id" = "p"."id" AND "en"."locale" = 'en'
WHERE "ro"."slug" = 'despre-noi' AND "p"."editorial_status" <> 'ARCHIVED'
ON CONFLICT ("key") DO NOTHING;--> statement-breakpoint
UPDATE "pages"
SET "editorial_status" = 'ARCHIVED', "version" = "version" + 1, "updated_at" = now()
WHERE "editorial_status" <> 'ARCHIVED'
	AND "id"::text = (SELECT "value" -> 'movedFrom' ->> 'pageId' FROM "platform_settings" WHERE "key" = 'aboutPage');--> statement-breakpoint
UPDATE "platform_settings" AS "menu"
SET "value" = (
	SELECT jsonb_agg(CASE WHEN "list"."entry" = to_jsonb('page:' || "moved"."page_id") THEN to_jsonb('about'::text) ELSE "list"."entry" END ORDER BY "list"."position")
	FROM jsonb_array_elements("menu"."value") WITH ORDINALITY AS "list"("entry", "position")
)
FROM (SELECT "value" -> 'movedFrom' ->> 'pageId' AS "page_id" FROM "platform_settings" WHERE "key" = 'aboutPage') AS "moved"
WHERE "menu"."key" = 'menuOrder'
	AND "moved"."page_id" IS NOT NULL
	AND jsonb_typeof("menu"."value") = 'array'
	AND "menu"."value" @> jsonb_build_array('page:' || "moved"."page_id");--> statement-breakpoint
INSERT INTO "audit_logs" ("action", "entity_type", "entity_id", "metadata_json")
SELECT
	'about_page.moved',
	'platform_setting',
	'00000000-0000-4000-8000-00000000e0fc'::uuid,
	jsonb_build_object(
		'pageId', "value" -> 'movedFrom' ->> 'pageId',
		'from', jsonb_build_object('ro', "value" -> 'movedFrom' -> 'ro', 'en', "value" -> 'movedFrom' -> 'en'),
		'status', "value" ->> 'status'
	)
FROM "platform_settings"
WHERE "key" = 'aboutPage' AND "value" -> 'movedFrom' ->> 'pageId' IS NOT NULL
	AND NOT EXISTS (SELECT 1 FROM "audit_logs" WHERE "action" = 'about_page.moved');
