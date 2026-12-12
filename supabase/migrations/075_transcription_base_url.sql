-- ============================================================
-- 075_transcription_base_url.sql — OpenAI-compatible voice transcription
-- ============================================================
-- Optional base URL for speech-to-text. When null, transcription
-- reuses ai_configs.base_url for openai_compatible chat providers
-- (Groq and others) and https://api.openai.com/v1 for OpenAI.
-- The app appends /audio/transcriptions.
--
-- text, not varchar: same as ai_configs.base_url. Nullable, because
-- most accounts keep using the chat endpoint. No index: lookups are
-- by account_id, never by this column.

ALTER TABLE ai_configs
  ADD COLUMN IF NOT EXISTS transcription_base_url text;

ALTER TABLE ai_configs
  DROP CONSTRAINT IF EXISTS ai_configs_transcription_base_url_check;

ALTER TABLE ai_configs
  ADD CONSTRAINT ai_configs_transcription_base_url_check
  CHECK (
    transcription_base_url IS NULL
    OR btrim(transcription_base_url) <> ''
  );

COMMENT ON COLUMN ai_configs.transcription_base_url IS
  'Optional OpenAI-compatible base URL for audio transcription, for example https://api.groq.com/openai/v1. Null reuses the chat base URL when the provider is openai_compatible, otherwise api.openai.com.';

COMMENT ON COLUMN ai_configs.transcription_model IS
  'Transcription model. Null uses whisper-large-v3-turbo on Groq and gpt-4o-mini-transcribe on OpenAI.';

COMMENT ON COLUMN ai_configs.transcription_api_key IS
  'Optional AES-256-GCM key used only for audio transcription. Null reuses the chat key when the provider is openai or openai_compatible.';
