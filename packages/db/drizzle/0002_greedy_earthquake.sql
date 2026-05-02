CREATE TABLE "mission_github_links" (
	"org_id" text NOT NULL,
	"mission_id" text NOT NULL,
	"owner" text NOT NULL,
	"repo" text NOT NULL,
	"issue_number" integer NOT NULL,
	"pr_number" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mission_github_links_mission_id_pk" PRIMARY KEY("mission_id"),
	CONSTRAINT "mission_github_links_org_repo_issue_unique" UNIQUE("org_id","owner","repo","issue_number")
);
--> statement-breakpoint
ALTER TABLE "mission_github_links" ADD CONSTRAINT "mission_github_links_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mission_github_links" ADD CONSTRAINT "mission_github_links_mission_id_missions_id_fk" FOREIGN KEY ("mission_id") REFERENCES "public"."missions"("id") ON DELETE cascade ON UPDATE no action;