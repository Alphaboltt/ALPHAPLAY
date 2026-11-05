CREATE TYPE "MoviePublicationStatus" AS ENUM (
    'DRAFT',
    'PUBLISHED',
    'HIDDEN',
    'ARCHIVED'
);

CREATE TYPE "AdminAuditAction" AS ENUM (
    'MOVIE_IMPORTED',
    'SETTINGS_UPDATED',
    'MOVIE_PUBLISHED',
    'MOVIE_HIDDEN',
    'MOVIE_FEATURED',
    'MOVIE_UNFEATURED',
    'MOVIE_ARCHIVED'
);

CREATE TABLE "MovieCatalogEntry" (
    "id" TEXT NOT NULL,
    "tmdbId" INTEGER NOT NULL,
    "status" "MoviePublicationStatus" NOT NULL DEFAULT 'DRAFT',
    "isFeatured" BOOLEAN NOT NULL DEFAULT false,
    "displayOrder" INTEGER,
    "title" TEXT NOT NULL,
    "overview" TEXT,
    "posterPath" TEXT,
    "backdropPath" TEXT,
    "releaseDate" DATE,
    "genreIds" INTEGER[] NOT NULL DEFAULT ARRAY[]::INTEGER[],
    "metadataLastSyncedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdById" TEXT,
    "updatedById" TEXT,

    CONSTRAINT "MovieCatalogEntry_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "MovieCatalogEntry_tmdbId_check" CHECK ("tmdbId" > 0),
    CONSTRAINT "MovieCatalogEntry_displayOrder_check"
        CHECK ("displayOrder" IS NULL OR "displayOrder" >= 0),
    CONSTRAINT "MovieCatalogEntry_featured_published_check"
        CHECK (NOT "isFeatured" OR "status" = 'PUBLISHED')
);

CREATE TABLE "AdminAuditLog" (
    "id" TEXT NOT NULL,
    "administratorId" TEXT,
    "administratorIdSnapshot" TEXT NOT NULL,
    "administratorEmailSnapshot" TEXT NOT NULL,
    "entryId" TEXT NOT NULL,
    "action" "AdminAuditAction" NOT NULL,
    "beforeSettings" JSONB,
    "afterSettings" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdminAuditLog_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "MovieCatalogEntry_tmdbId_key"
    ON "MovieCatalogEntry"("tmdbId");

CREATE INDEX "MovieCatalogEntry_status_isFeatured_displayOrder_idx"
    ON "MovieCatalogEntry"("status", "isFeatured", "displayOrder");

CREATE INDEX "MovieCatalogEntry_status_updatedAt_idx"
    ON "MovieCatalogEntry"("status", "updatedAt");

CREATE INDEX "MovieCatalogEntry_genreIds_idx"
    ON "MovieCatalogEntry" USING GIN ("genreIds");

CREATE INDEX "AdminAuditLog_entryId_createdAt_idx"
    ON "AdminAuditLog"("entryId", "createdAt");

CREATE INDEX "AdminAuditLog_administratorId_createdAt_idx"
    ON "AdminAuditLog"("administratorId", "createdAt");

CREATE INDEX "AdminAuditLog_action_createdAt_idx"
    ON "AdminAuditLog"("action", "createdAt");

ALTER TABLE "MovieCatalogEntry"
    ADD CONSTRAINT "MovieCatalogEntry_createdById_fkey"
    FOREIGN KEY ("createdById") REFERENCES "User"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "MovieCatalogEntry"
    ADD CONSTRAINT "MovieCatalogEntry_updatedById_fkey"
    FOREIGN KEY ("updatedById") REFERENCES "User"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "AdminAuditLog"
    ADD CONSTRAINT "AdminAuditLog_administratorId_fkey"
    FOREIGN KEY ("administratorId") REFERENCES "User"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "AdminAuditLog"
    ADD CONSTRAINT "AdminAuditLog_entryId_fkey"
    FOREIGN KEY ("entryId") REFERENCES "MovieCatalogEntry"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
