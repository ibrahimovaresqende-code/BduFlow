import React, { useEffect, useRef, useState } from 'react';
import { auth } from '../../firebase';
import { PRIORITY_LABELS, t } from '../../i18n/translations';
import { makeId } from '../../services/firestoreService';
import type { Language, PriorityLevel, Ticket } from '../../types';

export function AnalyticsMetricCard({
  value,
  label,
  tone = 'default',
  sublabel,
}: {
  value: string | number;
  label: string;
  tone?: 'default' | 'danger' | 'cyan' | 'success';
  sublabel?: string;
}) {
  const valueClass =
    tone === 'danger'
      ? 'text-[#B91C1C]'
      : tone === 'cyan'
      ? 'text-[#0E7490]'
      : tone === 'success'
      ? 'text-[#0F766E]'
      : 'text-[#0F172A]';

  return (
    <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 sm:p-5 hover:border-[#CBD5E1] transition-colors">
      <div className={`text-[26px] font-bold font-mono-tabular leading-tight tracking-tight ${valueClass}`}>
        {value}
      </div>
      <div className="text-[12px] font-medium text-[#475569] mt-1.5 leading-snug">{label}</div>
      {sublabel && <div className="text-[11px] text-[#64748B] mt-0.5">{sublabel}</div>}
    </div>
  );
}

export function WeeklyRequestChart({
  title,
  weeks,
}: {
  title: string;
  weeks: Array<{ label: string; count: number }>;
}) {
  const width = 520;
  const height = 148;
  const padX = 24;
  const padY = 18;
  const maxVal = Math.max(1, ...weeks.map((w) => w.count));

  const points = weeks.map((w, idx) => {
    const x =
      weeks.length <= 1
        ? width / 2
        : padX + (idx / (weeks.length - 1)) * (width - padX * 2);
    const y = height - padY - (w.count / maxVal) * (height - padY * 2);
    return { x, y, ...w };
  });

  const lineD = points
    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
    .join(' ');
  const areaD =
    points.length > 1
      ? `${lineD} L ${points[points.length - 1].x.toFixed(1)} ${(height - padY).toFixed(1)} L ${points[0].x.toFixed(1)} ${(height - padY).toFixed(1)} Z`
      : '';

  const lastPt = points[points.length - 1];
  const midIdx = Math.floor((weeks.length - 1) / 2);

  return (
    <div className="bg-white border border-[#E2E8F0] rounded-xl p-5">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-[13px] font-bold text-[#0F172A]">{title}</h3>
        <span className="text-[11px] font-mono-tabular text-[#64748B]">
          max {maxVal}
        </span>
      </div>
      <div className="w-full">
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-36 overflow-visible" aria-label={title}>
          <defs>
            <linearGradient id="bduCyanArea" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#0891B2" stopOpacity="0.2" />
              <stop offset="100%" stopColor="#0891B2" stopOpacity="0.01" />
            </linearGradient>
          </defs>
          <line x1={padX} y1={padY} x2={width - padX} y2={padY} stroke="#F1F5F9" strokeWidth="1" strokeDasharray="3 3" />
          <line x1={padX} y1={height / 2} x2={width - padX} y2={height / 2} stroke="#F1F5F9" strokeWidth="1" strokeDasharray="3 3" />
          <line x1={padX} y1={height - padY} x2={width - padX} y2={height - padY} stroke="#E2E8F0" strokeWidth="1" />
          {areaD && <path d={areaD} fill="url(#bduCyanArea)" />}
          {points.length > 1 && (
            <path d={lineD} fill="none" stroke="#0891B2" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
          )}
          {points.map((pt) => (
            <g key={pt.label}>
              <title>{`${pt.label}: ${pt.count}`}</title>
              <circle
                cx={pt.x}
                cy={pt.y}
                r={pt === lastPt ? 4.5 : 3}
                fill={pt === lastPt ? '#0B1F3A' : '#FFFFFF'}
                stroke={pt === lastPt ? '#22D3EE' : '#0891B2'}
                strokeWidth="2"
              />
            </g>
          ))}
        </svg>
        <div className="flex items-center justify-between px-4 text-[11px] font-mono-tabular text-[#64748B] mt-1">
          <span>{weeks[0]?.label || 'H1'}</span>
          <span>{weeks[midIdx]?.label || 'H4'}</span>
          <span>{weeks[weeks.length - 1]?.label || 'H8'}</span>
        </div>
      </div>
    </div>
  );
}

export function MonthlyRequestChart({
  title,
  months,
}: {
  title: string;
  months: Array<{ label: string; count: number }>;
}) {
  const maxVal = Math.max(1, ...months.map((m) => m.count));
  return (
    <div className="bg-white border border-[#E2E8F0] rounded-xl p-5">
      <h3 className="text-[13px] font-bold text-[#0F172A] mb-4">{title}</h3>
      <div className="grid grid-cols-6 gap-3 items-end h-36 pt-2">
        {months.map((m, idx) => {
          const pct = Math.max(6, Math.round((m.count / maxVal) * 100));
          const isLatest = idx === months.length - 1;
          return (
            <div key={m.label} className="flex flex-col items-center justify-end h-full gap-1.5">
              <span className="font-mono-tabular text-[11px] font-semibold text-[#0F172A]">{m.count}</span>
              <div className="w-full max-w-[36px] flex-1 flex items-end bg-[#F1F5F9] rounded-t-md overflow-hidden">
                <div
                  className={`w-full rounded-t-md transition-all ${
                    isLatest ? 'bg-[#0B1F3A]' : 'bg-[#0891B2]'
                  }`}
                  style={{ height: `${m.count === 0 ? 4 : pct}%` }}
                />
              </div>
              <span className="font-mono-tabular text-[10px] text-[#64748B]">{m.label}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function DepartmentComparisonChart({
  title,
  items,
  emptyLabel,
}: {
  title: string;
  items: Array<{ name: string; count: number }>;
  emptyLabel: string;
}) {
  const maxVal = Math.max(1, ...(items.length ? items.map((i) => i.count) : [1]));
  return (
    <div className="bg-white border border-[#E2E8F0] rounded-xl p-5">
      <h3 className="text-[13px] font-bold text-[#0F172A] mb-4">{title}</h3>
      {items.length === 0 ? (
        <p className="text-xs text-[#64748B]">{emptyLabel}</p>
      ) : (
        <div className="space-y-3">
          {items.slice(0, 6).map((item, idx) => (
            <div key={item.name} className="text-xs">
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="truncate font-medium text-[#334155]">{item.name}</span>
                <span className="font-mono-tabular font-semibold text-[#0B1F3A] shrink-0">{item.count}</span>
              </div>
              <div className="h-2 bg-[#F1F5F9] rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${
                    idx === 0 ? 'bg-[#0B1F3A]' : 'bg-[#0891B2]'
                  }`}
                  style={{ width: `${Math.max(item.count > 0 ? 4 : 0, Math.round((item.count / maxVal) * 100))}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function PriorityBreakdownWidget({
  title,
  counts,
  lang,
}: {
  title: string;
  counts: Record<PriorityLevel, number>;
  lang: Language;
}) {
  const rows: Array<{ key: PriorityLevel; barColor: string; textCol: string }> = [
    { key: 'urgent', barColor: 'bg-[#DC2626]', textCol: 'text-[#B91C1C]' },
    { key: 'high', barColor: 'bg-[#D97706]', textCol: 'text-[#B45309]' },
    { key: 'normal', barColor: 'bg-[#0891B2]', textCol: 'text-[#0E7490]' },
    { key: 'low', barColor: 'bg-[#64748B]', textCol: 'text-[#475569]' },
  ];
  const total = Math.max(1, rows.reduce((acc, r) => acc + (counts[r.key] || 0), 0));
  return (
    <div className="bg-white border border-[#E2E8F0] rounded-xl p-5">
      <h3 className="text-[13px] font-bold text-[#0F172A] mb-4">{title}</h3>
      <div className="space-y-3 text-xs">
        {rows.map((r) => {
          const val = counts[r.key] || 0;
          const pct = Math.round((val / total) * 100);
          return (
            <div key={r.key}>
              <div className="flex items-center justify-between mb-1">
                <span className={`text-[12px] font-semibold ${r.textCol}`}>
                  {PRIORITY_LABELS[lang][r.key]}
                </span>
                <span className="font-mono-tabular font-semibold text-[#0F172A]">
                  {val} · {pct}%
                </span>
              </div>
              <div className="h-2 bg-[#F1F5F9] rounded-full overflow-hidden">
                <div className={`h-full ${r.barColor} rounded-full transition-all`} style={{ width: `${pct}%` }} />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

interface AnalyticsMetricsPayload {
  totalTickets: number;
  slaCompliancePct: number;
  avgResolutionHours: number;
  autoRoutedPct: number;
  escalatedCount: number;
  topDepartments: Array<{ name: string; count: number }>;
  weeklyCounts: Array<{ label: string; count: number }>;
  overdueCount: number;
}

export function AISummaryCard({
  lang,
  metrics,
  onShowOverdue,
  onOpenReports,
}: {
  lang: Language;
  metrics: AnalyticsMetricsPayload;
  onShowOverdue: () => void;
  onOpenReports: () => void;
}) {
  const defaultQuestion =
    lang === 'az'
      ? 'Bu həftə nə dəyişib?'
      : lang === 'ru'
      ? 'Что изменилось на этой неделе?'
      : 'What changed this week?';

  const buildGroundedSummary = () => {
    const busiest = metrics.topDepartments[0];
    if (lang === 'en') {
      return `${metrics.totalTickets} requests recorded overall (${metrics.slaCompliancePct}% within SLA, ${metrics.escalatedCount} escalated).${
        busiest ? ` Highest load is on ${busiest.name} (${busiest.count} requests).` : ''
      }`;
    }
    if (lang === 'ru') {
      return `Всего ${metrics.totalTickets} обращений (${metrics.slaCompliancePct}% в срок SLA, ${metrics.escalatedCount} эскалировано).${
        busiest ? ` Наибольшая нагрузка: ${busiest.name} (${busiest.count}).` : ''
      }`;
    }
    return `Cəmi ${metrics.totalTickets} müraciət üzrə SLA-ya uyğunluq ${metrics.slaCompliancePct}%, eskalasiya ${metrics.escalatedCount} təşkil edir.${
      busiest ? ` Ən yüksək yük ${busiest.name} şöbəsindədir (${busiest.count} müraciət).` : ''
    }`;
  };

  const [entries, setEntries] = useState<Array<{ id: string; role: 'user' | 'assistant'; text: string; source?: string }>>([
    { id: 'q1', role: 'user', text: defaultQuestion },
    {
      id: 'a1',
      role: 'assistant',
      text: buildGroundedSummary(),
      source:
        lang === 'en'
          ? 'Source: live analytics, last 8 weeks'
          : lang === 'ru'
          ? 'Источник: аналитика, 8 недель'
          : 'Mənbə: analitika, son 8 həftə',
    },
  ]);
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);
  const busyLockRef = useRef(false);

  useEffect(() => {
    setEntries([
      { id: 'q1', role: 'user', text: defaultQuestion },
      {
        id: 'a1',
        role: 'assistant',
        text: buildGroundedSummary(),
        source:
          lang === 'en'
            ? 'Source: live analytics, last 8 weeks'
            : lang === 'ru'
            ? 'Источник: аналитика, 8 недель'
            : 'Mənbə: analitika, son 8 həftə',
      },
    ]);
  }, [metrics.totalTickets, metrics.slaCompliancePct, metrics.escalatedCount, lang]);

  const askAnalytics = async (promptText?: string) => {
    const q = (promptText ?? question).trim();
    if (!q || busy || busyLockRef.current) return;
    const lastEntry = entries[entries.length - 1];
    const lastUser = [...entries].reverse().find((e) => e.role === 'user');
    if (lastUser && lastUser.text.trim().toLowerCase() === q.toLowerCase() && lastEntry?.role === 'assistant') {
      return;
    }

    busyLockRef.current = true;
    setEntries((prev) => [...prev, { id: makeId('u'), role: 'user', text: q }]);
    if (!promptText) setQuestion('');
    setBusy(true);
    try {
      const idToken = await auth.currentUser?.getIdToken();
      const res = await fetch('/api/ai/analytics-summary', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken || ''}`,
        },
        body: JSON.stringify({ question: q, language: lang, metrics }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (res.status === 429 || data.code === 'RATE_LIMIT_EXCEEDED') {
          throw new Error(t(lang, 'aiRateLimitError'));
        }
        throw new Error(data.error || 'Analytics assistant error');
      }
      setEntries((prev) => [
        ...prev,
        {
          id: makeId('a'),
          role: 'assistant',
          text: data.reply || buildGroundedSummary(),
          source: data.sourceLabel,
        },
      ]);
    } catch (err) {
      setEntries((prev) => [
        ...prev,
        { id: makeId('err'), role: 'assistant', text: err instanceof Error ? err.message : 'Unable to summarize.' },
      ]);
    } finally {
      busyLockRef.current = false;
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col h-full bg-white border-l border-[#E2E8F0]">
      <div className="px-4 py-3.5 border-b border-[#E2E8F0]">
        <div className="text-[14px] font-bold text-[#0F172A]">{t(lang, 'aiSummaryTitle')}</div>
        <p className="text-[11px] text-[#64748B] mt-0.5">{t(lang, 'aiSummarySub')}</p>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3">
        {entries.map((entry) =>
          entry.role === 'user' ? (
            <div key={entry.id} className="flex justify-end">
              <div className="max-w-[85%] px-3.5 py-2.5 rounded-2xl bg-[#0B1F3A] text-white text-[13px]">
                {entry.text}
              </div>
            </div>
          ) : (
            <div key={entry.id} className="flex justify-start">
              <div className="max-w-[92%] px-3.5 py-3 rounded-2xl bg-[#F4F7FA] border border-[#E2E8F0] text-[#0F172A] text-[13px] leading-relaxed space-y-1.5">
                <div className="whitespace-pre-wrap">{entry.text}</div>
                {entry.source && <div className="text-[11px] text-[#64748B]">{entry.source}</div>}
              </div>
            </div>
          )
        )}
        {busy && <div className="text-xs text-[#64748B]">...</div>}
      </div>

      <div className="px-4 py-2 flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={onOpenReports}
          className="px-3 py-1 rounded-lg bg-[#ECFEFF] border border-[#CFFAFE] hover:bg-[#CFFAFE] text-[#0E7490] text-[12px] font-medium transition-colors"
        >
          {t(lang, 'weeklyReportBtn')}
        </button>
        <button
          type="button"
          onClick={onShowOverdue}
          className="px-3 py-1 rounded-lg bg-[#ECFEFF] border border-[#CFFAFE] hover:bg-[#CFFAFE] text-[#0E7490] text-[12px] font-medium transition-colors"
        >
          {t(lang, 'showOverdueBtn')}
        </button>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void askAnalytics();
        }}
        className="px-4 py-3 border-t border-[#E2E8F0] flex items-center gap-2"
      >
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder={t(lang, 'askMetricsPlaceholder')}
          className="flex-1 px-3 py-2 text-[13px] bg-white border border-[#E2E8F0] rounded-lg focus:outline-none focus:border-[#0891B2]"
        />
        <button
          type="submit"
          disabled={busy || !question.trim()}
          className="px-4 py-2 rounded-lg bg-[#0E7490] hover:bg-[#0891B2] text-white text-[13px] font-semibold disabled:opacity-50 transition-colors"
        >
          {t(lang, 'askBtn')}
        </button>
      </form>
    </div>
  );
}

export function LeadershipTicketAssistCard({
  tickets,
  selectedTicket,
  onSelectTicketId,
  lang,
  onSendSuggestedReply,
  onFindSimilar,
}: {
  tickets: Ticket[];
  selectedTicket: Ticket | null;
  onSelectTicketId: (id: string) => void;
  lang: Language;
  onSendSuggestedReply: (ticket: Ticket, body: string) => Promise<void>;
  onFindSimilar: (query: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draftReply, setDraftReply] = useState('');
  const [similarInput, setSimilarInput] = useState('');
  const [sending, setSending] = useState(false);
  const [sentNotice, setSentNotice] = useState('');

  useEffect(() => {
    if (!selectedTicket) {
      setDraftReply('');
      return;
    }
    const defaultDraft =
      lang === 'en'
        ? `Hello ${selectedTicket.studentName}, your request (${selectedTicket.ticketNumber}) is being processed by ${
            selectedTicket.departmentName || 'the responsible department'
          } within ${selectedTicket.slaTargetHours} hours.`
        : lang === 'ru'
        ? `Здравствуйте, ${selectedTicket.studentName}. Ваше обращение (${selectedTicket.ticketNumber}) принято в работу отделом ${
            selectedTicket.departmentName || ''
          } со сроком ${selectedTicket.slaTargetHours} ч.`
        : `Salam ${selectedTicket.studentName}, ${selectedTicket.ticketNumber} nömrəli müraciətiniz ${
            selectedTicket.departmentName || 'məsul şöbə'
          } tərəfindən icra edilir və ${selectedTicket.slaTargetHours} saat ərzində cavablandırılacaq.`;
    setDraftReply(defaultDraft);
    setEditing(false);
    setSentNotice('');
  }, [selectedTicket?.id, lang]);

  if (!selectedTicket) {
    return (
      <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 text-xs text-[#64748B]">
        {t(lang, 'emptyRequests')}
      </div>
    );
  }

  const handleSend = async () => {
    if (!draftReply.trim() || sending) return;
    setSending(true);
    setSentNotice('');
    try {
      await onSendSuggestedReply(selectedTicket, draftReply);
      setSentNotice(t(lang, 'sendReply') + ' ✓');
      setEditing(false);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-3.5 max-w-md">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-[14px] font-bold text-[#0F172A]">
            {t(lang, 'aiAssistantCardPrefix')} {selectedTicket.ticketNumber}
          </h3>
          {(typeof selectedTicket.aiConfidence === 'number' ||
            (selectedTicket.detectedKeywords && selectedTicket.detectedKeywords.length > 0)) && (
            <p className="text-[11px] text-[#64748B] mt-0.5">
              {typeof selectedTicket.aiConfidence === 'number'
                ? `${t(lang, 'confidencePrefix')} ${selectedTicket.aiConfidence}%. `
                : ''}
              {selectedTicket.detectedKeywords?.length
                ? `${t(lang, 'whyDeptPrefix')} ${selectedTicket.detectedKeywords.join(', ')}`
                : ''}
            </p>
          )}
        </div>
        {tickets.length > 1 && (
          <select
            aria-label="Select ticket"
            value={selectedTicket.id}
            onChange={(e) => onSelectTicketId(e.target.value)}
            className="px-2 py-1 text-[11px] border border-[#E2E8F0] rounded-md bg-white text-[#0F172A] max-w-[130px]"
          >
            {tickets.slice(0, 15).map((tk) => (
              <option key={tk.id} value={tk.id}>{tk.ticketNumber}</option>
            ))}
          </select>
        )}
      </div>

      <div className="space-y-1">
        <div className="text-[12px] font-bold text-[#0F172A]">{t(lang, 'shortSummaryTitle')}</div>
        <p className="text-[13px] text-[#334155] leading-snug">
          {selectedTicket.title} — {selectedTicket.description.slice(0, 140)}
        </p>
      </div>

      <div className="p-3 rounded-xl bg-[#F4F7FA] border border-[#E2E8F0] space-y-1.5">
        <div className="text-[12px] font-bold text-[#0F172A]">{t(lang, 'suggestedReplyTitle')}</div>
        {editing ? (
          <textarea
            rows={3}
            value={draftReply}
            onChange={(e) => setDraftReply(e.target.value)}
            className="w-full p-2 text-[12px] bg-white border border-[#E2E8F0] rounded-lg focus:outline-none focus:border-[#0891B2]"
          />
        ) : (
          <p className="text-[13px] text-[#334155] leading-relaxed">{draftReply}</p>
        )}
      </div>

      {sentNotice && <div className="text-xs font-medium text-[#0F766E]">{sentNotice}</div>}

      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={sending}
          onClick={() => void handleSend()}
          className="px-4 py-2 rounded-lg bg-[#0B1F3A] hover:bg-[#102A4C] text-white text-[13px] font-semibold transition-colors disabled:opacity-50"
        >
          {t(lang, 'sendBtn')}
        </button>
        <button
          type="button"
          onClick={() => setEditing((v) => !v)}
          className="px-4 py-2 rounded-lg bg-white border border-[#E2E8F0] hover:bg-[#F8FAFC] text-[#0F172A] text-[13px] font-medium transition-colors"
        >
          {t(lang, 'editBtn')}
        </button>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          onFindSimilar(similarInput || selectedTicket.title);
        }}
        className="pt-2 border-t border-[#E2E8F0] flex items-center gap-2"
      >
        <input
          type="text"
          value={similarInput}
          onChange={(e) => setSimilarInput(e.target.value)}
          placeholder={t(lang, 'showSimilarPlaceholder')}
          className="flex-1 px-3 py-1.5 text-[12px] bg-white border border-[#E2E8F0] rounded-lg focus:outline-none focus:border-[#0891B2]"
        />
        <button
          type="submit"
          className="px-3.5 py-1.5 rounded-lg bg-[#0E7490] hover:bg-[#0891B2] text-white text-[12px] font-semibold transition-colors"
        >
          {t(lang, 'askBtn')}
        </button>
      </form>
    </div>
  );
}
