import { useMemo, useState } from 'react';
import { t } from '../i18n/translations';
import { isTicketOverdue, toMillis } from '../services/firestoreService';
import type { Category, Department, Language, ResponseTemplate, Ticket, UserProfile } from '../types';
import { AnalyticsMetricCard, WeeklyRequestChart } from './design-system/AnalyticsWidgets';
import {
  EmployeeQueueFilter,
  EmployeeRequestList,
  HumanReviewCard,
  ResponseTemplatesPanel,
} from './design-system/EmployeeWidgets';

export type EmployeeSection = 'requests' | 'human_review' | 'analytics' | 'templates';

interface EmployeeOverviewProps {
  employee: UserProfile;
  tickets: Ticket[];
  categories: Category[];
  departments: Department[];
  templates: ResponseTemplate[];
  confidenceThreshold?: number;
  lang: Language;
  section: EmployeeSection;
  loading: boolean;
  onSelectTicket: (ticketId: string) => void;
  onOpenChat?: (ticketId: string) => void;
  onRefresh: () => Promise<void>;
}

function buildWeeklySeries(tickets: Ticket[]): Array<{ label: string; count: number }> {
  const now = Date.now();
  const weekMs = 7 * 86400 * 1000;
  const buckets = Array.from({ length: 8 }, (_, idx) => ({
    label: `H${idx + 1}`,
    count: 0,
  }));
  for (const tkt of tickets) {
    const ms = toMillis(tkt.createdAt);
    if (!ms) continue;
    const weeksAgo = Math.floor(Math.max(0, now - ms) / weekMs);
    if (weeksAgo < 8) {
      const idx = 7 - weeksAgo;
      buckets[idx].count += 1;
    }
  }
  return buckets;
}

