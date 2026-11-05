# AFLIX — PHASE 4, STEP 4: PRE-MIGRATION SAFETY CHECK

We are preparing to apply the new movie catalogue foundation migration to Supabase.

Migration:
`20261103235300_add_movie_catalogue_foundation`

This is a READ-ONLY verification task.

## Verify

1. Inspect the complete new migration SQL.
2. Confirm it creates only:
   - MoviePublicationStatus
   - AdminAuditAction
   - MovieCatalogEntry
   - AdminAuditLog
   - Approved indexes, constraints and foreign keys.
3. Confirm it does not drop, truncate, reset, or modify existing user-related tables.
4. Run `npx prisma migrate status` to inspect the live migration status.
5. Confirm the previous migrations are applied and the movie catalogue migration is pending.
6. Check whether the migration history indicates any drift or unexpected pending migrations.

## Important

Do not run:
- `prisma migrate deploy`
- `prisma migrate dev`
- `prisma db push`
- `prisma migrate reset`

Do not modify any files or database records.

Do not print database URLs, passwords, tokens, or environment secrets.

## Report

Return:
- Migration SQL safety review.
- Live migration status.
- Whether the new migration is pending.
- Any unexpected database state or drift.
- A clear recommendation on whether it is safe to apply.

STOP. Do not apply the migration. Wait for approval.CREATE TYPE "UserRole" AS ENUM ('USER', 'ADMIN');

ALTER TABLE "User"
ADD COLUMN "role" "UserRole" NOT NULL DEFAULT 'USER';
