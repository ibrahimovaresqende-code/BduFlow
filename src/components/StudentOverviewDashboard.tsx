import { useMemo } from 'react';
import {
  ArrowRight,
  Bell,
  Bot,
  CheckCircle2,
  Clock,
  FileText,
  Hourglass,
  MessageSquare,
} from 'lucide-react';
import { getDeptName, STATUS_LABELS, t } from '../i18n/translations';
import { formatDateTime, getRemainingSlaInfo, markNotificationRead } from '../services/firestoreService';
import type {
  Conversation,
  Department,
  Language,
  NotificationItem as NotificationRecord,
  Ticket,
  TicketStatus,
  UserProfile,
} from '../types';

interface StudentOverviewDashboardProps {
  student: UserProfile;
  tickets: Ticket[];
  notifications: NotificationRecord[];
  conversations: Conversation[];
  departments: Department[];
  lang: Language;
  loading: boolean;
  onSelectTicket: (ticketId: string) => void;
  onOpenChat: (ticketId: string) => void;
  onViewAllRequests: () => void;
  onViewAllNotifications: () => void;
  onOpenAiAssistant: () => void;
  onRefresh: () => Promise<void>;
}

const PENDING_STATUSES: ReadonlySet<TicketStatus> = new Set<TicketStatus>([
  'submitted',
  'received',
  'additional_info_required',
]);

const IN_REVIEW_STATUSES: ReadonlySet<TicketStatus> = new Set<TicketStatus>([
  'in_progress',
  'forwarded',
]);

const COMPLETED_STATUSES: ReadonlySet<TicketStatus> = new Set<TicketStatus>([
  'answered',
  'resolved',
]);

function getStatusPillClass(status: TicketStatus): string {
  switch (status) {
    case 'answered':
    case 'resolved':
      return 'bg-[#ECFDF5] text-[#0F766E] border border-[#A7F3D0]';
    case 'in_progress':
    case 'additional_info_required':
      return 'bg-[#FFFBEB] text-[#B45309] border border-[#FDE68A]';
    case 'rejected':
      return 'bg-[#FEF2F2] text-[#B91C1C] border border-[#FECACA]';
    default:
      return 'bg-[#ECFEFF] text-[#0E7490] border border-[#CFFAFE]';
  }
}

