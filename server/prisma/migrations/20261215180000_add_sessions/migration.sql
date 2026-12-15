CREATE TABLE "sessions" (
  "token_hash" VARCHAR(64) NOT NULL PRIMARY KEY,
  "user_id" UUID NOT NULL,
  "expires_at" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "sessions_user_id_idx" ON "sessions"("user_id");
CREATE INDEX "sessions_expires_at_idx" ON "sessions"("expires_at");
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
