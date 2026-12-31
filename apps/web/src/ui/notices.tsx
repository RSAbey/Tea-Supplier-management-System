import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { colomboTime } from '@tea/shared';
import type { NoticeView } from '@tea/shared';
import { Bell } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../lib/api.ts';
import { Button } from './ui.tsx';

function useNotices() {
  const client = useQueryClient();
  const notices = useQuery({ queryKey: ['notices'], queryFn: () => api.get<NoticeView[]>('/me/notices'), refetchInterval: 20_000 });
  const markRead = useMutation({
    mutationFn: () => api.post('/me/notices/read'),
    onSuccess: () => client.invalidateQueries({ queryKey: ['notices'] }),
  });
  return { notices: notices.data ?? [], unread: notices.data?.filter((n) => !n.read) ?? [], markRead };
}

function Lines({ notices }: { notices: NoticeView[] }) {
  const { t } = useTranslation();
  return (
    <ul className="flex flex-col gap-2">
      {notices.map((notice) => (
        <li key={notice.id} className={notice.read ? '' : 'font-semibold'}>
          <span className="mr-2 text-sm text-muted tabular-nums">{colomboTime(notice.at)}</span>
          {t(`notice.${notice.type}`, { name: notice.name, weight: notice.weight })}
        </li>
      ))}
    </ul>
  );
}

/** For suppliers and collectors: new messages stay at the top until they press OK. */
export function UnreadMessages() {
  const { t } = useTranslation();
  const { unread, markRead } = useNotices();
  if (unread.length === 0) return null;
  return (
    <section aria-label={t('messages')} aria-live="polite" className="rounded-xl border-2 border-info bg-surface p-4">
      <h2 className="mb-2 flex items-center gap-2 font-bold text-info">
        <Bell aria-hidden className="size-6" />
        {t('messages')}
      </h2>
      <Lines notices={unread} />
      <Button tone="plain" className="mt-3 w-full" disabled={markRead.isPending} onClick={() => markRead.mutate()}>
        {t('gotIt')}
      </Button>
    </section>
  );
}

/** For staff: a bell in the header. */
export function NoticeBell() {
  const { notices, unread, markRead } = useNotices();
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => {
          setOpen(!open);
          if (!open && unread.length > 0) markRead.mutate();
        }}
        className="inline-flex min-h-11 items-center gap-2 font-semibold text-primary"
      >
        <Bell aria-hidden className="size-5" />
        Messages
        {unread.length > 0 && <span className="rounded-full bg-danger px-2 text-sm text-white">{unread.length} new</span>}
      </button>
      {open && (
        <div className="absolute right-0 z-20 mt-1 max-h-96 w-96 max-w-[90vw] overflow-y-auto rounded-xl border border-line bg-surface p-4 shadow-lg">
          {notices.length === 0 ? <p className="text-muted">No messages yet.</p> : <Lines notices={notices} />}
        </div>
      )}
    </div>
  );
}
