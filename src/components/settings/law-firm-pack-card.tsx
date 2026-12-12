'use client';

import { useState } from 'react';
import { Loader2, Scale } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useAuth } from '@/hooks/use-auth';

export function LawFirmPackCard() {
  const t = useTranslations('Settings.lawFirm');
  const { canManageMembers } = useAuth();
  const [loading, setLoading] = useState(false);

  async function load() {
    setLoading(true);
    try {
      const res = await fetch('/api/settings/law-firm-pack', { method: 'POST' });
      const data = (await res.json().catch(() => null)) as {
        created?: number;
        skipped?: number;
        error?: string;
      } | null;
      if (!res.ok || data?.created == null || data.skipped == null) {
        toast.error(data?.error ?? t('failed'));
        return;
      }
      toast.success(t('done', { created: data.created, skipped: data.skipped }));
    } catch {
      toast.error(t('failed'));
    } finally {
      setLoading(false);
    }
  }

  return (
    <Card className="mt-4">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Scale className="size-4" />
          {t('title')}
        </CardTitle>
        <CardDescription>{t('description')}</CardDescription>
      </CardHeader>
      <CardContent>
        {canManageMembers ? (
          <Button type="button" onClick={() => void load()} disabled={loading}>
            {loading ? <Loader2 className="me-2 size-4 animate-spin" /> : null}
            {loading ? t('loading') : t('action')}
          </Button>
        ) : (
          <p className="text-sm text-muted-foreground">{t('adminOnly')}</p>
        )}
      </CardContent>
    </Card>
  );
}
