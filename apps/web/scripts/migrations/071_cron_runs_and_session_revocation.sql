-- Cron işlərinin icra jurnalı (admin "Sistem sağlamlığı" paneli üçün)
CREATE TABLE IF NOT EXISTS cron_runs (
  id BIGSERIAL PRIMARY KEY,
  job TEXT NOT NULL,
  status TEXT NOT NULL,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  finished_at TIMESTAMPTZ,
  duration_ms INTEGER,
  summary JSONB,
  error TEXT
);
CREATE INDEX IF NOT EXISTS idx_cron_runs_job_started ON cron_runs (job, started_at DESC);

-- Sessiya ləğvi: bu andan əvvəl verilmiş sessiya tokenləri etibarsızdır
ALTER TABLE users ADD COLUMN IF NOT EXISTS sessions_revoked_at TIMESTAMPTZ;
