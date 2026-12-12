"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { useAuth } from "@/hooks/use-auth";
import { canSendMessages } from "@/lib/auth/roles";
import type { Message } from "@/types";

export function MessageTranscript({
  message,
  onUpdated,
}: {
  message: Message;
  onUpdated?: (updates: Partial<Message>) => void;
}) {
  const t = useTranslations("Inbox.transcript");
  const { accountRole } = useAuth();
  const canTranscribe = accountRole ? canSendMessages(accountRole) : false;
  const [busy, setBusy] = useState(false);

  const status = message.transcript_status ?? null;
  const transcript = message.transcript?.trim() ?? "";

  async function transcribe() {
    setBusy(true);
    try {
      const res = await fetch("/api/ai/transcribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message_id: message.id }),
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        transcript?: string;
        transcript_status?: Message["transcript_status"];
        code?: string;
        error?: string;
      } | null;
      if (!res.ok || !data) {
        toast.error(data?.error ?? t("failed"));
        return;
      }
      if (data.ok && data.transcript) {
        onUpdated?.({
          transcript: data.transcript,
          transcript_status: "ready",
          transcript_error: null,
        });
        return;
      }
      onUpdated?.({
        transcript_status: data.transcript_status ?? "failed",
        transcript_error: data.code ?? "provider_failed",
      });
      if (data.code === "no_key") toast.message(t("noKey"));
      else if (data.code === "too_large") toast.error(t("tooLarge"));
      else toast.error(t("failed"));
    } catch {
      toast.error(t("failed"));
    } finally {
      setBusy(false);
    }
  }

  const showButton = canTranscribe && Boolean(message.media_url) && !busy;
  const buttonLabel = transcript ? t("retry") : t("transcribe");

  return (
    <div className="mt-2 max-w-60 space-y-1 text-start">
      {status === "pending" || busy ? (
        <p className="flex items-center gap-1 text-xs text-muted-foreground">
          <Loader2 className="h-3 w-3 animate-spin" />
          {t("transcribing")}
        </p>
      ) : null}
      {transcript ? (
        <p className="whitespace-pre-wrap break-words text-xs leading-relaxed opacity-90">
          {transcript}
        </p>
      ) : null}
      {!transcript && status === "skipped" ? (
        <p className="text-xs text-muted-foreground">{t("noKey")}</p>
      ) : null}
      {!transcript && status === "failed" ? (
        <p className="text-xs text-muted-foreground">
          {message.transcript_error === "too_large" ? t("tooLarge") : t("failed")}
        </p>
      ) : null}
      {showButton ? (
        <button
          type="button"
          onClick={() => void transcribe()}
          disabled={busy}
          className="text-xs font-medium text-primary underline-offset-2 hover:underline disabled:opacity-50"
        >
          {buttonLabel}
        </button>
      ) : null}
    </div>
  );
}
