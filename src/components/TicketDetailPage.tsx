import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bot,
  CheckCircle2,
  Clock,
  Download,
  Lock,
  MessageSquare,
  Paperclip,
  Send,
  Star,
} from 'lucide-react';
import { auth } from '../firebase';
import { getCatName, getDeptName, PRIORITY_LABELS, STATUS_LABELS, t } from '../i18n/translations';
import {
  addTicketMessage,
  createTicketAttachmentRecord,
  fetchTicketDetail,
  formatDateTime,
  formatDurationShort,
  getRemainingSlaInfo,
  getSlaHealth,
  linkUploadedAttachments,
  logAiSuggestion,
  submitTicketRating,
  subscribeToTicketMessages,
  updateTicketWorkflow,
} from '../services/firestoreService';
import type {
  Category,
  Department,
  EmployeeRecord,
  FaqArticle,
  Language,
  PriorityLevel,
  ResponseTemplate,
  Ticket,
  TicketAttachment,
  TicketHistory,
  TicketMessage,
  TicketStatus,
  UserProfile,
} from '../types';
import { RequestProgress } from './design-system/RequestWidgets';
import { ConfirmModal, PriorityText, StatusIndicator } from './StatusUi';

interface TicketDetailPageProps {
  ticketId: string;
  currentUser: UserProfile;
  departments: Department[];
  categories: Category[];
  employees: EmployeeRecord[];
  faqs: FaqArticle[];
  recentTickets: Ticket[];
  templates?: ResponseTemplate[];
  enableAiDrafts?: boolean;
  lang: Language;
  onBack: () => void;
  onUpdated: () => void;
  onOpenChat?: (ticketId: string) => void;
  onSelectTicket?: (ticketId: string) => void;
}

const TIMELINE_STAGES: Array<{ key: TicketStatus; labelKey: string }> = [
  { key: 'submitted', labelKey: 'stageCreated' },
  { key: 'received', labelKey: 'stageReceived' },
  { key: 'forwarded', labelKey: 'stageRouted' },
  { key: 'in_progress', labelKey: 'stageInProgress' },
  { key: 'additional_info_required', labelKey: 'stageInfoReq' },
  { key: 'answered', labelKey: 'stageAnswered' },
  { key: 'resolved', labelKey: 'stageResolved' },
];

