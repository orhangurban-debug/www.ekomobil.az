-- EkoMobil — canlı DB-dən seed test datasının təmizlənməsi
--
-- Hədəf: scripts/seed-test-data.mjs ilə yaradılmış hər şey (@ekomobil.test hesabları,
-- onların elanları, servis profilləri, salon profilləri, hərracları, müraciətləri).
--
-- İSTİFADƏ (Neon SQL Editor və ya psql):
--   1) Əvvəlcə yalnız "ÖNİZLƏMƏ" hissəsini işə salın və sayları yoxlayın.
--   2) Sonra bütün faylı işə salın. Default olaraq sonda ROLLBACK edir (heç nə silinmir).
--   3) Saylar düzgündürsə, sondakı ROLLBACK-i COMMIT ilə əvəz edib yenidən işə salın.
-- Neon-da işə salmazdan əvvəl branch/snapshot yaratmaq tövsiyə olunur.

-- ───────────── ÖNİZLƏMƏ ─────────────
WITH test_users AS (
  SELECT id FROM users WHERE lower(email) LIKE '%@ekomobil.test'
)
SELECT 'users' AS what, COUNT(*) FROM test_users
UNION ALL SELECT 'listings', COUNT(*) FROM listings WHERE owner_user_id IN (SELECT id FROM test_users)
UNION ALL SELECT 'auction_listings', COUNT(*) FROM auction_listings WHERE seller_user_id IN (SELECT id FROM test_users)
UNION ALL SELECT 'service_listings', COUNT(*) FROM service_listings
  WHERE owner_user_id IN (SELECT id FROM test_users)
     OR support_request_id IN (
       SELECT id FROM support_requests
       WHERE reporter_user_id IN (SELECT id FROM test_users) OR lower(reporter_email) LIKE '%@ekomobil.test'
     )
UNION ALL SELECT 'support_requests', COUNT(*) FROM support_requests
  WHERE reporter_user_id IN (SELECT id FROM test_users) OR lower(reporter_email) LIKE '%@ekomobil.test'
UNION ALL SELECT 'dealer_profiles', COUNT(*) FROM dealer_profiles WHERE owner_user_id IN (SELECT id FROM test_users);

-- ───────────── SİLMƏ ─────────────
BEGIN;

CREATE TEMP TABLE _test_users ON COMMIT DROP AS
  SELECT id FROM users WHERE lower(email) LIKE '%@ekomobil.test';

CREATE TEMP TABLE _test_support ON COMMIT DROP AS
  SELECT id FROM support_requests
  WHERE reporter_user_id IN (SELECT id FROM _test_users) OR lower(reporter_email) LIKE '%@ekomobil.test';

-- FK-lar ON DELETE SET NULL olduğu üçün istifadəçini silmək elanları silmir — əvvəlcə açıq silirik.
DELETE FROM service_listings
  WHERE owner_user_id IN (SELECT id FROM _test_users)
     OR support_request_id IN (SELECT id FROM _test_support);
DELETE FROM listings WHERE owner_user_id IN (SELECT id FROM _test_users);
DELETE FROM auction_listings WHERE seller_user_id IN (SELECT id FROM _test_users);
DELETE FROM dealer_profiles WHERE owner_user_id IN (SELECT id FROM _test_users);
DELETE FROM support_requests WHERE id IN (SELECT id FROM _test_support);
-- Qalan əlaqəli sətirlər (sessiyalar, abunələr, profillər və s.) ON DELETE CASCADE ilə gedir.
DELETE FROM users WHERE id IN (SELECT id FROM _test_users);

ROLLBACK; -- Saylar düzgündürsə COMMIT ilə əvəz edin.
