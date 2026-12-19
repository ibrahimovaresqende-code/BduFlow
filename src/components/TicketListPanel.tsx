import { useMemo, useState } from 'react';
import { ArrowUpDown, Download, MessageSquare, Printer, Search } from 'lucide-react';
import { getCatName, getDeptName, PRIORITY_LABELS, STATUS_LABELS, t } from '../i18n/translations';
import {
  formatDateTime,
  getRemainingSlaInfo,
  isTicketOverdue,
  toMillis,
} from '../services/firestoreService';
import type {
  Category,
  Conversation,
  Department,
  EmployeeRecord,
  Language,
  PriorityLevel,
  Ticket,
  TicketStatus,
} from '../types';
import { RequestCard } from './design-system/RequestWidgets';
import { PriorityText, StatusIndicator } from './StatusUi';

interface TicketListPanelProps {
  tickets: Ticket[];
  categories: Category[];
  departments: Department[];
  employees?: EmployeeRecord[];
  lang: Language;
  showStudentCol?: boolean;
  showAssigneeCol?: boolean;
  cardView?: boolean;
  conversations?: Conversation[];
  loading?: boolean;
  onSelectTicket: (ticketId: string) => void;
  onOpenChat?: (ticketId: string) => void;
  onCreateNew?: () => void;
}

const ALL_STATUSES: TicketStatus[] = [
  'submitted',
  'received',
  'in_progress',
  'additional_info_required',
  'forwarded',
  'answered',
  'resolved',
  'rejected',
];

const ALL_PRIORITIES: PriorityLevel[] = ['low', 'normal', 'high', 'urgent'];