export function EmployeeOverview({
  employee,
  tickets,
  categories,
  departments,
  templates,
  confidenceThreshold = 65,
  lang,
  section,
  loading,
  onSelectTicket,
  onOpenChat,
  onRefresh,
}: EmployeeOverviewProps) {
  const [queueFilter, setQueueFilter] = useState<EmployeeQueueFilter>('all');

  const humanReviewTickets = useMemo(
    () =>
      tickets.filter(
        (tkt) =>
          tkt.status !== 'resolved' &&
          tkt.status !== 'rejected' &&
          (tkt.needsHumanReview === true ||
            tkt.departmentId === 'ADMIN_REVIEW_QUEUE' ||
            (typeof tkt.aiConfidence === 'number' && tkt.aiConfidence < confidenceThreshold))
      ),
    [tickets, confidenceThreshold]
  );

  const metrics = useMemo(() => {
    const total = tickets.length;
    const newCount = tickets.filter((tkt) => ['submitted', 'received', 'forwarded'].includes(tkt.status)).length;
    const assignedToMeCount = tickets.filter((tkt) => tkt.assignedEmployeeUid === employee.uid).length;
    const inProgressCount = tickets.filter((tkt) => tkt.status === 'in_progress').length;
    const waitingCount = tickets.filter((tkt) => tkt.status === 'additional_info_required').length;
    const overdue = tickets.filter((tkt) => isTicketOverdue(tkt)).length;
    const resolvedCount = tickets.filter((tkt) => ['answered', 'resolved', 'rejected'].includes(tkt.status)).length;
    const autoRouted = tickets.filter((tkt) => tkt.autoRouted === true).length;
    const resolved = tickets.filter((tkt) => tkt.status === 'resolved' && toMillis(tkt.resolvedAt) > 0);
    const avgHours = resolved.length
      ? Number(
          (
            resolved.reduce(
              (acc, cur) => acc + Math.max(0.5, (toMillis(cur.resolvedAt) - toMillis(cur.createdAt)) / 3600000),
              0
            ) / resolved.length
          ).toFixed(1)
        )
      : 0;
    const breached = tickets.filter(
      (tkt) =>
        isTicketOverdue(tkt) ||
        (tkt.status === 'resolved' && toMillis(tkt.resolvedAt) > toMillis(tkt.slaDeadlineAt))
    ).length;
    const slaPct = total ? Math.round(((total - breached) / total) * 100) : 0;
    const autoPct = total ? Math.round((autoRouted / total) * 100) : 0;

    return {
      total,
      newCount,
      assignedToMeCount,
      inProgressCount,
      waitingCount,
      overdue,
      resolvedCount,
      avgHours,
      slaPct,
      autoPct,
      weekly: buildWeeklySeries(tickets),
    };
  }, [tickets, employee.uid]);

  if (section === 'human_review') {
    return (
      <div className="space-y-5">
        <header>
          <h1 className="text-[24px] font-bold text-[#0F172A] tracking-tight">{t(lang, 'navHumanReview')}</h1>
          <p className="text-[13px] text-[#64748B] mt-0.5">{t(lang, 'humanReviewSubtitle')}</p>
        </header>

        {humanReviewTickets.length === 0 ? (
          <div className="bg-white border border-[#E2E8F0] rounded-xl p-10 text-center text-sm text-[#64748B]">
            {t(lang, 'emptyRequests')}
          </div>
        ) : (
          <div className="space-y-3">
            {humanReviewTickets.map((tkt) => (
              <HumanReviewCard
                key={tkt.id}
                ticket={tkt}
                actor={employee}
                departments={departments}
                lang={lang}
                onSelectTicket={onSelectTicket}
                onUpdated={onRefresh}
              />
            ))}
          </div>
        )}
      </div>
    );
  }

  if (section === 'analytics') {
    return (
      <div className="space-y-5">
        <header>
          <h1 className="text-[24px] font-bold text-[#0F172A] tracking-tight">{t(lang, 'navAnalyticsShort')}</h1>
          <p className="text-[13px] text-[#64748B] mt-0.5">{t(lang, 'sidebarDepartmentQueue')}</p>
        </header>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <AnalyticsMetricCard value={`${metrics.slaPct}%`} label={t(lang, 'kpiSlaCompliance')} />
          <AnalyticsMetricCard value={`${metrics.avgHours} ${t(lang, 'hoursUnit')}`} label={t(lang, 'kpiAvgResponse')} />
          <AnalyticsMetricCard value={`${metrics.autoPct}%`} label={t(lang, 'kpiAutoRouted')} />
          <AnalyticsMetricCard
            value={metrics.overdue}
            label={t(lang, 'kpiOverdue')}
            tone={metrics.overdue > 0 ? 'danger' : 'default'}
          />
        </div>

        <WeeklyRequestChart title={t(lang, 'weeklyRequestsTitle')} weeks={metrics.weekly} />
      </div>
    );
  }

  if (section === 'templates') {
    return (
      <div className="space-y-5">
        <header>
          <h1 className="text-[24px] font-bold text-[#0F172A] tracking-tight">{t(lang, 'navTemplates')}</h1>
          <p className="text-[13px] text-[#64748B] mt-0.5">{t(lang, 'templatesSubtitle')}</p>
        </header>
        <ResponseTemplatesPanel
          actor={employee}
          templates={templates}
          departments={departments}
          lang={lang}
          onRefresh={onRefresh}
        />
      </div>
    );
  }

  const kpiCards: Array<{ filter: EmployeeQueueFilter; count: number; label: string; tone?: 'danger' }> = [
    { filter: 'new', count: metrics.newCount, label: t(lang, 'empKpiNew') },
    {
      filter: 'assigned_to_me',
      count: metrics.assignedToMeCount,
      label: lang === 'en' ? 'Assigned to me' : lang === 'ru' ? 'Назначенные мне' : 'Mənə təyin edilənlər',
    },
    { filter: 'in_progress', count: metrics.inProgressCount, label: t(lang, 'empKpiInProgress') },
    { filter: 'waiting', count: metrics.waitingCount, label: t(lang, 'empKpiWaiting') },
    {
      filter: 'overdue',
      count: metrics.overdue,
      label: t(lang, 'empKpiOverdue'),
      tone: metrics.overdue > 0 ? 'danger' : undefined,
    },
    { filter: 'resolved', count: metrics.resolvedCount, label: t(lang, 'empKpiResolved') },
  ];

  // Default: section === 'requests' (Gələn müraciətlər)
  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[24px] font-bold text-[#0F172A] tracking-tight">{t(lang, 'navIncomingRequests')}</h1>
          <p className="text-[13px] text-[#64748B] mt-0.5">{t(lang, 'sidebarDepartmentQueue')}</p>
        </div>
      </header>

      {/* 6 Clickable KPI Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {kpiCards.map((card) => {
          const isSelected = queueFilter === card.filter;
          return (
            <button
              key={card.filter}
              type="button"
              onClick={() => setQueueFilter(isSelected ? 'all' : card.filter)}
              className={`text-left bg-white rounded-xl p-4 border transition-colors ${
                isSelected
                  ? 'border-[#0E7490] ring-1 ring-[#0E7490]/40'
                  : 'border-[#E2E8F0] hover:border-[#0E7490]/60'
              }`}
            >
              <div
                className={`text-[22px] font-bold font-mono-tabular leading-tight ${
                  card.tone === 'danger' ? 'text-[#DC2626]' : 'text-[#0F172A]'
                }`}
              >
                {card.count}
              </div>
              <div className="text-[12px] text-[#64748B] mt-1 leading-snug">{card.label}</div>
            </button>
          );
        })}
      </div>

      <EmployeeRequestList
        actor={employee}
        tickets={tickets}
        categories={categories}
        departments={departments}
        lang={lang}
        loading={loading}
        queueFilter={queueFilter}
        onQueueFilterChange={setQueueFilter}
        onSelectTicket={onSelectTicket}
        onOpenChat={onOpenChat}
        onRefresh={onRefresh}
      />
    </div>
  );
}
