import { useMemo, useState } from 'react';
import { CheckCheck, MessageSquare, Search } from 'lucide-react';
import { t } from '../i18n/translations';
import { markAllNotificationsRead, markNotificationRead } from '../services/firestoreService';
import type { Language, NotificationItem as NotificationRecord } from '../types';
import { NotificationItem } from './design-system/NavigationAndFeedback';

interface NotificationsPanelProps {
  notifications: NotificationRecord[];
  lang: Language;
  onSelectTicket: (ticketId: string) => void;
  onOpenChat?: (ticketId: string) => void;
  onRefresh: () => Promise<void>;
}

export function NotificationsPanel({
  notifications,
  lang,
  onSelectTicket,
  onOpenChat,
  onRefresh,
}: NotificationsPanelProps) {
  const [search, setSearch] = useState('');
  const [unreadOnly, setUnreadOnly] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return notifications.filter((item) => {
      if (unreadOnly && item.isRead) return false;
      if (!q) return true;
      return (
        item.titleAz.toLowerCase().includes(q) ||
        item.titleEn.toLowerCase().includes(q) ||
        item.titleRu.toLowerCase().includes(q) ||
        item.bodyAz.toLowerCase().includes(q) ||
        item.bodyEn.toLowerCase().includes(q) ||
        item.bodyRu.toLowerCase().includes(q) ||
        (item.ticketNumber || '').toLowerCase().includes(q)
      );
    });
  }, [notifications, search, unreadOnly]);

  const handleMarkAll = async () => {
    await markAllNotificationsRead(notifications);
    await onRefresh();
  };

  const handleOpen = async (item: NotificationRecord) => {
    if (!item.isRead) {
      await markNotificationRead(item.id);
      await onRefresh();
    }
    if (item.ticketId) {
      if (item.type === 'chat_message' && onOpenChat) {
        onOpenChat(item.ticketId);
      } else {
        onSelectTicket(item.ticketId);
      }
    }
  };

  return (
    <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
      <div className="px-5 py-4 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[18px] font-bold text-[#0F172A]">{t(lang, 'sidebarNotifications')}</h2>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-52">
            <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t(lang, 'searchNotifPlaceholder')}
              className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg focus:outline-none focus:border-[#0E7490]"
            />
          </div>

          <button
            type="button"
            onClick={() => setUnreadOnly((v) => !v)}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
              unreadOnly
                ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                : 'bg-white text-[#64748B] border-[#E2E8F0] hover:text-[#0F172A]'
            }`}
          >
            {t(lang, 'filterUnread')} ({notifications.filter((n) => !n.isRead).length})
          </button>

          {notifications.some((n) => !n.isRead) && (
            <button
              type="button"
              onClick={() => void handleMarkAll()}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0E7490] hover:underline"
            >
              <CheckCheck className="w-4 h-4" />
              <span>{t(lang, 'markAllRead')}</span>
            </button>
          )}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="p-10 text-center text-sm text-[#64748B]">{t(lang, 'noNotifications')}</div>
      ) : (
        <div className="divide-y divide-[#E2E8F0]">
          {filtered.map((item) => (
            <div key={item.id} className="relative flex items-center">
              <div className="flex-1 min-w-0">
                <NotificationItem
                  item={item}
                  lang={lang}
                  onClick={() => void handleOpen(item)}
                />
              </div>
              {item.ticketId && onOpenChat && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (!item.isRead) void markNotificationRead(item.id);
                    onOpenChat(item.ticketId!);
                  }}
                  title={t(lang, 'openLiveChatBtn')}
                  className="mr-4 px-2 py-1 rounded-md border border-[#E2E8F0] text-[11px] font-semibold text-[#0B1F3A] hover:bg-[#F4F7FA] inline-flex items-center gap-1 shrink-0"
                >
                  <MessageSquare className="w-3 h-3" />
                  <span className="hidden sm:inline">{t(lang, 'navMessages')}</span>
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
