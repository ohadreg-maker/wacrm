"use client";

import { useEffect, useState } from "react";
import { Loader2, Sparkles } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";

import { useAuth } from "@/hooks/use-auth";
import { canSendMessages } from "@/lib/auth/roles";
import { parseConversationSummary } from "@/lib/ai/summary";
import { formatJerusalem } from "@/lib/time/jerusalem";
import type { Conversation } from "@/types";

export function ConversationSummaryCard({
  conversation,
}: {
  conversation: Conversation;
}) {
  const t = useTranslations("Inbox.summary");
  const locale = useLocale();
  const { accountRole } = useAuth();
  const canSummarize = accountRole ? canSendMessages(accountRole) : false;
  const [summary, setSummary] = useState(conversation.ai_summary ?? "");
  const [summaryAt, setSummaryAt] = useState(conversation.ai_summary_at ?? null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setSummary(conversation.ai_summary ?? "");
    setSummaryAt(conversation.ai_summary_at ?? null);
  }, [conversation.id, conversation.ai_summary, conversation.ai_summary_at]);

  async function run(refresh: boolean) {
    setBusy(true);
    try {
      const res = await fetch("/api/ai/summary", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversation_id: conversation.id, refresh }),
      });
      const data = (await res.json().catch(() => null)) as {
        summary?: string;
        summary_at?: string;
        error?: string;
        code?: string;
      } | null;
      if (!res.ok || !data?.summary) {
        if (data?.code === "ai_not_configured") toast.message(t("notConfigured"));
        else if (data?.code === "no_messages") toast.message(t("noMessages"));
        else toast.error(data?.error ?? t("failed"));
        return;
      }
      setSummary(data.summary);
      setSummaryAt(data.summary_at ?? new Date().toISOString());
    } catch {
      toast.error(t("failed"));
    } finally {
      setBusy(false);
    }
  }

  const parsed = summary ? parseConversationSummary(summary) : null;
  const rows = parsed
    ? [
        [t("practiceArea"), parsed.practice_area],
        [t("issue"), parsed.issue],
        [t("meeting"), parsed.meeting_preference],
        [t("urgency"), parsed.urgency],
        [t("missing"), parsed.missing_details],
      ]
    : [];

  return (
    <div>
      <div className="flex items-center justify-between gap-2 px-1">
        <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
          <Sparkles className="h-3 w-3" />
          {t("title")}
        </div>
        {canSummarize ? (
          <button
            type="button"
            onClick={() => void run(Boolean(summary))}
            disabled={busy}
            className="text-xs font-medium text-primary hover:underline disabled:opacity-50"
          >
            {busy ? t("loading") : summary ? t("refresh") : t("action")}
          </button>
        ) : null}
      </div>
      <div className="mt-2 rounded-lg bg-muted px-3 py-2">
        {busy && !summary ? (
          <p className="flex items-center gap-1 text-xs text-muted-foreground">
            <Loader2 className="h-3 w-3 animate-spin" />
            {t("loading")}
          </p>
        ) : null}
        {!summary && !busy ? (
          <p className="text-xs text-muted-foreground">{t("empty")}</p>
        ) : null}
        {parsed ? (
          <dl className="space-y-2">
            {rows.map(([label, value]) =>
              value ? (
                <div key={label}>
                  <dt className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                    {label}
                  </dt>
                  <dd className="mt-0.5 whitespace-pre-wrap text-xs text-foreground">{value}</dd>
                </div>
              ) : null,
            )}
          </dl>
        ) : summary ? (
          <p className="whitespace-pre-wrap text-xs text-foreground">{summary}</p>
        ) : null}
        {summaryAt ? (
          <p className="mt-2 text-[10px] text-muted-foreground">
            {t("updated", { when: formatJerusalem(summaryAt, locale) })}
          </p>
        ) : null}
      </div>
    </div>
  );
}
