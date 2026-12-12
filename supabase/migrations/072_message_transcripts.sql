-- Voice-note transcripts and cached conversation summaries.
--
-- Inbound WhatsApp audio is transcribed after the message row exists.
-- The transcript lives on the message so the inbox, search, and the AI
-- assistant can read it without a second store. Transcription never
-- blocks webhook ingestion: the column is nullable, and a missing key
-- or a provider failure only sets transcript_status.
--
-- Authenticated clients cannot UPDATE messages (migration 066). The
-- webhook and the manual transcribe route write these columns with the
-- service role after confirming the message belongs to the account.
--
-- conversations.ai_summary caches the on-demand intake summary.
-- ai_configs.transcription_api_key is an optional dedicated OpenAI key
-- (AES-256-GCM, same scheme as api_key). When it is null, Hebrew
-- transcription falls back to the account's OpenAI chat key.

ALTER TABLE messages
  ADD COLUMN IF NOT EXISTS transcript TEXT,
  ADD COLUMN IF NOT EXISTS transcript_status TEXT,
  ADD COLUMN IF NOT EXISTS transcript_error TEXT,
  ADD COLUMN IF NOT EXISTS transcribed_at TIMESTAMPTZ;

ALTER TABLE messages DROP CONSTRAINT IF EXISTS messages_transcript_status_check;
ALTER TABLE messages
  ADD CONSTRAINT messages_transcript_status_check
  CHECK (
    transcript_status IS NULL
    OR transcript_status IN ('pending', 'ready', 'failed', 'skipped')
  );

COMMENT ON COLUMN messages.transcript IS
  'Speech-to-text of an audio message. Null until transcription succeeds.';
COMMENT ON COLUMN messages.transcript_status IS
  'pending, ready, failed, or skipped (no OpenAI key / not attempted).';

ALTER TABLE conversations
  ADD COLUMN IF NOT EXISTS ai_summary TEXT,
  ADD COLUMN IF NOT EXISTS ai_summary_at TIMESTAMPTZ;

COMMENT ON COLUMN conversations.ai_summary IS
  'Cached on-demand conversation summary (JSON or plain text).';

ALTER TABLE ai_configs
  ADD COLUMN IF NOT EXISTS transcription_api_key TEXT,
  ADD COLUMN IF NOT EXISTS transcription_model TEXT;

COMMENT ON COLUMN ai_configs.transcription_api_key IS
  'Optional AES-256-GCM OpenAI key used only for audio transcription.';
COMMENT ON COLUMN ai_configs.transcription_model IS
  'OpenAI transcription model. Null uses gpt-4o-mini-transcribe.';
