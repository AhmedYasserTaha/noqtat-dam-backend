-- Admin-controlled recent ticker settings (singleton row in app_config)
ALTER TABLE app_config
  ADD COLUMN IF NOT EXISTS ticker_enabled BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS ticker_limit INTEGER NOT NULL DEFAULT 15 CHECK (ticker_limit >= 1 AND ticker_limit <= 25),
  ADD COLUMN IF NOT EXISTS ticker_source TEXT NOT NULL DEFAULT 'all' CHECK (ticker_source IN ('all', 'pledges', 'donations'));
