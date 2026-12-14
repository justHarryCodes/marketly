-- People who signed up before confirmation existed had already opted in.
UPDATE "newsletter" SET "confirmed_at" = "created_at" WHERE "confirmed_at" IS NULL;
--> statement-breakpoint
INSERT INTO "lead_questions" ("prompt", "options", "sort_order") VALUES
  ('When are you planning to buy?', '["This week","This month","Just looking for now"]', 1),
  ('What matters most to you?', '["The lowest price","Fast delivery","Trusted brands","Easy returns"]', 2);
--> statement-breakpoint
CREATE TRIGGER affiliate_ledger_append_only BEFORE UPDATE OR DELETE ON "affiliate_ledger"
  FOR EACH ROW EXECUTE FUNCTION forbid_change();
--> statement-breakpoint
CREATE TRIGGER affiliate_ledger_no_truncate BEFORE TRUNCATE ON "affiliate_ledger"
  FOR EACH STATEMENT EXECUTE FUNCTION forbid_change();
