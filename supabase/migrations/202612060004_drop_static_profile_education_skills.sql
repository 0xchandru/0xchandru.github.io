-- ============================================================================
-- Migration 0004 (2026-12-06): Drop Static About, Education & Skills Tables
-- ============================================================================
-- About/profile, education, skill_groups, and skills now live exclusively in
-- frontend code (apps/web/src/lib/public-data.ts) for fast static rendering.

DROP TABLE IF EXISTS public.skills CASCADE;
DROP TABLE IF EXISTS public.skill_groups CASCADE;
DROP TABLE IF EXISTS public.education CASCADE;
DROP TABLE IF EXISTS public.profile CASCADE;
