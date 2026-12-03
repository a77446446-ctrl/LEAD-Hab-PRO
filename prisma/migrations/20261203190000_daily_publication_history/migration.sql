CREATE TABLE "DailyPublicationHistory" (
    "day" DATE PRIMARY KEY,
    "count" INTEGER NOT NULL
);

CREATE FUNCTION record_deleted_publications() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO "DailyPublicationHistory" ("day", "count")
    SELECT ("createdAt" + INTERVAL '3 hours')::date, COUNT(*)::int
    FROM removed_publications
    WHERE "duplicateOfId" IS NULL AND status <> 'SPAM' AND "moderationReason" IS NULL
    GROUP BY 1
    ORDER BY 1
    ON CONFLICT ("day") DO UPDATE
    SET "count" = "DailyPublicationHistory"."count" + EXCLUDED."count";
    RETURN NULL;
END;
$$;

CREATE TRIGGER record_deleted_publications
AFTER DELETE ON "Lead"
REFERENCING OLD TABLE AS removed_publications
FOR EACH STATEMENT EXECUTE FUNCTION record_deleted_publications();
