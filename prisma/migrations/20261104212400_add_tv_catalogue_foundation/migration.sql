CREATE TYPE "TVPublicationStatus" AS ENUM (
    'DRAFT',
    'PUBLISHED',
    'HIDDEN',
    'ARCHIVED'
);

CREATE TYPE "TVAdminAuditAction" AS ENUM (
    'TV_SERIES_IMPORTED',
    'TV_SETTINGS_UPDATED',
    'TV_SERIES_PUBLISHED',
    'TV_SERIES_HIDDEN',
    'TV_SERIES_FEATURED',
    'TV_SERIES_UNFEATURED',
    'TV_SERIES_ARCHIVED'
);

CREATE TABLE "TVCatalogEntry" (
    "id" TEXT NOT NULL,
    "tmdbId" INTEGER NOT NULL,
    "status" "TVPublicationStatus" NOT NULL DEFAULT 'DRAFT',
    "isFeatured" BOOLEAN NOT NULL DEFAULT false,
    "displayOrder" INTEGER,
    "name" TEXT NOT NULL,
    "overview" TEXT,
    "posterPath" TEXT,
    "backdropPath" TEXT,
    "firstAirDate" DATE,
    "genreIds" INTEGER[] NOT NULL DEFAULT ARRAY[]::INTEGER[],
    "metadataLastSyncedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdById" TEXT,
    "updatedById" TEXT,

    CONSTRAINT "TVCatalogEntry_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "TVCatalogEntry_tmdbId_check" CHECK ("tmdbId" > 0),
    CONSTRAINT "TVCatalogEntry_displayOrder_check"
        CHECK ("displayOrder" IS NULL OR "displayOrder" >= 0),
    CONSTRAINT "TVCatalogEntry_featured_published_check"
        CHECK (NOT "isFeatured" OR "status" = 'PUBLISHED')
);

CREATE TABLE "TVAdminAuditLog" (
    "id" TEXT NOT NULL,
    "administratorId" TEXT,
    "administratorIdSnapshot" TEXT NOT NULL,
    "administratorEmailSnapshot" TEXT NOT NULL,
    "entryId" TEXT NOT NULL,
    "action" "TVAdminAuditAction" NOT NULL,
    "beforeSettings" JSONB,
    "afterSettings" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TVAdminAuditLog_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "TVCatalogEntry_tmdbId_key"
    ON "TVCatalogEntry"("tmdbId");

CREATE INDEX "TVCatalogEntry_status_isFeatured_displayOrder_idx"
    ON "TVCatalogEntry"("status", "isFeatured", "displayOrder");

CREATE INDEX "TVCatalogEntry_status_updatedAt_idx"
    ON "TVCatalogEntry"("status", "updatedAt");

CREATE INDEX "TVCatalogEntry_genreIds_idx"
    ON "TVCatalogEntry" USING GIN ("genreIds");

CREATE INDEX "TVAdminAuditLog_entryId_createdAt_idx"
    ON "TVAdminAuditLog"("entryId", "createdAt");

CREATE INDEX "TVAdminAuditLog_administratorId_createdAt_idx"
    ON "TVAdminAuditLog"("administratorId", "createdAt");

CREATE INDEX "TVAdminAuditLog_action_createdAt_idx"
    ON "TVAdminAuditLog"("action", "createdAt");

ALTER TABLE "TVCatalogEntry"
    ADD CONSTRAINT "TVCatalogEntry_createdById_fkey"
    FOREIGN KEY ("createdById") REFERENCES "User"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "TVCatalogEntry"
    ADD CONSTRAINT "TVCatalogEntry_updatedById_fkey"
    FOREIGN KEY ("updatedById") REFERENCES "User"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "TVAdminAuditLog"
    ADD CONSTRAINT "TVAdminAuditLog_administratorId_fkey"
    FOREIGN KEY ("administratorId") REFERENCES "User"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "TVAdminAuditLog"
    ADD CONSTRAINT "TVAdminAuditLog_entryId_fkey"
    FOREIGN KEY ("entryId") REFERENCES "TVCatalogEntry"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