export function TicketDetailPage({
  ticketId,
  currentUser,
  departments,
  categories,
  employees,
  faqs,
  recentTickets,
  templates = [],
  enableAiDrafts = true,
  lang,
  onBack,
  onUpdated,
  onOpenChat,
  onSelectTicket,
}: TicketDetailPageProps) {
  const [loading, setLoading] = useState(true);
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [messages, setMessages] = useState<TicketMessage[]>([]);
  const [attachments, setAttachments] = useState<TicketAttachment[]>([]);
  const [history, setHistory] = useState<TicketHistory[]>([]);

  const [replyText, setReplyText] = useState('');
  const [isInternalNote, setIsInternalNote] = useState(false);
  const [requestMoreInfo, setRequestMoreInfo] = useState(false);
  const [sendingMsg, setSendingMsg] = useState(false);

  // Staff workflow controls
  const [nextStatus, setNextStatus] = useState<TicketStatus>('in_progress');
  const [nextPriority, setNextPriority] = useState<PriorityLevel>('normal');
  const [forwardDeptId, setForwardDeptId] = useState('');
  const [assignEmpUid, setAssignEmpUid] = useState('');
  const [statusNote, setStatusNote] = useState('');
  const [confirmResolveOpen, setConfirmResolveOpen] = useState(false);

  // Employee AI assistant
  const [aiBusy, setAiBusy] = useState(false);
  const [aiResult, setAiResult] = useState<{ mode: string; output: string } | null>(null);
  const aiLockRef = useRef(false);
  const aiActionCacheRef = useRef<Map<string, { mode: string; output: string }>>(new Map());

  // Rating state
  const [ratingScore, setRatingScore] = useState(5);
  const [ratingComment, setRatingComment] = useState('');
  const [ratingSubmitting, setRatingSubmitting] = useState(false);

  const [errorMsg, setErrorMsg] = useState('');

  const includeInternal = currentUser.role !== 'student';

  const loadAll = async () => {
    setLoading(true);
    try {
      const data = await fetchTicketDetail(ticketId, includeInternal);
      setTicket(data.ticket);
      setMessages(data.messages);
      setAttachments(data.attachments);
      setHistory(data.history);
      if (data.ticket) {
        setNextStatus(data.ticket.status);
        setNextPriority(data.ticket.priority);
        setForwardDeptId(data.ticket.departmentId);
        setAssignEmpUid(data.ticket.assignedEmployeeUid || '');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load request.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
    const unsub = subscribeToTicketMessages(ticketId, includeInternal, setMessages, (err) => {
      if (err instanceof Error) setErrorMsg(err.message);
    });
    return () => unsub();
  }, [ticketId, includeInternal]);

  const similarTickets = useMemo(() => {
    if (!ticket) return [];
    const tokens = `${ticket.title} ${ticket.description}`
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w.length >= 4);
    if (!tokens.length) return [];
    return recentTickets
      .filter((r) => r.id !== ticket.id)
      .map((r) => {
        const hay = `${r.title} ${r.description}`.toLowerCase();
        const overlap = tokens.filter((tok) => hay.includes(tok)).length;
        const sameCat = r.categoryId === ticket.categoryId ? 1 : 0;
        return { ticket: r, score: overlap + sameCat };
      })
      .filter((x) => x.score >= 2)
      .sort((a, b) => b.score - a.score)
      .slice(0, 4)
      .map((x) => x.ticket);
  }, [ticket, recentTickets]);

  const handleDownloadAttachment = async (att: TicketAttachment) => {
    if (!ticket) return;
    try {
      const idToken = await auth.currentUser?.getIdToken();
      const res = await fetch(
        `/api/attachments/${encodeURIComponent(att.fileId)}?ticketId=${encodeURIComponent(ticket.id)}`,
        {
          headers: { Authorization: `Bearer ${idToken || ''}` },
        }
      );
      if (!res.ok) {
        throw new Error('Unable to download attachment.');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = att.fileName;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Download failed');
    }
  };

  const handleUploadResponseAttachment = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!ticket) return;
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    try {
      const idToken = await auth.currentUser?.getIdToken();
      const fd = new FormData();
      fd.append('ticketId', ticket.id);
      fd.append('file', file);
      const res = await fetch('/api/attachments', {
        method: 'POST',
        headers: { Authorization: `Bearer ${idToken || ''}` },
        body: fd,
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Upload failed');

      await createTicketAttachmentRecord({
        ticketId: ticket.id,
        actor: currentUser,
        fileName: json.fileName,
        mimeType: json.mimeType,
        sizeBytes: json.sizeBytes,
        fileId: json.fileId,
      });
      await linkUploadedAttachments(ticket.id, [json.fileId]);
      await loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Attachment upload failed');
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ticket || !replyText.trim()) return;
    setSendingMsg(true);
    setErrorMsg('');
    try {
      const isStaff = currentUser.role === 'employee' || currentUser.role === 'admin';
      const messageType = !isStaff
        ? 'student_reply'
        : isInternalNote
        ? 'internal_note'
        : requestMoreInfo
        ? 'info_request'
        : 'employee_response';

      await addTicketMessage({
        ticket,
        sender: currentUser,
        body: replyText,
        messageType,
        isInternal: isStaff && isInternalNote,
      });

      if (isStaff && requestMoreInfo && ticket.status !== 'additional_info_required') {
        await updateTicketWorkflow({
          ticket,
          actor: currentUser,
          nextStatus: 'additional_info_required',
          note: 'Requested additional information from student',
        });
      }

      setReplyText('');
      setIsInternalNote(false);
      setRequestMoreInfo(false);
      await loadAll();
      onUpdated();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to send message');
    } finally {
      setSendingMsg(false);
    }
  };

  const applyWorkflowUpdate = async () => {
    if (!ticket) return;
    setErrorMsg('');
    try {
      const empObj = assignEmpUid ? employees.find((e) => e.uid === assignEmpUid) : null;
      const empTargetDept =
        empObj && empObj.departmentId && empObj.departmentId !== ticket.departmentId
          ? departments.find((d) => d.id === empObj.departmentId)
          : undefined;
      const forwardDept =
        forwardDeptId && forwardDeptId !== ticket.departmentId
          ? departments.find((d) => d.id === forwardDeptId)
          : empTargetDept;

      const validEmpForTargetDept =
        empObj && (!forwardDept || empObj.departmentId === forwardDept.id) ? empObj : null;
      const effectiveStatus = forwardDept && nextStatus === ticket.status ? 'forwarded' : nextStatus;

      await updateTicketWorkflow({
        ticket,
        actor: currentUser,
        nextStatus: effectiveStatus,
        nextPriority,
        forwardDepartment: forwardDept,
        assignEmployee: validEmpForTargetDept
          ? { uid: validEmpForTargetDept.uid, fullName: validEmpForTargetDept.fullName }
          : null,
        note:
          statusNote.trim() ||
          (validEmpForTargetDept && validEmpForTargetDept.uid !== ticket.assignedEmployeeUid
            ? `Yönləndirildi / təyin edildi: ${validEmpForTargetDept.fullName}`
            : ''),
      });
      setStatusNote('');
      await loadAll();
      onUpdated();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update workflow');
    }
  };

  const runEmployeeAi = async (action: 'summarize' | 'draft_response' | 'missing_info' | 'check_duplicates') => {
    if (!ticket || aiBusy || aiLockRef.current) return;
    const cacheKey = `${ticket.id}::${action}::${lang}`;
    const cached = aiActionCacheRef.current.get(cacheKey);
    if (cached) {
      setAiResult(cached);
      return;
    }

    aiLockRef.current = true;
    setAiBusy(true);
    setErrorMsg('');
    try {
      const idToken = await auth.currentUser?.getIdToken();
      const res = await fetch('/api/ai/employee-assistant', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken || ''}`,
        },
        body: JSON.stringify({
          action,
          language: lang,
          ticket,
          faqs: faqs.filter((f) => f.isPublished),
          recentTitles: recentTickets.map((r) => ({ id: r.id, ticketNumber: r.ticketNumber, title: r.title })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (res.status === 429 || data.code === 'RATE_LIMIT_EXCEEDED') {
          throw new Error(t(lang, 'aiRateLimitError'));
        }
        throw new Error(data.error || 'AI assist error');
      }
      const output = data.output || '';
      const resultObj = { mode: data.mode, output };
      aiActionCacheRef.current.set(cacheKey, resultObj);
      setAiResult(resultObj);
      void logAiSuggestion({
        userUid: currentUser.uid,
        ticketId: ticket.id,
        suggestionType: action === 'draft_response' ? 'draft' : 'summary',
        inputExcerpt: ticket.title,
        outputText: output,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'AI assist failed');
    } finally {
      aiLockRef.current = false;
      setAiBusy(false);
    }
  };

  const handleRatingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ticket) return;
    setRatingSubmitting(true);
    setErrorMsg('');
    try {
      await submitTicketRating({
        ticket,
        studentUid: currentUser.uid,
        score: ratingScore,
        comment: ratingComment,
      });
      await loadAll();
      onUpdated();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to submit rating');
    } finally {
      setRatingSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="bg-white border border-[#E2E8F0] rounded-xl p-8 text-center text-sm text-[#64748B]">
        {t(lang, 'loadingText')}
      </div>
    );
  }

  if (!ticket) {
    return (
      <div className="bg-white border border-[#E2E8F0] rounded-xl p-8 text-center">
        <p className="text-sm text-[#64748B] mb-4">Request not found or access denied.</p>
        <button type="button" onClick={onBack} className="px-4 py-2 text-xs font-semibold text-white bg-[#0B1F3A] rounded-lg">
          {t(lang, 'backToList')}
        </button>
      </div>
    );
  }

  const isStaff = currentUser.role === 'employee' || currentUser.role === 'admin';
  const isLockedForEmployee = currentUser.role === 'employee' && (ticket.status === 'resolved' || ticket.status === 'rejected');
  const slaHealth = getSlaHealth(ticket);
  const slaInfo = getRemainingSlaInfo(ticket, lang);
  const catObj = categories.find((c) => c.id === ticket.categoryId);
  const deptObj = departments.find((d) => d.id === ticket.departmentId);

  const visitedStatuses = new Set<string>(history.map((h) => h.newStatus));
  visitedStatuses.add(ticket.status);
  const isRejected = ticket.status === 'rejected';
  const stageOrder: TicketStatus[] = [
    'submitted',
    'received',
    'forwarded',
    'in_progress',
    'additional_info_required',
    'answered',
    'resolved',
  ];
  const currentStageIdx = isRejected ? -1 : stageOrder.indexOf(ticket.status);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[#64748B] hover:text-[#0F172A]"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{t(lang, 'backToList')}</span>
        </button>

        <div className="flex items-center gap-3">
          {onOpenChat && (
            <button
              type="button"
              onClick={() => onOpenChat(ticket.id)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#0E7490] hover:bg-[#0891B2] text-white text-xs font-semibold transition-colors"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>{t(lang, 'openLiveChatBtn')}</span>
            </button>
          )}
          <span className="font-mono-tabular text-xs font-semibold text-[#64748B]">
            {ticket.ticketNumber} {ticket.isDemo ? `· ${t(lang, 'demoBadge')}` : ''}
          </span>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-[#FEF2F2] text-xs text-[#B91C1C]">
          {errorMsg}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Request Details, Visual Progress, Attachments & Conversation */}
        <div className="lg:col-span-8 space-y-5">
          <div className="bg-white border border-[#E2E8F0] rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <StatusIndicator status={ticket.status} lang={lang} />
                <PriorityText priority={ticket.priority} lang={lang} />
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium ${
                    slaHealth === 'overdue'
                      ? 'bg-[#FEF2F2] text-[#B91C1C]'
                      : slaHealth === 'warning'
                      ? 'bg-[#FEF3C7] text-[#B45309]'
                      : slaHealth === 'resolved'
                      ? 'bg-[#ECFDF5] text-[#0F766E]'
                      : 'bg-[#ECFEFF] text-[#0E7490]'
                  }`}
                >
                  <Clock className="w-3 h-3" />
                  <span>
                    {slaHealth === 'overdue'
                      ? t(lang, 'slaOverdueLabel')
                      : slaHealth === 'warning'
                      ? t(lang, 'slaWarningLabel')
                      : slaHealth === 'resolved'
                      ? STATUS_LABELS[lang][ticket.status]
                      : t(lang, 'slaOnTrackLabel')}
                  </span>
                </span>
              </div>
              <RequestProgress status={ticket.status} lang={lang} />
            </div>

            <h1 className="text-[20px] font-bold text-[#0F172A]">{ticket.title}</h1>
            <p className="text-[14px] text-[#0F172A] whitespace-pre-wrap leading-relaxed">
              {ticket.description}
            </p>

            {ticket.additionalFields && Object.keys(ticket.additionalFields).length > 0 && (
              <div className="p-3.5 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                {Object.entries(ticket.additionalFields).map(([k, v]) => {
                  const labels: Record<string, { az: string; en: string; ru: string }> = {
                    faculty: { az: 'Fakültə', en: 'Faculty', ru: 'Факультет' },
                    specialization: { az: 'İxtisas', en: 'Specialization', ru: 'Специальность' },
                    group: { az: 'Qrup', en: 'Group', ru: 'Группа' },
                    subject: { az: 'Fənnin adı', en: 'Course / Subject', ru: 'Предмет' },
                    examDate: { az: 'İmtahan tarixi', en: 'Exam date', ru: 'Дата экзамена' },
                    teacherName: { az: 'Müəllimin adı', en: 'Instructor', ru: 'Преподаватель' },
                    gradeExplanation: { az: 'Qiymətləndirmə izahı', en: 'Grading note', ru: 'Пояснение по оценке' },
                    semester: { az: 'Semestr', en: 'Semester', ru: 'Семестр' },
                    certificateType: { az: 'Arayış / sənəd növü', en: 'Document type', ru: 'Тип документа' },
                    deliveryPurpose: { az: 'Təqdim olunacaq qurum', en: 'Target institution', ru: 'Место предъявления' },
                    building: { az: 'Korpus / bina', en: 'Building', ru: 'Корпус' },
                    roomNumber: { az: 'Otaq nömrəsi', en: 'Room number', ru: 'Комната' },
                    systemName: { az: 'Sistem / portal', en: 'System / Portal', ru: 'Система / портал' },
                    deviceInfo: { az: 'Cihaz / brauzer', en: 'Device / Browser', ru: 'Устройство / браузер' },
                  };
                  const lbl = labels[k]?.[lang] || k;
                  return (
                    <div key={k} className={k === 'gradeExplanation' ? 'sm:col-span-2' : ''}>
                      <span className="text-[#64748B]">{lbl}: </span>
                      <span className="font-medium text-[#0F172A]">{v}</span>
                    </div>
                  );
                })}
              </div>
            )}

            {ticket.isConfidential && (
              <div className="inline-flex items-center gap-1.5 text-xs text-[#64748B]">
                <Lock className="w-3.5 h-3.5" />
                <span>{t(lang, 'confidentialLabel')}</span>
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4 pt-4 border-t border-[#E2E8F0] text-xs">
              <div>
                <p className="text-[#64748B] mb-0.5">{t(lang, 'category')}</p>
                <p className="font-medium text-[#0F172A]">
                  {catObj ? getCatName(catObj, lang) : ticket.categoryName}
                </p>
              </div>
              <div>
                <p className="text-[#64748B] mb-0.5">{t(lang, 'department')}</p>
                <p className="font-medium text-[#0F172A]">
                  {deptObj ? getDeptName(deptObj, lang) : ticket.departmentName}
                </p>
              </div>
              <div>
                <p className="text-[#64748B] mb-0.5">{t(lang, 'submittedDate')}</p>
                <p className="font-mono-tabular text-[#0F172A]">{formatDateTime(ticket.createdAt, lang)}</p>
              </div>
              <div>
                <p className="text-[#64748B] mb-0.5">{t(lang, 'responseTargetLabel')}</p>
                <p className="font-mono-tabular text-[#0F172A]">
                  {formatDurationShort(ticket.slaTargetHours * 3600000, lang)} ({formatDateTime(ticket.slaDeadlineAt, lang)})
                </p>
              </div>
              <div>
                <p className="text-[#64748B] mb-0.5">
                  {slaInfo.isResolved ? t(lang, 'actualResolutionLabel') : t(lang, 'remainingTimeLabel')}
                </p>
                <p
                  className={`font-mono-tabular font-semibold ${
                    slaInfo.isOverdue
                      ? 'text-[#B91C1C]'
                      : slaInfo.isWarning
                      ? 'text-[#B45309]'
                      : slaInfo.isResolved
                      ? 'text-[#0F766E]'
                      : 'text-[#0F172A]'
                  }`}
                >
                  {slaInfo.isResolved ? slaInfo.resolutionDurationLabel || '—' : slaInfo.label}
                </p>
              </div>
            </div>
          </div>

          {/* 7-Stage Visual Progress Timeline */}
          <div className="bg-white border border-[#E2E8F0] rounded-xl p-5">
            <h2 className="text-sm font-bold text-[#0F172A] mb-4">{t(lang, 'visualProgressTitle')}</h2>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
              {TIMELINE_STAGES.map((stage, idx) => {
                const reached =
                  !isRejected &&
                  (visitedStatuses.has(stage.key) || (currentStageIdx >= 0 && idx <= currentStageIdx));
                const isCurrent = ticket.status === stage.key;
                const histEntry = [...history].reverse().find((h) => h.newStatus === stage.key);
                return (
                  <div
                    key={stage.key}
                    className={`p-2.5 rounded-lg border text-[11px] flex flex-col justify-between gap-1 ${
                      isCurrent
                        ? 'border-[#0E7490] bg-[#ECFEFF]/70 text-[#0B1F3A]'
                        : reached
                        ? 'border-[#ECFDF5] bg-[#ECFDF5]/45 text-[#0F766E]'
                        : 'border-[#E2E8F0] bg-[#F8FAFC]/50 text-[#64748B]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-mono-tabular font-bold">{idx + 1}</span>
                      <CheckCircle2
                        className={`w-3.5 h-3.5 ${
                          isCurrent ? 'text-[#0E7490]' : reached ? 'text-[#0F766E]' : 'text-[#CBD5E1]'
                        }`}
                      />
                    </div>
                    <div className="font-semibold leading-tight">{t(lang, stage.labelKey)}</div>
                    {histEntry && (
                      <div className="font-mono-tabular text-[10px] opacity-80 truncate">
                        {formatDateTime(histEntry.createdAt, lang)}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            {isRejected && (
              <div className="mt-3 px-3 py-2 rounded-lg bg-[#FEF2F2] text-[#B91C1C] text-xs font-semibold">
                {t(lang, 'stageRejected')}
              </div>
            )}
          </div>

          {/* Attachments */}
          <div className="bg-white border border-[#E2E8F0] rounded-xl p-5">
            <div className="flex items-center justify-between gap-4 mb-3.5">
              <h2 className="text-sm font-bold text-[#0F172A]">{t(lang, 'attachmentsSection')}</h2>
              <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0E7490] cursor-pointer hover:underline">
                <Paperclip className="w-3.5 h-3.5" />
                <span>{t(lang, 'attachFileBtn')}</span>
                <input
                  type="file"
                  accept=".pdf,.docx,.jpg,.jpeg,.png"
                  onChange={handleUploadResponseAttachment}
                  className="hidden"
                />
              </label>
            </div>
            {attachments.length === 0 ? (
              <p className="text-xs text-[#64748B]">No files attached.</p>
            ) : (
              <div className="space-y-2">
                {attachments.map((att) => (
                  <div
                    key={att.id}
                    className="flex items-center justify-between px-3.5 py-2.5 rounded-lg border border-[#E2E8F0] text-xs"
                  >
                    <div className="truncate">
                      <span className="font-medium text-[#0F172A]">{att.fileName}</span>
                      <span className="text-[#64748B] ml-2 font-mono-tabular">
                        {Math.ceil(att.sizeBytes / 1024)} KB · {att.uploaderName}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDownloadAttachment(att)}
                      className="inline-flex items-center gap-1 text-[#0E7490] font-semibold hover:underline shrink-0 ml-3"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Conversation Thread */}
          <div className="bg-white border border-[#E2E8F0] rounded-xl p-5">
            <div className="flex items-center justify-between gap-3 mb-4">
              <h2 className="text-sm font-bold text-[#0F172A]">{t(lang, 'conversationThread')}</h2>
              {onOpenChat && (
                <button
                  type="button"
                  onClick={() => onOpenChat(ticket.id)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0E7490] hover:underline"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>{t(lang, 'openLiveChatBtn')}</span>
                </button>
              )}
            </div>

            <div className="space-y-3 mb-5">
              {messages.length === 0 ? (
                <p className="text-xs text-[#64748B]">No messages yet.</p>
              ) : (
                messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`p-3.5 rounded-xl text-[13px] ${
                      msg.isInternal
                        ? 'bg-[#FEF3C7]/60 border border-[#FEF3C7] text-[#0F172A]'
                        : msg.senderRole === 'student'
                        ? 'bg-[#0B1F3A] text-white'
                        : 'bg-[#F1F5F9] text-[#0F172A]'
                    }`}
                  >
                    <div
                      className={`flex items-center justify-between gap-2 text-[11px] mb-1.5 ${
                        msg.senderRole === 'student' && !msg.isInternal ? 'text-white/75' : 'text-[#64748B]'
                      }`}
                    >
                      <span className="font-semibold">
                        {msg.senderName} ({msg.senderRole}) {msg.isInternal ? '· Internal Note' : ''}
                      </span>
                      <span className="font-mono-tabular">{formatDateTime(msg.createdAt, lang)}</span>
                    </div>
                    <p className="whitespace-pre-wrap leading-relaxed">{msg.body}</p>
                  </div>
                ))
              )}
            </div>

            {(!isLockedForEmployee || currentUser.role === 'admin') &&
              (isStaff || ticket.status === 'additional_info_required' || ticket.status !== 'resolved') && (
                <form onSubmit={handleSendMessage} className="space-y-3 pt-4 border-t border-[#E2E8F0]">
                  {isStaff && templates.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] text-[#64748B]">{t(lang, 'navTemplates')}:</span>
                      {templates.slice(0, 4).map((tpl) => (
                        <button
                          key={tpl.id}
                          type="button"
                          onClick={() => setReplyText(tpl.body)}
                          className="px-2.5 py-1 rounded-full bg-[#ECFEFF] hover:bg-[#CFFAFE] text-[#0E7490] text-[11px] font-medium"
                        >
                          {tpl.title}
                        </button>
                      ))}
                    </div>
                  )}
                  <textarea
                    rows={3}
                    maxLength={3000}
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder={t(lang, 'replyPlaceholder')}
                    className="w-full px-3.5 py-2.5 text-sm border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A] focus:outline-none focus:border-[#0E7490]"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    {isStaff ? (
                      <div className="flex flex-wrap items-center gap-4 text-xs text-[#64748B]">
                        <label className="inline-flex items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={isInternalNote}
                            onChange={(e) => {
                              setIsInternalNote(e.target.checked);
                              if (e.target.checked) setRequestMoreInfo(false);
                            }}
                          />
                          <span>{t(lang, 'internalNoteLabel')}</span>
                        </label>
                        <label className="inline-flex items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={requestMoreInfo}
                            onChange={(e) => {
                              setRequestMoreInfo(e.target.checked);
                              if (e.target.checked) setIsInternalNote(false);
                            }}
                          />
                          <span>{STATUS_LABELS[lang].additional_info_required}</span>
                        </label>
                      </div>
                    ) : (
                      <span className="text-xs text-[#64748B]">
                        {ticket.status === 'additional_info_required'
                          ? 'Sending a reply returns the request to In Progress.'
                          : ''}
                      </span>
                    )}
                    <button
                      type="submit"
                      disabled={sendingMsg || !replyText.trim()}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0B1F3A] rounded-lg hover:bg-[#102A4C] disabled:opacity-50"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>{t(lang, 'sendReply')}</span>
                    </button>
                  </div>
                </form>
              )}
          </div>

          {/* Student 1-5 Star Rating on Resolved Request */}
          {currentUser.role === 'student' && ticket.status === 'resolved' && (
            <div className="bg-white border border-[#E2E8F0] rounded-xl p-5">
              <h2 className="text-base font-bold text-[#0F172A] mb-1">{t(lang, 'rateServiceTitle')}</h2>
              {ticket.ratingScore ? (
                <div className="text-sm text-[#64748B] mt-2">
                  <div className="flex items-center gap-1 text-amber-500 mb-1">
                    {Array.from({ length: 5 }).map((_, i) => (
                      <Star
                        key={i}
                        className={`w-4 h-4 ${i < (ticket.ratingScore || 0) ? 'fill-amber-400 text-amber-400' : 'text-[#E2E8F0]'}`}
                      />
                    ))}
                  </div>
                  {ticket.ratingComment && <p className="text-xs text-[#64748B] mt-1">{ticket.ratingComment}</p>}
                </div>
              ) : (
                <form onSubmit={handleRatingSubmit} className="space-y-3 mt-3">
                  <p className="text-xs text-[#64748B]">{t(lang, 'rateServiceSubtitle')}</p>
                  <div className="flex items-center gap-2">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        key={star}
                        type="button"
                        onClick={() => setRatingScore(star)}
                        className="p-1"
                        aria-label={`${star} stars`}
                      >
                        <Star
                          className={`w-6 h-6 ${star <= ratingScore ? 'fill-amber-400 text-amber-400' : 'text-[#E2E8F0]'}`}
                        />
                      </button>
                    ))}
                  </div>
                  <textarea
                    rows={2}
                    maxLength={1000}
                    value={ratingComment}
                    onChange={(e) => setRatingComment(e.target.value)}
                    placeholder="Optional feedback..."
                    className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A]"
                  />
                  <button
                    type="submit"
                    disabled={ratingSubmitting}
                    className="px-4 py-2 text-xs font-semibold text-white bg-[#0E7490] rounded-lg hover:bg-[#0891B2]"
                  >
                    {t(lang, 'submitRating')}
                  </button>
                </form>
              )}
            </div>
          )}
        </div>

        {/* Right: Metadata, Workflow Actions, AI Staff Assist, Similar Requests, Status Timeline */}
        <div className="lg:col-span-4 space-y-5">
          <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 text-xs space-y-2">
            <h3 className="text-sm font-bold text-[#0F172A] mb-2">Applicant & Assignment</h3>
            <p><span className="text-[#64748B]">Student:</span> <span className="font-medium text-[#0F172A]">{ticket.studentName}</span></p>
            {ticket.contactEmail && <p><span className="text-[#64748B]">Email:</span> <span className="text-[#0F172A]">{ticket.contactEmail}</span></p>}
            {ticket.contactPhone && <p><span className="text-[#64748B]">Phone:</span> <span className="font-mono-tabular text-[#0F172A]">{ticket.contactPhone}</span></p>}
            {ticket.studentNumber && <p><span className="text-[#64748B]">ID:</span> <span className="font-mono-tabular text-[#0F172A]">{ticket.studentNumber}</span></p>}
            {ticket.studentFaculty && <p><span className="text-[#64748B]">Faculty:</span> <span className="text-[#0F172A]">{ticket.studentFaculty}</span></p>}
            {ticket.assignedEmployeeUid ? (
              <p>
                <span className="text-[#64748B]">{lang === 'en' ? 'Responsible' : lang === 'ru' ? 'Ответственный' : 'Məsul şəxs'}:</span>{' '}
                <span className="font-semibold text-[#0F766E]">{ticket.assignedEmployeeName || ticket.assignedEmployeeUid}</span>
              </p>
            ) : (
              <p className="px-2.5 py-1.5 rounded-lg bg-[#FEF3C7]/80 border border-[#FDE68A] text-[#92400E] font-semibold">
                {lang === 'en'
                  ? 'No responsible person assigned yet'
                  : lang === 'ru'
                  ? 'Ответственный пока не назначен'
                  : 'Məsul şəxs təyin edilməyib'}
              </p>
            )}
            {ticket.routingReason && (
              <p className="pt-2 border-t border-[#E2E8F0] text-[#64748B]">
                <span className="font-semibold text-[#0F172A]">{t(lang, 'whyDeptPrefix')}</span> {ticket.routingReason}
              </p>
            )}
          </div>

          {isStaff && (
            <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[#0F172A]">Workflow Controls</h3>
                {!isLockedForEmployee && ticket.status === 'submitted' && (
                  <button
                    type="button"
                    onClick={async () => {
                      await updateTicketWorkflow({
                        ticket,
                        actor: currentUser,
                        nextStatus: 'received',
                        assignEmployee: { uid: currentUser.uid, fullName: currentUser.fullName },
                        note: lang === 'az' ? 'Məsul şəxs tərəfindən icraya qəbul edildi' : 'Accepted for processing',
                      });
                      await loadAll();
                      onUpdated();
                    }}
                    className="px-2.5 py-1 rounded-lg bg-[#ECFDF5] hover:bg-[#CBE8D6] text-[#0F766E] text-[11px] font-semibold"
                  >
                    {t(lang, 'acceptRequestBtn')}
                  </button>
                )}
              </div>
              {isLockedForEmployee ? (
                <p className="text-xs text-[#64748B]">
                  This request is in a terminal state ({STATUS_LABELS[lang][ticket.status]}). Only administrators can reopen or modify it.
                </p>
              ) : (
                <>
                  <div>
                    <label className="block text-xs text-[#64748B] mb-1">{t(lang, 'updateStatusLabel')}</label>
                    <select
                      value={nextStatus}
                      onChange={(e) => setNextStatus(e.target.value as TicketStatus)}
                      className="w-full px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A]"
                    >
                      {(Object.keys(STATUS_LABELS[lang]) as TicketStatus[]).map((st) => (
                        <option key={st} value={st}>{STATUS_LABELS[lang][st]}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs text-[#64748B] mb-1">{t(lang, 'priority')}</label>
                    <select
                      value={nextPriority}
                      onChange={(e) => setNextPriority(e.target.value as PriorityLevel)}
                      className="w-full px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A]"
                    >
                      {(['low', 'normal', 'high', 'urgent'] as PriorityLevel[]).map((pr) => (
                        <option key={pr} value={pr}>{PRIORITY_LABELS[lang][pr]}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs text-[#64748B] mb-1">{t(lang, 'forwardToDeptLabel')}</label>
                    <select
                      value={forwardDeptId}
                      onChange={(e) => {
                        const newDeptId = e.target.value;
                        setForwardDeptId(newDeptId);
                        if (assignEmpUid) {
                          const assigned = employees.find((emp) => emp.uid === assignEmpUid);
                          if (assigned && assigned.departmentId !== newDeptId) {
                            setAssignEmpUid('');
                          }
                        }
                      }}
                      className="w-full px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A]"
                    >
                      {departments.map((d) => (
                        <option key={d.id} value={d.id}>{getDeptName(d, lang)}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs text-[#64748B] mb-1">{t(lang, 'assignEmployeeLabel')}</label>
                    <select
                      value={assignEmpUid}
                      onChange={(e) => setAssignEmpUid(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A]"
                    >
                      <option value="">Unassigned</option>
                      {employees
                        .filter((e) => e.isActive)
                        .map((emp) => (
                          <option key={emp.uid} value={emp.uid}>
                            {emp.fullName} ({emp.departmentName || emp.departmentId})
                          </option>
                        ))}
                    </select>
                  </div>

                  <div>
                    <input
                      type="text"
                      maxLength={500}
                      value={statusNote}
                      onChange={(e) => setStatusNote(e.target.value)}
                      placeholder="Status change reason / note..."
                      className="w-full px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A]"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      if (nextStatus === 'resolved' || nextStatus === 'rejected') {
                        setConfirmResolveOpen(true);
                      } else {
                        void applyWorkflowUpdate();
                      }
                    }}
                    className="w-full py-2 text-xs font-semibold text-white bg-[#0B1F3A] rounded-lg hover:bg-[#102A4C]"
                  >
                    {t(lang, 'saveChanges')}
                  </button>
                </>
              )}
            </div>
          )}

          {isStaff && (
            <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-3">
              <div className="flex items-center gap-2 text-sm font-bold text-[#0F172A]">
                <Bot className="w-4 h-4 text-[#0E7490]" />
                <span>Staff AI Assistant</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={aiBusy}
                  onClick={() => runEmployeeAi('summarize')}
                  className="px-2.5 py-2 text-xs font-medium bg-[#F1F5F9] text-[#0F172A] rounded-lg hover:bg-[#EAE2D3]"
                >
                  Summarize
                </button>
                {enableAiDrafts && (
                  <button
                    type="button"
                    disabled={aiBusy}
                    onClick={() => runEmployeeAi('draft_response')}
                    className="px-2.5 py-2 text-xs font-medium bg-[#F1F5F9] text-[#0F172A] rounded-lg hover:bg-[#EAE2D3]"
                  >
                    Draft Reply
                  </button>
                )}
                <button
                  type="button"
                  disabled={aiBusy}
                  onClick={() => runEmployeeAi('missing_info')}
                  className="px-2.5 py-2 text-xs font-medium bg-[#F1F5F9] text-[#0F172A] rounded-lg hover:bg-[#EAE2D3]"
                >
                  Missing Info
                </button>
                <button
                  type="button"
                  disabled={aiBusy}
                  onClick={() => runEmployeeAi('check_duplicates')}
                  className="px-2.5 py-2 text-xs font-medium bg-[#F1F5F9] text-[#0F172A] rounded-lg hover:bg-[#EAE2D3]"
                >
                  Duplicates
                </button>
              </div>
              {aiResult && (
                <div className="p-3 rounded-xl bg-[#F1F5F9] text-xs space-y-2">
                  <div className="font-semibold text-[#0B1F3A]">
                    {t(lang, 'aiSuggestionBadge')} ({aiResult.mode === 'gemini_live' ? t(lang, 'aiModeLive') : t(lang, 'aiModeFallback')})
                  </div>
                  <p className="whitespace-pre-wrap text-[#0F172A]">{aiResult.output}</p>
                  <button
                    type="button"
                    onClick={() => setReplyText(aiResult.output)}
                    className="text-[#0E7490] font-semibold hover:underline"
                  >
                    Copy to reply box
                  </button>
                </div>
              )}
            </div>
          )}

          {isStaff && similarTickets.length > 0 && (
            <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-2.5">
              <h3 className="text-sm font-bold text-[#0F172A]">{t(lang, 'duplicateAlertTitle')}</h3>
              <div className="space-y-1.5">
                {similarTickets.map((sim) => (
                  <button
                    key={sim.id}
                    type="button"
                    onClick={() => onSelectTicket?.(sim.id)}
                    className="w-full text-left p-2.5 rounded-lg bg-[#F8FAFC] hover:bg-[#ECFEFF]/60 text-xs space-y-0.5 transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono-tabular font-bold text-[#0B1F3A]">{sim.ticketNumber}</span>
                      <span className="text-[11px] text-[#64748B]">{STATUS_LABELS[lang][sim.status]}</span>
                    </div>
                    <div className="font-medium text-[#0F172A] truncate">{sim.title}</div>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="bg-white border border-[#E2E8F0] rounded-xl p-5">
            <h3 className="text-sm font-bold text-[#0F172A] mb-4">{t(lang, 'statusTimeline')}</h3>
            <div className="space-y-4">
              {history.map((item) => (
                <div key={item.id} className="pb-3 border-b border-[#E2E8F0] last:border-none last:pb-0 text-xs">
                  <div className="flex items-center justify-between gap-2 font-semibold text-[#0F172A]">
                    <span>{STATUS_LABELS[lang][item.newStatus as TicketStatus] || item.newStatus}</span>
                    <span className="font-mono-tabular text-[11px] text-[#64748B]">{formatDateTime(item.createdAt, lang)}</span>
                  </div>
                  <p className="text-[#64748B] mt-0.5">
                    {item.changedByName} ({item.changedByRole})
                  </p>
                  {item.forwardedToDepartmentName && (
                    <p className="text-[#0E7490] mt-0.5">Forwarded → {item.forwardedToDepartmentName}</p>
                  )}
                  {item.note && <p className="text-[#0F172A] mt-1">{item.note}</p>}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <ConfirmModal
        open={confirmResolveOpen}
        title={t(lang, 'confirmAction')}
        message={`Change status of ${ticket.ticketNumber} to "${STATUS_LABELS[lang][nextStatus]}"?`}
        confirmLabel={t(lang, 'saveChanges')}
        cancelLabel={t(lang, 'cancel')}
        danger={nextStatus === 'rejected'}
        onConfirm={() => {
          setConfirmResolveOpen(false);
          void applyWorkflowUpdate();
        }}
        onCancel={() => setConfirmResolveOpen(false)}
      />
    </div>
  );
}
