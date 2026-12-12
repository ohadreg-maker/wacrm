"use client";

import { useCallback, useEffect, useState } from "react";
import { CalendarPlus, Loader2, Pencil } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { canSendMessages } from "@/lib/auth/roles";
import { formatJerusalem, utcToJerusalemWall } from "@/lib/time/jerusalem";
import type { Conversation } from "@/types";

type MeetingType = "home_visit" | "zoom" | "office";

interface MeetingRow {
  id: string;
  title: string;
  starts_at: string;
  ends_at: string | null;
  meeting_type: MeetingType;
  location: string | null;
  zoom_url: string | null;
  notes: string | null;
  reminder_status: "pending" | "sent" | "skipped";
}

const EMPTY = {
  title: "",
  when: "",
  meeting_type: "zoom" as MeetingType,
  location: "",
  zoom_url: "",
  notes: "",
};

export function ContactMeetings({
  contactId,
  conversation,
}: {
  contactId: string;
  conversation: Conversation | null;
}) {
  const t = useTranslations("Inbox.meetings");
  const locale = useLocale();
  const { accountRole } = useAuth();
  const canEdit = accountRole ? canSendMessages(accountRole) : false;
  const [meetings, setMeetings] = useState<MeetingRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState(EMPTY);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/meetings?contact_id=${contactId}`);
      const data = (await res.json().catch(() => null)) as { meetings?: MeetingRow[] } | null;
      if (res.ok && data?.meetings) setMeetings(data.meetings);
    } finally {
      setLoading(false);
    }
  }, [contactId]);

  useEffect(() => {
    void load();
  }, [load]);

  function beginEdit(meeting: MeetingRow) {
    setEditingId(meeting.id);
    setOpen(true);
    setDraft({
      title: meeting.title,
      when: utcToJerusalemWall(new Date(meeting.starts_at)),
      meeting_type: meeting.meeting_type,
      location: meeting.location ?? "",
      zoom_url: meeting.zoom_url ?? "",
      notes: meeting.notes ?? "",
    });
  }

  async function save() {
    setSaving(true);
    try {
      const payload = {
        contact_id: contactId,
        conversation_id: conversation?.id ?? null,
        title: draft.title,
        starts_at: draft.when,
        meeting_type: draft.meeting_type,
        location: draft.location,
        zoom_url: draft.zoom_url,
        notes: draft.notes,
      };
      const res = await fetch(editingId ? `/api/meetings/${editingId}` : "/api/meetings", {
        method: editingId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) {
        toast.error(data?.error ?? t("saveFailed"));
        return;
      }
      toast.success(t("saved"));
      setOpen(false);
      setEditingId(null);
      setDraft(EMPTY);
      await load();
    } catch {
      toast.error(t("saveFailed"));
    } finally {
      setSaving(false);
    }
  }

  const typeLabel: Record<MeetingType, string> = {
    home_visit: t("homeVisit"),
    zoom: t("zoom"),
    office: t("office"),
  };
  const reminderLabel = {
    pending: t("reminderPending"),
    sent: t("reminderSent"),
    skipped: t("reminderSkipped"),
  };

  return (
    <div>
      <div className="flex items-center justify-between gap-2 px-1">
        <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
          <CalendarPlus className="h-3 w-3" />
          {t("title")}
        </div>
        {canEdit ? (
          <button
            type="button"
            onClick={() => {
              setEditingId(null);
              setDraft(EMPTY);
              setOpen((value) => !value);
            }}
            className="text-xs font-medium text-primary hover:underline"
          >
            {t("add")}
          </button>
        ) : null}
      </div>

      {open && canEdit ? (
        <div className="mt-2 space-y-2 rounded-lg bg-muted px-3 py-2">
          <input
            value={draft.title}
            onChange={(event) => setDraft({ ...draft, title: event.target.value })}
            placeholder={t("titleLabel")}
            aria-label={t("titleLabel")}
            className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-xs"
          />
          <input
            type="datetime-local"
            value={draft.when}
            onChange={(event) => setDraft({ ...draft, when: event.target.value })}
            aria-label={t("when")}
            className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-xs"
          />
          <p className="text-[10px] text-muted-foreground">{t("when")}</p>
          <select
            value={draft.meeting_type}
            onChange={(event) =>
              setDraft({ ...draft, meeting_type: event.target.value as MeetingType })
            }
            aria-label={t("type")}
            className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-xs"
          >
            <option value="home_visit">{t("homeVisit")}</option>
            <option value="zoom">{t("zoom")}</option>
            <option value="office">{t("office")}</option>
          </select>
          {draft.meeting_type === "zoom" ? (
            <input
              value={draft.zoom_url}
              onChange={(event) => setDraft({ ...draft, zoom_url: event.target.value })}
              placeholder={t("zoomUrl")}
              aria-label={t("zoomUrl")}
              className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-xs"
              dir="ltr"
            />
          ) : (
            <input
              value={draft.location}
              onChange={(event) => setDraft({ ...draft, location: event.target.value })}
              placeholder={t("location")}
              aria-label={t("location")}
              className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-xs"
            />
          )}
          <textarea
            value={draft.notes}
            onChange={(event) => setDraft({ ...draft, notes: event.target.value })}
            placeholder={t("notes")}
            aria-label={t("notes")}
            rows={2}
            className="w-full resize-none rounded-md border border-border bg-background px-2 py-1.5 text-xs"
          />
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => {
                setOpen(false);
                setEditingId(null);
              }}
            >
              {t("cancelEdit")}
            </Button>
            <Button type="button" size="sm" onClick={() => void save()} disabled={saving}>
              {saving ? <Loader2 className="h-3 w-3 animate-spin" /> : null}
              {editingId ? t("update") : t("save")}
            </Button>
          </div>
        </div>
      ) : null}

      <div className="mt-2 space-y-2">
        {loading ? (
          <p className="px-1 text-xs text-muted-foreground">{t("loading")}</p>
        ) : meetings.length === 0 ? (
          <p className="px-1 text-xs text-muted-foreground">{t("empty")}</p>
        ) : (
          meetings.map((meeting) => (
            <div key={meeting.id} className="rounded-lg bg-muted px-3 py-2">
              <div className="flex items-start justify-between gap-2">
                <p className="text-sm font-medium text-foreground">{meeting.title}</p>
                {canEdit ? (
                  <button
                    type="button"
                    aria-label={t("edit")}
                    onClick={() => beginEdit(meeting)}
                    className="text-muted-foreground hover:text-foreground"
                  >
                    <Pencil className="h-3 w-3" />
                  </button>
                ) : null}
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                {typeLabel[meeting.meeting_type]} · {formatJerusalem(meeting.starts_at, locale)}
              </p>
              <p className="text-[10px] text-muted-foreground">
                {reminderLabel[meeting.reminder_status]}
              </p>
              <a
                href={`/api/meetings/${meeting.id}/ics`}
                className="mt-1 inline-block text-xs font-medium text-primary hover:underline"
              >
                {t("downloadIcs")}
              </a>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