export function TicketListPanel({
  tickets,
  categories,
  departments,
  employees = [],
  lang,
  showStudentCol = false,
  showAssigneeCol = false,
  cardView = false,
  conversations = [],
  loading = false,
  onSelectTicket,
  onOpenChat,
  onCreateNew,
}: TicketListPanelProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [priorityFilter, setPriorityFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [deptFilter, setDeptFilter] = useState<string>('all');
  const [assigneeFilter, setAssigneeFilter] = useState<string>('all');
  const [dateFilter, setDateFilter] = useState<'all' | '7d' | '30d' | '90d'>('all');
  const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'priority'>('newest');
  const [page, setPage] = useState(1);
  const pageSize = 10;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const now = Date.now();
    const list = tickets.filter((item) => {
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (priorityFilter !== 'all' && item.priority !== priorityFilter) return false;
      if (categoryFilter !== 'all' && item.categoryId !== categoryFilter) return false;
      if (deptFilter !== 'all' && item.departmentId !== deptFilter) return false;
      if (assigneeFilter !== 'all') {
        if (assigneeFilter === '__unassigned__') {
          if (item.assignedEmployeeUid) return false;
        } else if (item.assignedEmployeeUid !== assigneeFilter) {
          return false;
        }
      }
      if (dateFilter !== 'all') {
        const ms = toMillis(item.createdAt);
        const days = dateFilter === '7d' ? 7 : dateFilter === '30d' ? 30 : 90;
        const cutoff = days * 86400 * 1000;
        if (ms && now - ms > cutoff) return false;
      }
      if (q) {
        const hay = `${item.ticketNumber} ${item.title} ${item.studentName} ${item.departmentName || ''} ${item.assignedEmployeeName || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const priorityRank = { urgent: 4, high: 3, normal: 2, low: 1 };
    return [...list].sort((a, b) => {
      if (sortBy === 'oldest') return toMillis(a.createdAt) - toMillis(b.createdAt);
      if (sortBy === 'priority') return (priorityRank[b.priority] || 0) - (priorityRank[a.priority] || 0);
      return toMillis(b.createdAt) - toMillis(a.createdAt);
    });
  }, [tickets, search, statusFilter, priorityFilter, categoryFilter, deptFilter, assigneeFilter, dateFilter, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageItems = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  const exportCsv = () => {
    const headers = ['TicketNumber', 'Title', 'Student', 'Category', 'Department', 'Assignee', 'Status', 'Priority', 'CreatedAt'];
    const rows = filtered.map((r) => [
      r.ticketNumber,
      `"${(r.title || '').replace(/"/g, '""')}"`,
      `"${(r.studentName || '').replace(/"/g, '""')}"`,
      `"${(r.categoryName || r.categoryId).replace(/"/g, '""')}"`,
      `"${(r.departmentName || r.departmentId).replace(/"/g, '""')}"`,
      `"${(r.assignedEmployeeName || '').replace(/"/g, '""')}"`,
      r.status,
      r.priority,
      formatDateTime(r.createdAt, 'en'),
    ]);
    const csv = [headers.join(','), ...rows.map((row) => row.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bduflow-requests-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading) {
    return (
      <div className="bg-white border border-[#E2E8F0] rounded-xl p-8 text-center text-sm text-[#64748B]">
        {t(lang, 'loadingText')}
      </div>
    );
  }

  return (
    <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
      {/* Toolbar */}
      <div className="p-4 border-b border-[#E2E8F0] flex flex-col gap-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder={t(lang, 'searchPlaceholder')}
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-[#E2E8F0] rounded-lg text-[#0F172A] focus:outline-none focus:border-[#0E7490]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                setSortBy((s) => (s === 'newest' ? 'priority' : s === 'priority' ? 'oldest' : 'newest'))
              }
              className="inline-flex items-center gap-1 px-2.5 py-2 text-xs border border-[#E2E8F0] rounded-lg text-[#0F172A] hover:bg-[#F8FAFC]"
            >
              <ArrowUpDown className="w-3.5 h-3.5" />
              <span>{sortBy}</span>
            </button>

            <button
              type="button"
              onClick={exportCsv}
              className="inline-flex items-center gap-1 px-2.5 py-2 text-xs border border-[#E2E8F0] rounded-lg text-[#0F172A] hover:bg-[#F8FAFC]"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{t(lang, 'exportCsv')}</span>
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1 px-2.5 py-2 text-xs border border-[#E2E8F0] rounded-lg text-[#0F172A] hover:bg-[#F8FAFC]"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{t(lang, 'printPdf')}</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label={t(lang, 'status')}
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="px-2.5 py-1.5 text-xs bg-white border border-[#E2E8F0] rounded-lg text-[#0F172A]"
          >
            <option value="all">{t(lang, 'allStatuses')}</option>
            {ALL_STATUSES.map((st) => (
              <option key={st} value={st}>{STATUS_LABELS[lang][st]}</option>
            ))}
          </select>

          <select
            aria-label={t(lang, 'priority')}
            value={priorityFilter}
            onChange={(e) => {
              setPriorityFilter(e.target.value);
              setPage(1);
            }}
            className="px-2.5 py-1.5 text-xs bg-white border border-[#E2E8F0] rounded-lg text-[#0F172A]"
          >
            <option value="all">{t(lang, 'allPriorities')}</option>
            {ALL_PRIORITIES.map((pr) => (
              <option key={pr} value={pr}>{PRIORITY_LABELS[lang][pr]}</option>
            ))}
          </select>

          <select
            aria-label={t(lang, 'category')}
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value);
              setPage(1);
            }}
            className="px-2.5 py-1.5 text-xs bg-white border border-[#E2E8F0] rounded-lg text-[#0F172A] max-w-[160px]"
          >
            <option value="all">{t(lang, 'allCategories')}</option>
            {categories.map((cat) => (
              <option key={cat.id} value={cat.id}>{getCatName(cat, lang)}</option>
            ))}
          </select>

          {departments.length > 0 && (
            <select
              aria-label={t(lang, 'department')}
              value={deptFilter}
              onChange={(e) => {
                setDeptFilter(e.target.value);
                setPage(1);
              }}
              className="px-2.5 py-1.5 text-xs bg-white border border-[#E2E8F0] rounded-lg text-[#0F172A] max-w-[160px]"
            >
              <option value="all">{t(lang, 'allDepartments')}</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>{getDeptName(d, lang)}</option>
              ))}
              <option value="ADMIN_REVIEW_QUEUE">{t(lang, 'adminReviewQueue')}</option>
            </select>
          )}

          {employees.length > 0 && (
            <select
              aria-label={t(lang, 'assignEmployeeLabel')}
              value={assigneeFilter}
              onChange={(e) => {
                setAssigneeFilter(e.target.value);
                setPage(1);
              }}
              className="px-2.5 py-1.5 text-xs bg-white border border-[#E2E8F0] rounded-lg text-[#0F172A] max-w-[165px]"
            >
              <option value="all">{t(lang, 'allAssignees')}</option>
              <option value="__unassigned__">—</option>
              {employees.map((emp) => (
                <option key={emp.uid} value={emp.uid}>{emp.fullName}</option>
              ))}
            </select>
          )}

          <select
            aria-label="Date filter"
            value={dateFilter}
            onChange={(e) => {
              setDateFilter(e.target.value as 'all' | '7d' | '30d' | '90d');
              setPage(1);
            }}
            className="px-2.5 py-1.5 text-xs bg-white border border-[#E2E8F0] rounded-lg text-[#0F172A]"
          >
            <option value="all">{t(lang, 'dateRangeAll')}</option>
            <option value="7d">{t(lang, 'dateRange7d')}</option>
            <option value="30d">{t(lang, 'dateRange30d')}</option>
            <option value="90d">{t(lang, 'dateRange90d')}</option>
          </select>
        </div>
      </div>

      {/* Empty State */}
      {filtered.length === 0 ? (
        <div className="p-12 text-center">
          <p className="text-sm text-[#64748B] mb-4">{t(lang, 'emptyRequests')}</p>
          {onCreateNew && (
            <button
              type="button"
              onClick={onCreateNew}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#0B1F3A] rounded-lg hover:bg-[#102A4C]"
            >
              {t(lang, 'createFirstRequest')}
            </button>
          )}
        </div>
      ) : (
        <>
          {cardView ? (
            <div className="p-4 space-y-2.5 bg-[#F8FAFC]/60">
              {pageItems.map((ticket) => {
                const conv = conversations.find((c) => c.ticketId === ticket.id);
                return (
                  <RequestCard
                    key={ticket.id}
                    ticket={ticket}
                    departments={departments}
                    unreadMessages={conv?.unreadForStudent || 0}
                    lang={lang}
                    onClick={() => onSelectTicket(ticket.id)}
                    onOpenChat={onOpenChat ? () => onOpenChat(ticket.id) : undefined}
                  />
                );
              })}
            </div>
          ) : (
            <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                  <th className="py-3 px-4 whitespace-nowrap">{t(lang, 'ticketNumber')}</th>
                  <th className="py-3 px-4">{t(lang, 'title')}</th>
                  {showStudentCol && <th className="py-3 px-4 whitespace-nowrap">Student</th>}
                  <th className="py-3 px-4 whitespace-nowrap">{t(lang, 'category')}</th>
                  <th className="py-3 px-4 whitespace-nowrap">{t(lang, 'department')}</th>
                  {showAssigneeCol && <th className="py-3 px-4 whitespace-nowrap">{t(lang, 'assignEmployeeLabel')}</th>}
                  <th className="py-3 px-4 whitespace-nowrap">{t(lang, 'status')}</th>
                  <th className="py-3 px-4 whitespace-nowrap">{t(lang, 'priority')}</th>
                  <th className="py-3 px-4 whitespace-nowrap">{t(lang, 'slaStatusLabel')}</th>
                  <th className="py-3 px-4 whitespace-nowrap">{t(lang, 'submittedDate')}</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">{t(lang, 'actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] text-sm">
                {pageItems.map((ticket) => {
                  const cat = categories.find((c) => c.id === ticket.categoryId);
                  const dept = departments.find((d) => d.id === ticket.departmentId);
                  const overdue = isTicketOverdue(ticket);
                  const slaInfo = getRemainingSlaInfo(ticket, lang);
                  return (
                    <tr
                      key={ticket.id}
                      onClick={() => onSelectTicket(ticket.id)}
                      className="hover:bg-[#F8FAFC] cursor-pointer transition-colors"
                    >
                      <td className="py-3 px-4 font-mono-tabular text-xs font-semibold text-[#0E7490] whitespace-nowrap">
                        {ticket.ticketNumber}
                      </td>
                      <td className="py-3 px-4 max-w-[240px]">
                        <div className="font-medium text-[#0F172A] truncate">
                          {ticket.title}
                        </div>
                        {overdue && (
                          <div className="text-[11px] text-[#B91C1C] font-medium">
                            {t(lang, 'slaOverdueLabel')}
                          </div>
                        )}
                      </td>
                      {showStudentCol && (
                        <td className="py-3 px-4 text-xs text-[#64748B] whitespace-nowrap">
                          {ticket.studentName}
                        </td>
                      )}
                      <td className="py-3 px-4 text-xs text-[#64748B] max-w-[150px] truncate">
                        {cat ? getCatName(cat, lang) : ticket.categoryName || ticket.categoryId}
                      </td>
                      <td className="py-3 px-4 text-xs text-[#64748B] max-w-[150px] truncate">
                        {dept ? getDeptName(dept, lang) : ticket.departmentName || ticket.departmentId}
                      </td>
                      {showAssigneeCol && (
                        <td className="py-3 px-4 text-xs text-[#64748B] whitespace-nowrap">
                          {ticket.assignedEmployeeName || '—'}
                        </td>
                      )}
                      <td className="py-3 px-4">
                        <StatusIndicator status={ticket.status} lang={lang} />
                      </td>
                      <td className="py-3 px-4">
                        <PriorityText priority={ticket.priority} lang={lang} />
                      </td>
                      <td
                        className={`py-3 px-4 font-mono-tabular text-xs whitespace-nowrap ${
                          slaInfo.isOverdue
                            ? 'text-[#B91C1C] font-semibold'
                            : slaInfo.isWarning
                            ? 'text-[#B45309] font-medium'
                            : 'text-[#64748B]'
                        }`}
                      >
                        {slaInfo.label}
                      </td>
                      <td className="py-3 px-4 font-mono-tabular text-xs text-[#64748B] whitespace-nowrap">
                        {formatDateTime(ticket.createdAt, lang)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2.5">
                          {onOpenChat && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onOpenChat(ticket.id);
                              }}
                              title={t(lang, 'openLiveChatBtn')}
                              className="p-1.5 rounded-lg bg-[#ECFEFF] text-[#0B1F3A] hover:bg-[#CFFAFE]"
                            >
                              <MessageSquare className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectTicket(ticket.id);
                            }}
                            className="text-xs font-semibold text-[#0E7490] hover:underline"
                          >
                            {t(lang, 'viewDetails')}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            </div>
          )}

          <div className="px-4 py-3 border-t border-[#E2E8F0] flex items-center justify-between text-xs text-[#64748B]">
            <span className="font-mono-tabular">
              {filtered.length} records · Page {safePage} / {totalPages}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1.5 border border-[#E2E8F0] rounded text-[#0F172A] disabled:opacity-40"
              >
                Prev
              </button>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="px-3 py-1.5 border border-[#E2E8F0] rounded text-[#0F172A] disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