export function StudentOverviewDashboard({
  student,
  tickets,
  notifications,
  conversations,
  departments,
  lang,
  loading,
  onSelectTicket,
  onOpenChat,
  onViewAllRequests,
  onViewAllNotifications,
  onOpenAiAssistant,
  onRefresh,
}: StudentOverviewDashboardProps) {
  const firstName = (student.fullName || '').trim().split(/\s+/)[0] || student.fullName;

  const stats = useMemo(() => {
    let pending = 0;
    let inReview = 0;
    let completed = 0;
    let rejected = 0;
    for (const tk of tickets) {
      if (PENDING_STATUSES.has(tk.status)) {
        pending += 1;
      } else if (IN_REVIEW_STATUSES.has(tk.status)) {
        inReview += 1;
      } else if (COMPLETED_STATUSES.has(tk.status)) {
        completed += 1;
      } else if (tk.status === 'rejected') {
        rejected += 1;
      }
    }
    return {
      total: tickets.length,
      pending,
      inReview,
      completed,
      rejected,
    };
  }, [tickets]);

  const recentTickets = useMemo(() => tickets.slice(0, 5), [tickets]);
  const recentNotifications = useMemo(() => notifications.slice(0, 4), [notifications]);
  const unreadNotifCount = useMemo(
    () => notifications.filter((n) => !n.isRead).length,
    [notifications]
  );

  const studentMeta = [student.studentId, student.faculty].filter(Boolean).join(' · ');

  const handleOpenNotification = async (item: NotificationRecord) => {
    if (!item.isRead) {
      try {
        await markNotificationRead(item.id);
        await onRefresh();
      } catch (err) {
        console.warn('Failed to mark notification read:', err);
      }
    }
    if (item.ticketId) {
      if (item.type === 'chat_message') {
        onOpenChat(item.ticketId);
      } else {
        onSelectTicket(item.ticketId);
      }
    } else {
      onViewAllNotifications();
    }
  };

  return (
    <div className="space-y-6">
      {/* Executive Student Greeting Header (zero request creation form here) */}
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 pb-1">
        <div className="min-w-0">
          <h1 className="text-[26px] sm:text-[30px] font-bold tracking-tight text-[#0F172A] leading-tight">
            {t(lang, 'studentDashboardWelcomePrefix')} {firstName}
          </h1>
          <p className="text-[14px] text-[#475569] mt-1 max-w-2xl leading-relaxed">
            {t(lang, 'studentDashboardSubtitle')}
          </p>
        </div>
        {studentMeta && (
          <p className="text-[12px] text-[#64748B] font-mono-tabular whitespace-nowrap shrink-0">
            {studentMeta}
          </p>
        )}
      </header>

      {/* 4-Column KPI Summary Strip (Real Firestore Counts) */}
      <section aria-label={t(lang, 'studentDashboardSummaryLabel')}>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <button
            type="button"
            onClick={onViewAllRequests}
            className="text-left bg-white border border-[#E2E8F0] hover:border-[#0891B2]/50 hover:shadow-xs rounded-xl p-5 transition-all group"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12px] font-medium text-[#64748B]">
                {t(lang, 'statTotalRequests')}
              </span>
              <span className="w-8 h-8 rounded-lg bg-[#F1F5F9] text-[#0B1F3A] flex items-center justify-center group-hover:bg-[#ECFEFF] group-hover:text-[#0E7490] transition-colors">
                <FileText className="w-4 h-4" />
              </span>
            </div>
            <div className="text-[28px] font-bold font-mono-tabular text-[#0F172A] leading-tight mt-3">
              {loading ? '—' : stats.total}
            </div>
            {!loading && stats.rejected > 0 && (
              <div className="text-[11px] text-[#B91C1C] mt-1 font-mono-tabular">
                {t(lang, 'statRejectedNote')}: {stats.rejected}
              </div>
            )}
          </button>

          <button
            type="button"
            onClick={onViewAllRequests}
            className="text-left bg-white border border-[#E2E8F0] hover:border-[#0891B2]/50 hover:shadow-xs rounded-xl p-5 transition-all group"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12px] font-medium text-[#64748B]">
                {t(lang, 'statPendingRequests')}
              </span>
              <span className="w-8 h-8 rounded-lg bg-[#ECFEFF] text-[#0E7490] flex items-center justify-center">
                <Hourglass className="w-4 h-4" />
              </span>
            </div>
            <div className="text-[28px] font-bold font-mono-tabular text-[#0E7490] leading-tight mt-3">
              {loading ? '—' : stats.pending}
            </div>
          </button>

          <button
            type="button"
            onClick={onViewAllRequests}
            className="text-left bg-white border border-[#E2E8F0] hover:border-[#0891B2]/50 hover:shadow-xs rounded-xl p-5 transition-all group"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12px] font-medium text-[#64748B]">
                {t(lang, 'statInReviewRequests')}
              </span>
              <span className="w-8 h-8 rounded-lg bg-[#FFFBEB] text-[#B45309] flex items-center justify-center">
                <Clock className="w-4 h-4" />
              </span>
            </div>
            <div className="text-[28px] font-bold font-mono-tabular text-[#B45309] leading-tight mt-3">
              {loading ? '—' : stats.inReview}
            </div>
          </button>

          <button
            type="button"
            onClick={onViewAllRequests}
            className="text-left bg-white border border-[#E2E8F0] hover:border-[#0891B2]/50 hover:shadow-xs rounded-xl p-5 transition-all group"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12px] font-medium text-[#64748B]">
                {t(lang, 'statCompletedRequests')}
              </span>
              <span className="w-8 h-8 rounded-lg bg-[#ECFDF5] text-[#0F766E] flex items-center justify-center">
                <CheckCircle2 className="w-4 h-4" />
              </span>
            </div>
            <div className="text-[28px] font-bold font-mono-tabular text-[#0F766E] leading-tight mt-3">
              {loading ? '—' : stats.completed}
            </div>
          </button>
        </div>
      </section>

      {/* Main 2-Column Overview Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Recent Requests Table Card */}
        <section className="lg:col-span-8 bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E2E8F0] flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-[15px] font-bold text-[#0F172A]">
                {t(lang, 'recentRequestsTitle')}
              </h2>
              <p className="text-[12px] text-[#64748B] mt-0.5">
                {t(lang, 'recentRequestsSubtitle')}
              </p>
            </div>
            {tickets.length > 0 && (
              <button
                type="button"
                onClick={onViewAllRequests}
                className="text-[12px] font-semibold text-[#0E7490] hover:text-[#0891B2] hover:underline whitespace-nowrap shrink-0"
              >
                {t(lang, 'viewAllLink')}
              </button>
            )}
          </div>

          {loading ? (
            <div className="divide-y divide-[#E2E8F0]">
              {[0, 1, 2].map((i) => (
                <div key={i} className="px-5 py-4 flex items-center justify-between gap-4">
                  <div className="space-y-2 flex-1">
                    <div className="h-4 w-2/3 bg-[#F1F5F9] rounded animate-pulse" />
                    <div className="h-3 w-1/3 bg-[#F1F5F9] rounded animate-pulse" />
                  </div>
                  <div className="h-5 w-20 bg-[#F1F5F9] rounded animate-pulse shrink-0" />
                </div>
              ))}
            </div>
          ) : recentTickets.length === 0 ? (
            <div className="px-5 py-12 text-center space-y-1.5">
              <p className="text-[14px] font-semibold text-[#0F172A]">
                {t(lang, 'emptyRequests')}
              </p>
              <p className="text-[12px] text-[#64748B] max-w-md mx-auto leading-relaxed">
                {t(lang, 'emptyRequestsSidebarHint')}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#E2E8F0]">
              {recentTickets.map((tkt) => {
                const deptObj = departments.find((d) => d.id === tkt.departmentId);
                const deptLabel = deptObj
                  ? getDeptName(deptObj, lang)
                  : tkt.departmentName || tkt.departmentId;
                const conv = conversations.find((c) => c.ticketId === tkt.id);
                const unreadMessages = conv?.unreadForStudent || 0;
                const slaInfo = getRemainingSlaInfo(tkt, lang);
                const statusLabel = STATUS_LABELS[lang]?.[tkt.status] || tkt.status;

                return (
                  <div
                    key={tkt.id}
                    className="px-5 py-3.5 hover:bg-[#F8FAFC] transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <button
                      type="button"
                      onClick={() => onSelectTicket(tkt.id)}
                      className="min-w-0 flex-1 text-left rounded"
                    >
                      <div className="text-[14px] text-[#0F172A] truncate">
                        <span className="font-mono-tabular font-semibold text-[#0E7490] mr-2 text-[12px]">
                          {tkt.ticketNumber}
                        </span>
                        <span className="font-semibold">{tkt.title}</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] text-[#64748B] mt-0.5">
                        <span className="truncate">{deptLabel}</span>
                        <span aria-hidden="true" className="text-[#CBD5E1]">·</span>
                        <span className="font-mono-tabular text-[11px]">
                          {formatDateTime(tkt.updatedAt || tkt.createdAt, lang)}
                        </span>
                        {!slaInfo.isResolved && (slaInfo.isOverdue || slaInfo.isWarning) && (
                          <>
                            <span aria-hidden="true" className="text-[#CBD5E1]">·</span>
                            <span
                              className={`text-[11px] font-semibold ${
                                slaInfo.isOverdue ? 'text-[#B91C1C]' : 'text-[#B45309]'
                              }`}
                            >
                              {slaInfo.label}
                            </span>
                          </>
                        )}
                      </div>
                    </button>

                    <div className="flex items-center gap-2.5 shrink-0">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-[11px] font-semibold whitespace-nowrap ${getStatusPillClass(
                          tkt.status
                        )}`}
                      >
                        {statusLabel}
                      </span>
                      <button
                        type="button"
                        onClick={() => onOpenChat(tkt.id)}
                        aria-label={t(lang, 'openLiveChatBtn')}
                        title={t(lang, 'openLiveChatBtn')}
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                          unreadMessages > 0
                            ? 'bg-[#ECFEFF] border-[#0891B2]/40 text-[#0E7490]'
                            : 'bg-[#F8FAFC] border-[#E2E8F0] text-[#475569] hover:text-[#0B1F3A] hover:border-[#CBD5E1]'
                        }`}
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        {unreadMessages > 0 && (
                          <span className="font-mono-tabular">{unreadMessages}</span>
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Right Column: AI Assistant CTA + Recent Notifications */}
        <div className="lg:col-span-4 space-y-5">
          {/* Dark Navy + Cyan AI Assistant Card */}
          <section className="bg-[#0B1F3A] text-white rounded-xl p-5 flex flex-col justify-between gap-4 border border-[#163A63]">
            <div className="space-y-2">
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-lg bg-[#163A63] border border-[#22D3EE]/30 flex items-center justify-center text-[#22D3EE] shrink-0">
                  <Bot className="w-4 h-4" />
                </span>
                <span className="text-[15px] font-bold">{t(lang, 'dashboardAiCardTitle')}</span>
              </div>
              <p className="text-[13px] text-white/75 leading-relaxed">
                {t(lang, 'dashboardAiCardDesc')}
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenAiAssistant}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#0E7490] hover:bg-[#0891B2] text-white text-[13px] font-semibold transition-colors whitespace-nowrap"
            >
              <span>{t(lang, 'dashboardAiCardCta')}</span>
              <ArrowRight className="w-4 h-4 shrink-0" />
            </button>
          </section>

          {/* Recent Notifications */}
          <section className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E2E8F0] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <Bell className="w-4 h-4 text-[#0B1F3A] shrink-0" />
                <h2 className="text-[15px] font-bold text-[#0F172A] truncate">
                  {t(lang, 'recentNotificationsTitle')}
                </h2>
                {unreadNotifCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded bg-[#ECFEFF] text-[#0E7490] border border-[#CFFAFE] text-[10px] font-mono-tabular font-bold">
                    {unreadNotifCount}
                  </span>
                )}
              </div>
              {notifications.length > 0 && (
                <button
                  type="button"
                  onClick={onViewAllNotifications}
                  className="text-[12px] font-semibold text-[#0E7490] hover:underline whitespace-nowrap shrink-0"
                >
                  {t(lang, 'viewAllLink')}
                </button>
              )}
            </div>

            {loading ? (
              <div className="divide-y divide-[#E2E8F0]">
                {[0, 1].map((i) => (
                  <div key={i} className="px-5 py-3.5 space-y-2">
                    <div className="h-3.5 w-3/4 bg-[#F1F5F9] rounded animate-pulse" />
                    <div className="h-3 w-full bg-[#F1F5F9] rounded animate-pulse" />
                  </div>
                ))}
              </div>
            ) : recentNotifications.length === 0 ? (
              <div className="px-5 py-8 text-center text-[12px] text-[#64748B]">
                {t(lang, 'noNotifications')}
              </div>
            ) : (
              <div className="divide-y divide-[#E2E8F0]">
                {recentNotifications.map((item) => {
                  const title =
                    lang === 'en'
                      ? item.titleEn
                      : lang === 'ru'
                      ? item.titleRu
                      : item.titleAz;
                  const body =
                    lang === 'en'
                      ? item.bodyEn
                      : lang === 'ru'
                      ? item.bodyRu
                      : item.bodyAz;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => void handleOpenNotification(item)}
                      className={`w-full px-5 py-3.5 text-left hover:bg-[#F8FAFC] transition-colors block ${
                        item.isRead ? 'bg-white' : 'bg-[#ECFEFF]/45'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-[13px] font-semibold text-[#0F172A] leading-snug line-clamp-1">
                          {title}
                        </p>
                        {!item.isRead && (
                          <span className="text-[10px] font-bold text-[#0E7490] whitespace-nowrap shrink-0">
                            {lang === 'en' ? 'New' : lang === 'ru' ? 'Новое' : 'Yeni'}
                          </span>
                        )}
                      </div>
                      <p className="text-[12px] text-[#475569] mt-0.5 line-clamp-2 leading-snug">
                        {body}
                      </p>
                      <p className="text-[11px] font-mono-tabular text-[#64748B] mt-1">
                        {formatDateTime(item.createdAt, lang)}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
