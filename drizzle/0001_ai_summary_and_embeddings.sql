CREATE EXTENSION IF NOT EXISTS vector;--> statement-breakpoint
CREATE TABLE "ticket_ai" (
	"ticket_id" integer PRIMARY KEY NOT NULL,
	"summary" text,
	"summary_model" varchar(80),
	"summarized_at" timestamp with time zone,
	"embedding" vector(1536),
	"embedding_model" varchar(80),
	"embedded_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "ticket_ai" ADD CONSTRAINT "ticket_ai_ticket_id_tickets_id_fk" FOREIGN KEY ("ticket_id") REFERENCES "public"."tickets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ticket_ai_embedding_idx" ON "ticket_ai" USING hnsw ("embedding" vector_cosine_ops);