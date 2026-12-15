-- Allow 'posts' and multi-source combinations in app_config.ticker_source
ALTER TABLE app_config DROP CONSTRAINT IF EXISTS app_config_ticker_source_check;
