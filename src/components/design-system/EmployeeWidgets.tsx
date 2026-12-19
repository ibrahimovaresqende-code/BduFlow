import React, { useMemo, useState } from 'react';
import { Check, Clock, Copy, MessageSquare, Plus, Search, Trash2 } from 'lucide-react';
import { getCatName, getDeptName, t } from '../../i18n/translations';
import {
  deleteResponseTemplate,
  formatDateTime,
  getRemainingSlaInfo,
  isTicketOverdue,
  makeId,
  saveResponseTemplate,
  updateTicketWorkflow,
} from '../../services/firestoreService';
import type { Category, Department, Language, ResponseTemplate, Ticket, UserProfile } from '../../types';
import { PriorityBadge, RequestProgress, StatusBadge } from './RequestWidgets';

export type EmployeeQueueFilter = 'all' | 'new' | 'assigned_to_me' | 'in_progress' | 'waiting' | 'overdue' | 'resolved';

export function EmployeeRequestList({
  actor,
  tickets,
  categories,
  departments,
  lang,
  loading,
  queueFilter,
  onQueueFilterChange,
  onSelectTicket,
  onOpenChat,
  onRefresh,
}: {
  actor?: UserProfile;
  tickets: Ticket[];
  categories: Category[];
  departments: Department[];
  lang: Language;
  loading?: boolean;
  queueFilter?: EmployeeQueueFilter;
  onQueueFilterChange?: (next: EmployeeQueueFilter) => void;
  onSelectTicket: (ticketId: string) => void;
  onOpenChat?: (ticketId: string) => void;
  onRefresh?: () => Promise<void>;
}) {
  const [search, setSearch] = useState('');
  const [localFilter, setLocalFilter] = useState<EmployeeQueueFilter>('all');
  const [acceptingId, setAcceptingId] = useState('');

  const activeFilter = queueFilter ?? localFilter;
  const setFilter = (val: EmployeeQueueFilter) => {
    if (onQueueFilterChange) onQueueFilterChange(val);
    else setLocalFilter(val);
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tickets.filter((tkt) => {
      if (activeFilter === 'new' && !['submitted', 'received', 'forwarded'].includes(tkt.status)) return false;
      if (activeFilter === 'assigned_to_me' && (!actor || tkt.assignedEmployeeUid !== actor.uid)) return false;
      if (activeFilter === 'in_progress' && tkt.status !== 'in_progress') return false;
      if (activeFilter === 'waiting' && tkt.status !== 'additional_info_required') return false;
      if (activeFilter === 'overdue' && !isTicketOverdue(tkt)) return false;
      if (activeFilter === 'resolved' && !['answered', 'resolved', 'rejected'].includes(tkt.status)) return false;
      if (q) {
        const hay = `${tkt.ticketNumber} ${tkt.title} ${tkt.studentName} ${tkt.categoryName || ''} ${tkt.departmentName || ''} ${tkt.assignedEmployeeName || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [tickets, search, activeFilter, actor]);

  const handleQuickAccept = async (tkt: Ticket) => {
    if (!actor || acceptingId) return;
    setAcceptingId(tkt.id);
    try {
      await updateTicketWorkflow({
        ticket: tkt,
        actor,
        nextStatus: 'received',
        assignEmployee: { uid: actor.uid, fullName: actor.fullName },
        note: 'Accepted by department staff',
      });
      if (onRefresh) await onRefresh();
    } finally {
      setAcceptingId('');
    }
  };

  if (loading) {
    return (
      <div className="bg-white border border-[#E2E8F0] rounded-xl p-8 text-center text-sm text-[#64748B]">
        {t(lang, 'loadingText')}
      </div>
    );
  }

  const filterButtons: Array<{ id: EmployeeQueueFilter; label: string }> = [
    { id: 'all', label: t(lang, 'allStatuses') },
    { id: 'new', label: t(lang, 'empKpiNew') },
    {
      id: 'assigned_to_me',
      label: lang === 'en' ? 'Assigned to me' : lang === 'ru' ? 'Назначенные мне' : 'Mənə təyin edilənlər',
    },
    { id: 'in_progress', label: t(lang, 'empKpiInProgress') },
    { id: 'waiting', label: t(lang, 'empKpiWaiting') },
    { id: 'overdue', label: t(lang, 'empKpiOverdue') },
    { id: 'resolved', label: t(lang, 'empKpiResolved') },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t(lang, 'searchPlaceholder')}
            className="w-full pl-9 pr-3 py-2 text-[13px] bg-white border border-[#E2E8F0] rounded-lg focus:outline-none focus:border-[#0E7490]"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {filterButtons.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-2.5 py-1.5 rounded-lg font-medium border transition-colors ${
                activeFilter === tab.id
                  ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                  : 'bg-white text-[#0F172A] border-[#E2E8F0] hover:bg-[#F8FAFC]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-10 text-center text-sm text-[#64748B]">
          {t(lang, 'emptyRequests')}
        </div>
      ) : (
        <div className="space-y-2.5">
          {filtered.map((tkt) => {
            const cat = categories.find((c) => c.id === tkt.categoryId);
            const dept = departments.find((d) => d.id === tkt.departmentId);
            const slaInfo = getRemainingSlaInfo(tkt, lang);
            const canQuickAccept = actor && tkt.status === 'submitted';

            return (
              <div
                key={tkt.id}
                className="bg-white border border-[#E2E8F0] rounded-xl px-4 py-3.5 hover:border-[#0E7490]/60 transition-colors flex flex-col lg:flex-row lg:items-center justify-between gap-3"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono-tabular text-[13px] font-bold text-[#0F172A]">
                      {tkt.ticketNumber}
                    </span>
                    <StatusBadge status={tkt.status} lang={lang} />
                    <PriorityBadge priority={tkt.priority} lang={lang} showPrefix={false} />
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-mono-tabular font-medium ${
                        slaInfo.isOverdue
                          ? 'bg-[#FEF2F2] text-[#B91C1C]'
                          : slaInfo.isWarning
                          ? 'bg-[#FEF3C7] text-[#B45309]'
                          : slaInfo.isResolved
                          ? 'bg-[#ECFDF5] text-[#0F766E]'
                          : 'bg-[#F4F7FA] text-[#64748B]'
                      }`}
                    >
                      <Clock className="w-3 h-3" />
                      <span>{slaInfo.label}</span>
                    </span>
                  </div>
                  <div className="text-[14px] font-semibold text-[#0F172A] truncate">{tkt.title}</div>
                  <div className="text-[12px] text-[#64748B] flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span>{tkt.studentName}</span>
                    <span>·</span>
                    <span>{cat ? getCatName(cat, lang) : tkt.categoryName}</span>
                    <span>·</span>
                    <span>{dept ? getDeptName(dept, lang) : tkt.departmentName}</span>
                    <span>·</span>
                    <span className="font-mono-tabular">{formatDateTime(tkt.createdAt, lang)}</span>
                    <span>·</span>
                    {tkt.assignedEmployeeUid ? (
                      <span className="text-[#0F766E] font-medium">
                        {tkt.assignedEmployeeName || tkt.assignedEmployeeUid}
                      </span>
                    ) : (
                      <span className="text-[#B45309] font-medium">
                        {lang === 'en'
                          ? 'Unassigned'
                          : lang === 'ru'
                          ? 'Ответственный не назначен'
                          : 'Məsul şəxs təyin edilməyib'}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between lg:justify-end gap-2.5 shrink-0">
                  <div className="hidden xl:block w-[140px]">
                    <RequestProgress status={tkt.status} lang={lang} compact />
                  </div>
                  {canQuickAccept && (
                    <button
                      type="button"
                      disabled={acceptingId === tkt.id}
                      onClick={() => void handleQuickAccept(tkt)}
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-[#ECFDF5] hover:bg-[#CBE8D6] text-[#0F766E] text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-50"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>{t(lang, 'acceptRequestBtn')}</span>
                    </button>
                  )}
                  {onOpenChat && (
                    <button
                      type="button"
                      onClick={() => onOpenChat(tkt.id)}
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-[#ECFEFF] hover:bg-[#CFFAFE] text-[#0B1F3A] text-xs font-semibold transition-colors whitespace-nowrap"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span>{t(lang, 'navMessages')}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onSelectTicket(tkt.id)}
                    className="px-3.5 py-2 rounded-lg bg-[#0E7490] hover:bg-[#0891B2] text-white text-xs font-semibold transition-colors whitespace-nowrap"
                  >
                    {t(lang, 'viewDetails')}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function HumanReviewCard({
  ticket,
  actor,
  departments,
  lang,
  onSelectTicket,
  onUpdated,
}: {
  ticket: Ticket;
  actor: UserProfile;
  departments: Department[];
  lang: Language;
  onSelectTicket: (ticketId: string) => void;
  onUpdated: () => Promise<void>;
}) {
  const [forwardDeptId, setForwardDeptId] = useState(ticket.departmentId);
  const [busy, setBusy] = useState(false);

  const handleApprove = async () => {
    setBusy(true);
    try {
      await updateTicketWorkflow({
        ticket,
        actor,
        nextStatus: ticket.status === 'submitted' ? 'received' : ticket.status,
        assignEmployee: actor.role === 'employee' ? { uid: actor.uid, fullName: actor.fullName } : undefined,
        needsHumanReview: false,
        note: 'Verified during human review queue check',
      });
      await onUpdated();
    } finally {
      setBusy(false);
    }
  };

  const handleForward = async () => {
    const dept = departments.find((d) => d.id === forwardDeptId);
    if (!dept || dept.id === ticket.departmentId) return;
    setBusy(true);
    try {
      await updateTicketWorkflow({
        ticket,
        actor,
        nextStatus: 'forwarded',
        forwardDepartment: dept,
        assignEmployee: null,
        needsHumanReview: false,
        note: `Re-routed after human review to ${dept.nameEn}`,
      });
      await onUpdated();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono-tabular text-[13px] font-bold text-[#0F172A]">{ticket.ticketNumber}</span>
            {typeof ticket.aiConfidence === 'number' && (
              <span className="px-2.5 py-0.5 rounded-full bg-[#FEF3C7] text-[#B45309] text-[11px] font-medium">
                {t(lang, 'confidencePrefix')} {ticket.aiConfidence}%
              </span>
            )}
            <PriorityBadge priority={ticket.priority} lang={lang} showPrefix={false} />
          </div>
          <h3 className="text-[14px] font-semibold text-[#0F172A] mt-1">{ticket.title}</h3>
          <p className="text-[12px] text-[#64748B] mt-0.5 line-clamp-2">{ticket.description}</p>
        </div>
        <button
          type="button"
          onClick={() => onSelectTicket(ticket.id)}
          className="text-xs font-semibold text-[#0E7490] hover:underline shrink-0"
        >
          {t(lang, 'viewDetails')}
        </button>
      </div>

      {ticket.detectedKeywords && ticket.detectedKeywords.length > 0 && (
        <div className="text-[11px] text-[#64748B]">
          <span className="font-medium text-[#0F172A]">{t(lang, 'whyDeptPrefix')}</span>{' '}
          {ticket.detectedKeywords.join(', ')}
        </div>
      )}

      <div className="pt-2 border-t border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <select
            value={forwardDeptId}
            onChange={(e) => setForwardDeptId(e.target.value)}
            className="px-2.5 py-1.5 text-xs bg-white border border-[#E2E8F0] rounded-lg text-[#0F172A]"
          >
            {departments.map((d) => (
              <option key={d.id} value={d.id}>{getDeptName(d, lang)}</option>
            ))}
          </select>
          <button
            type="button"
            disabled={busy || forwardDeptId === ticket.departmentId}
            onClick={() => void handleForward()}
            className="px-3 py-1.5 text-xs font-semibold border border-[#E2E8F0] rounded-lg text-[#0F172A] hover:bg-[#F4F7FA] disabled:opacity-40"
          >
            {t(lang, 'forwardToDeptLabel').split(' ')[0]}
          </button>
        </div>

        <button
          type="button"
          disabled={busy}
          onClick={() => void handleApprove()}
          className="px-3.5 py-1.5 rounded-lg bg-[#0B1F3A] hover:bg-[#102A4C] text-white text-xs font-semibold transition-colors disabled:opacity-50"
        >
          {t(lang, 'approveAndAccept')}
        </button>
      </div>
    </div>
  );
}

export function ResponseTemplatesPanel({
  actor,
  templates,
  departments,
  lang,
  onRefresh,
}: {
  actor: UserProfile;
  templates: ResponseTemplate[];
  departments: Department[];
  lang: Language;
  onRefresh: () => Promise<void>;
}) {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [tplLang, setTplLang] = useState<Language>(lang);
  const [copiedId, setCopiedId] = useState('');
  const [saving, setSaving] = useState(false);

  const visibleTemplates = useMemo(() => {
    if (actor.role === 'admin') return templates;
    return templates.filter((tpl) => !actor.departmentId || tpl.departmentId === actor.departmentId || tpl.departmentId === 'all');
  }, [templates, actor]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !body.trim()) return;
    setSaving(true);
    try {
      await saveResponseTemplate(
        actor,
        {
          id: makeId('tpl'),
          title: title.trim(),
          departmentId: actor.departmentId || departments[0]?.id || 'dept_general',
          language: tplLang,
          body: body.trim(),
        },
        true
      );
      setTitle('');
      setBody('');
      await onRefresh();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <form onSubmit={handleCreate} className="bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-3">
        <h3 className="text-[14px] font-bold text-[#0F172A]">{t(lang, 'navTemplates')}</h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <input
            type="text"
            required
            maxLength={160}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={t(lang, 'title')}
            className="sm:col-span-2 px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg bg-white"
          />
          <select
            value={tplLang}
            onChange={(e) => setTplLang(e.target.value as Language)}
            className="px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg bg-white"
          >
            <option value="az">AZ</option>
            <option value="en">EN</option>
            <option value="ru">RU</option>
          </select>
        </div>
        <textarea
          required
          rows={3}
          maxLength={3000}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder={t(lang, 'replyPlaceholder')}
          className="w-full px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg bg-white"
        />
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#102A4C] disabled:opacity-50"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{t(lang, 'saveChanges')}</span>
        </button>
      </form>

      <div className="space-y-3">
        {visibleTemplates.length === 0 ? (
          <div className="bg-white border border-[#E2E8F0] rounded-xl p-8 text-center text-xs text-[#64748B]">
            {t(lang, 'emptyRequests')}
          </div>
        ) : (
          visibleTemplates.map((tpl) => {
            const dept = departments.find((d) => d.id === tpl.departmentId);
            return (
              <div key={tpl.id} className="bg-white border border-[#E2E8F0] rounded-xl p-4 space-y-2">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-[13px] font-bold text-[#0F172A]">{tpl.title}</div>
                    <div className="text-[11px] text-[#64748B]">
                      [{tpl.language.toUpperCase()}] {dept ? getDeptName(dept, lang) : tpl.departmentId}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(tpl.body);
                        setCopiedId(tpl.id);
                        setTimeout(() => setCopiedId(''), 1500);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#ECFEFF] text-[#0E7490] text-[11px] font-semibold"
                    >
                      <Copy className="w-3 h-3" />
                      <span>{copiedId === tpl.id ? 'OK' : 'Copy'}</span>
                    </button>
                    {(actor.role === 'admin' || tpl.createdByUid === actor.uid) && (
                      <button
                        type="button"
                        onClick={() => deleteResponseTemplate(tpl.id).then(onRefresh)}
                        aria-label="Delete template"
                        className="p-1.5 text-[#64748B] hover:text-[#B91C1C]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
                <p className="text-xs text-[#0F172A] bg-[#F8FAFC] p-3 rounded-lg whitespace-pre-wrap">{tpl.body}</p>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
