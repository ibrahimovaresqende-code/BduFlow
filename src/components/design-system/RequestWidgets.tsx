import { MessageSquare } from 'lucide-react';
import { getDeptName, PRIORITY_LABELS, STATUS_LABELS, t } from '../../i18n/translations';
import { formatDateTime, getRemainingSlaInfo } from '../../services/firestoreService';
import type { Department, Language, PriorityLevel, Ticket, TicketStatus } from '../../types';

export function StudentHeader({
  fullName,
  lang,
}: {
  fullName: string;
  lang: Language;
}) {
  const firstName = fullName.trim().split(/\s+/)[0] || fullName;
  return (
    <header className="mb-5">
      <h1 className="text-[26px] sm:text-[28px] font-bold tracking-tight text-[#0F172A] leading-tight">
        {t(lang, 'greetingPrefix')} {firstName}
      </h1>
      <p className="text-[13px] text-[#64748B] mt-1">
        {t(lang, 'studentHeaderSub')}
      </p>
    </header>
  );
}

export function StatusBadge({
  status,
  lang,
}: {
  status: TicketStatus;
  lang: Language;
}) {
  const label = STATUS_LABELS[lang]?.[status] || status;
  const clsMap: Record<TicketStatus, string> = {
    submitted: 'bg-[#ECFEFF] text-[#0E7490] border border-[#CFFAFE]',
    received: 'bg-[#ECFEFF] text-[#0E7490] border border-[#CFFAFE]',
    forwarded: 'bg-[#F0F9FF] text-[#0369A1] border border-[#BAE6FD]',
    in_progress: 'bg-[#FFFBEB] text-[#B45309] border border-[#FDE68A]',
    additional_info_required: 'bg-[#FFFBEB] text-[#92400E] border border-[#FCD34D]',
    answered: 'bg-[#ECFDF5] text-[#0F766E] border border-[#A7F3D0]',
    resolved: 'bg-[#ECFDF5] text-[#15803D] border border-[#BBF7D0]',
    rejected: 'bg-[#FEF2F2] text-[#B91C1C] border border-[#FECACA]',
  };
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-[11px] font-semibold whitespace-nowrap ${
        clsMap[status] || 'bg-[#ECFEFF] text-[#0E7490] border border-[#CFFAFE]'
      }`}
    >
      {label}
    </span>
  );
}

export function PriorityBadge({
  priority,
  lang,
  showPrefix = true,
}: {
  priority: PriorityLevel;
  lang: Language;
  showPrefix?: boolean;
}) {
  const label = (PRIORITY_LABELS[lang]?.[priority] || priority).toLowerCase();
  const clsMap: Record<PriorityLevel, string> = {
    low: 'bg-[#ECFEFF] text-[#0E7490] border border-[#CFFAFE]',
    normal: 'bg-[#FFFBEB] text-[#B45309] border border-[#FDE68A]',
    high: 'bg-[#FEF2F2] text-[#B91C1C] border border-[#FECACA]',
    urgent: 'bg-[#FEF2F2] text-[#991B1B] border border-[#FCA5A5]',
  };
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold whitespace-nowrap ${clsMap[priority]}`}>
      {showPrefix ? `${t(lang, 'priorityPrefix')} ${label}` : label}
    </span>
  );
}

export function getProgressStepCount(status: TicketStatus): number {
  switch (status) {
    case 'submitted':
      return 1;
    case 'received':
    case 'forwarded':
      return 2;
    case 'in_progress':
    case 'additional_info_required':
      return 3;
    case 'answered':
    case 'resolved':
    case 'rejected':
      return 4;
    default:
      return 1;
  }
}

export function RequestProgress({
  status,
  lang,
  compact = false,
}: {
  status: TicketStatus;
  lang: Language;
  compact?: boolean;
}) {
  const filledSteps = getProgressStepCount(status);
  const label = STATUS_LABELS[lang]?.[status] || status;
  const isRejected = status === 'rejected';
  const isDone = status === 'answered' || status === 'resolved';

  return (
    <div className={compact ? 'w-full' : 'w-full sm:w-[196px]'}>
      <div className="flex items-center gap-1" aria-label={label}>
        {[1, 2, 3, 4].map((step) => {
          const active = step <= filledSteps;
          return (
            <span
              key={step}
              className={`h-[5px] flex-1 rounded-full transition-colors ${
                active
                  ? isRejected
                    ? 'bg-[#DC2626]'
                    : isDone
                    ? 'bg-[#0F766E]'
                    : 'bg-[#0891B2]'
                  : 'bg-[#E2E8F0]'
              }`}
            />
          );
        })}
      </div>
      <div className="text-[11px] font-medium text-[#475569] mt-1.5 leading-none">
        {label}
      </div>
    </div>
  );
}

export function RequestCard({
  ticket,
  departments,
  unreadMessages = 0,
  lang,
  onClick,
  onOpenChat,
}: {
  ticket: Ticket;
  departments: Department[];
  unreadMessages?: number;
  lang: Language;
  onClick: () => void;
  onOpenChat?: () => void;
}) {
  const deptObj = departments.find((d) => d.id === ticket.departmentId);
  const deptLabel = deptObj ? getDeptName(deptObj, lang) : ticket.departmentName || ticket.departmentId;
  const slaInfo = getRemainingSlaInfo(ticket, lang);

  return (
    <div className="w-full bg-white border border-[#E2E8F0] rounded-xl px-4 py-3.5 hover:border-[#0891B2]/50 hover:shadow-xs transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <button
        type="button"
        onClick={onClick}
        className="min-w-0 flex-1 text-left"
      >
        <div className="text-[14px] text-[#0F172A] truncate">
          <span className="font-semibold font-mono-tabular text-[#0E7490] mr-2 text-[12px]">
            {ticket.ticketNumber}
          </span>
          <span className="font-semibold">{ticket.title}</span>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-[12px] text-[#64748B] mt-1">
          <span className="truncate">{deptLabel}</span>
          <span aria-hidden="true" className="text-[#CBD5E1]">·</span>
          <span className="font-mono-tabular text-[11px]">
            {formatDateTime(ticket.updatedAt || ticket.createdAt, lang)}
          </span>
          {!slaInfo.isResolved && (slaInfo.isOverdue || slaInfo.isWarning) && (
            <>
              <span aria-hidden="true" className="text-[#CBD5E1]">·</span>
              <span className={`text-[11px] font-semibold ${slaInfo.isOverdue ? 'text-[#B91C1C]' : 'text-[#B45309]'}`}>
                {slaInfo.label}
              </span>
            </>
          )}
        </div>
      </button>

      <div className="flex items-center gap-3 shrink-0">
        {onOpenChat && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenChat();
            }}
            title={t(lang, 'openLiveChatBtn')}
            className={`relative inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold transition-colors ${
              unreadMessages > 0
                ? 'bg-[#ECFEFF] border-[#0891B2]/40 text-[#0E7490]'
                : 'bg-[#F8FAFC] border-[#E2E8F0] text-[#475569] hover:text-[#0B1F3A] hover:border-[#CBD5E1]'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5" />
            {unreadMessages > 0 && (
              <span className="px-1.5 py-0.5 rounded bg-[#0E7490] text-white text-[10px] font-mono-tabular leading-none">
                {unreadMessages}
              </span>
            )}
          </button>
        )}
        <button type="button" onClick={onClick} className="text-left">
          <RequestProgress status={ticket.status} lang={lang} />
        </button>
      </div>
    </div>
  );
}
