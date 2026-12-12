'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Loader2 } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';

import { Button } from '@/components/ui/button';
import { formatJerusalem } from '@/lib/time/jerusalem';
import type { DigestReport } from '@/lib/digest/query';

export function DigestView() {
  const t = useTranslations('Digest');
  const tMeetings = useTranslations('Inbox.meetings');
  const locale = useLocale();
  const [report, setReport] = useState<DigestReport | null>(null);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setFailed(false);
    try {
      const res = await fetch('/api/digest', { cache: 'no-store' });
      const data = (await res.json().catch(() => null)) as DigestReport | null;
      if (!res.ok || !data?.generatedAt) {
        setFailed(true);
        return;
      }
      setReport(data);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const typeLabel = {
    home_visit: tMeetings('homeVisit'),
    zoom: tMeetings('zoom'),
    office: tMeetings('office'),
  } as const;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">{t('title')}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{t('description')}</p>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={() => void load()} disabled={loading}>
          {loading ? <Loader2 className="me-2 size-4 animate-spin" /> : null}
          {t('refresh')}
        </Button>
      </div>

      {failed ? (
        <div className="rounded-xl border border-dashed border-border px-4 py-10 text-center text-sm text-muted-foreground">
          {t('loadFailed')}
        </div>
      ) : null}

      {loading && !report ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" />
          {t('loading')}
        </div>
      ) : null}

      {report ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
            <h2 className="text-sm font-semibold text-foreground">{t('newLeads')}</h2>
            <p className="mt-1 text-xs text-muted-foreground">{t('newLeadsHint')}</p>
            {report.newLeads.length === 0 ? (
              <p className="mt-3 text-sm text-muted-foreground">{t('newLeadsEmpty')}</p>
            ) : (
              <ul className="mt-3 space-y-2">
                {report.newLeads.map((lead) => (
                  <li key={lead.id} className="text-sm">
                    <span className="font-medium text-foreground">{lead.name || t('unnamed')}</span>
                    <span className="ms-2 text-muted-foreground" dir="ltr">
                      {lead.phone}
                    </span>
                    <span className="mt-0.5 block text-xs text-muted-foreground">
                      {formatJerusalem(lead.createdAt, locale)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
            <h2 className="text-sm font-semibold text-foreground">{t('awaiting')}</h2>
            {report.awaitingReply.length === 0 ? (
              <p className="mt-3 text-sm text-muted-foreground">{t('awaitingEmpty')}</p>
            ) : (
              <ul className="mt-3 space-y-2">
                {report.awaitingReply.map((row) => (
                  <li key={row.conversationId}>
                    <Link
                      href={`/inbox?c=${row.conversationId}`}
                      className="text-sm font-medium text-primary hover:underline"
                    >
                      {row.contactName || row.phone || t('unnamed')}
                    </Link>
                    {row.preview ? (
                      <p className="truncate text-xs text-muted-foreground">{row.preview}</p>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
            <h2 className="text-sm font-semibold text-foreground">{t('stalled')}</h2>
            <p className="mt-1 text-xs text-muted-foreground">{t('stalledHint')}</p>
            {report.stalledDeals.length === 0 ? (
              <p className="mt-3 text-sm text-muted-foreground">{t('stalledEmpty')}</p>
            ) : (
              <ul className="mt-3 space-y-2">
                {report.stalledDeals.map((deal) => (
                  <li key={deal.id} className="text-sm">
                    <Link href="/pipelines" className="font-medium text-primary hover:underline">
                      {deal.title}
                    </Link>
                    <span className="mt-0.5 block text-xs text-muted-foreground">
                      {deal.stageName ? `${deal.stageName} · ` : ''}
                      {formatJerusalem(deal.updatedAt, locale)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
            <h2 className="text-sm font-semibold text-foreground">{t('meetings')}</h2>
            <p className="mt-1 text-xs text-muted-foreground">{t('meetingsHint')}</p>
            {report.upcomingMeetings.length === 0 ? (
              <p className="mt-3 text-sm text-muted-foreground">{t('meetingsEmpty')}</p>
            ) : (
              <ul className="mt-3 space-y-2">
                {report.upcomingMeetings.map((meeting) => (
                  <li key={meeting.id} className="text-sm">
                    <span className="font-medium text-foreground">{meeting.title}</span>
                    <span className="mt-0.5 block text-xs text-muted-foreground">
                      {typeLabel[meeting.meetingType as keyof typeof typeLabel] ?? meeting.meetingType}
                      {' · '}
                      {formatJerusalem(meeting.startsAt, locale)}
                      {meeting.contactName ? ` · ${meeting.contactName}` : ''}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      ) : null}
    </div>
  );
}
