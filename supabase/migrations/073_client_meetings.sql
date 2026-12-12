-- Client meetings for home visits, Zoom, and office appointments.
--
-- Times are timestamptz instants. The product displays and schedules
-- them in Asia/Jerusalem; `timezone` records that display zone.
-- Reminder rows are claimed by GET /api/meetings/reminders, which uses
-- the same cron secret as the automation and flow sweeps.
--
-- RLS matches the other account-scoped operational tables: any member
-- can read, agent+ can write.

CREATE TABLE IF NOT EXISTS client_meetings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  contact_id UUID REFERENCES contacts(id) ON DELETE CASCADE,
  conversation_id UUID REFERENCES conversations(id) ON DELETE SET NULL,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ,
  timezone TEXT NOT NULL DEFAULT 'Asia/Jerusalem',
  meeting_type TEXT NOT NULL,
  location TEXT,
  zoom_url TEXT,
  notes TEXT,
  reminder_status TEXT NOT NULL DEFAULT 'pending',
  reminded_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT client_meetings_type_check
    CHECK (meeting_type IN ('home_visit', 'zoom', 'office')),
  CONSTRAINT client_meetings_reminder_check
    CHECK (reminder_status IN ('pending', 'sent', 'skipped')),
  CONSTRAINT client_meetings_ends_after_start_check
    CHECK (ends_at IS NULL OR ends_at >= starts_at)
);

CREATE INDEX IF NOT EXISTS idx_client_meetings_account_starts
  ON client_meetings (account_id, starts_at);
CREATE INDEX IF NOT EXISTS idx_client_meetings_contact
  ON client_meetings (contact_id);
CREATE INDEX IF NOT EXISTS idx_client_meetings_reminder
  ON client_meetings (reminder_status, starts_at);

ALTER TABLE client_meetings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS client_meetings_select ON client_meetings;
DROP POLICY IF EXISTS client_meetings_insert ON client_meetings;
DROP POLICY IF EXISTS client_meetings_update ON client_meetings;
DROP POLICY IF EXISTS client_meetings_delete ON client_meetings;

CREATE POLICY client_meetings_select ON client_meetings
  FOR SELECT USING (is_account_member(account_id));
CREATE POLICY client_meetings_insert ON client_meetings
  FOR INSERT WITH CHECK (is_account_member(account_id, 'agent'));
CREATE POLICY client_meetings_update ON client_meetings
  FOR UPDATE USING (is_account_member(account_id, 'agent'));
CREATE POLICY client_meetings_delete ON client_meetings
  FOR DELETE USING (is_account_member(account_id, 'agent'));

DROP TRIGGER IF EXISTS set_updated_at ON client_meetings;
CREATE TRIGGER set_updated_at
  BEFORE UPDATE ON client_meetings
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

REVOKE ALL ON TABLE client_meetings FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE client_meetings TO authenticated;
GRANT ALL ON TABLE client_meetings TO service_role;
