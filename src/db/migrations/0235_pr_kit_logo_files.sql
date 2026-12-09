-- «PR Kit»'s private logo (§1097): the club's new logo, kept in the database and never in the public repository or the
-- bucket, whose reads are public. Expand only: one new table, empty until an Administrator uploads the archive.
CREATE TABLE "pr_kit_logo_files" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"version" text NOT NULL,
	"shape" text NOT NULL,
	"ink" text NOT NULL,
	"ground" text NOT NULL,
	"format" text NOT NULL,
	"file_name" text NOT NULL,
	"size" integer NOT NULL,
	"bytes" "bytea" NOT NULL,
	"uploaded_by_staff_user_id" uuid,
	"uploaded_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pr_kit_logo_files_slot_unique" UNIQUE("version","shape","ink","ground","format"),
	CONSTRAINT "pr_kit_logo_files_file_name_unique" UNIQUE("file_name"),
	CONSTRAINT "pr_kit_logo_files_version" CHECK ("pr_kit_logo_files"."version" ~ '^v[0-9]{1,3}$'),
	CONSTRAINT "pr_kit_logo_files_shape" CHECK ("pr_kit_logo_files"."shape" IN ('lockup', 'emblem')),
	CONSTRAINT "pr_kit_logo_files_ink" CHECK ("pr_kit_logo_files"."ink" IN ('primary', 'white', 'black')),
	CONSTRAINT "pr_kit_logo_files_ground" CHECK ("pr_kit_logo_files"."ground" IN ('none', 'primary')),
	CONSTRAINT "pr_kit_logo_files_format" CHECK ("pr_kit_logo_files"."format" IN ('svg', 'png')),
	CONSTRAINT "pr_kit_logo_files_size" CHECK ("pr_kit_logo_files"."size" BETWEEN 1 AND 3145728 AND octet_length("pr_kit_logo_files"."bytes") = "pr_kit_logo_files"."size"),
	CONSTRAINT "pr_kit_logo_files_file_name_length" CHECK (char_length("pr_kit_logo_files"."file_name") BETWEEN 1 AND 200)
);
--> statement-breakpoint
ALTER TABLE "pr_kit_logo_files" ADD CONSTRAINT "pr_kit_logo_files_uploaded_by_staff_user_id_staff_users_id_fk" FOREIGN KEY ("uploaded_by_staff_user_id") REFERENCES "public"."staff_users"("id") ON DELETE set null ON UPDATE no action;