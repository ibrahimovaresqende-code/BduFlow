import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Bot,
  Check,
  CheckCircle2,
  Copy,
  Edit3,
  History,
  Plus,
  Send,
  ShieldCheck,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  WifiOff,
  X,
} from 'lucide-react';
import {
  getKbArticleContent,
  getKbCategoryLabel,
  isKbArticleEligibleForChatbot,
  resolveKbCategoryKey,
  searchVerifiedKnowledgeBase,
} from '../../constants/knowledgeBase';
import { auth } from '../../firebase';
import { getCatName, getDeptName, PRIORITY_LABELS, t } from '../../i18n/translations';
import {
  createStudentTicket,
  formatTicketSubmitError,
  deleteAiChatSession,
  fetchAiChatMessages,
  fetchUserAiChatSessions,
  logAiSuggestion,
  makeId,
  markAiChatDraftSubmitted,
  resolveRoutingForCategory,
  saveAiChatTurn,
  setAiChatMessageFeedback,
  toMillis,
} from '../../services/firestoreService';
import type {
  AiChatFeedback,
  AiChatIntent,
  AiChatMessageRecord,
  AiChatRequestDraft,
  AiChatSession,
  AiChatTopic,
  Category,
  Department,
  FaqArticle,
  Language,
  PriorityLevel,
  SlaPolicy,
  Ticket,
  UserProfile,
} from '../../types';
import { RequestProgress } from './RequestWidgets';

export interface ChatEntry {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  createdAtMs?: number;
  intent?: AiChatIntent;
  detectedTopic?: AiChatTopic;
  responseLanguage?: Language;
  sourceLabel?: string;
  matchedFaqIds?: string[];
  isVerifiedKbMatch?: boolean;
  isDirectKbLookup?: boolean;
  suggestedCategoryId?: string;
  suggestedDepartmentName?: string;
  requestDraft?: AiChatRequestDraft | null;
  submittedTicketId?: string;
  submittedTicketNumber?: string;
  createdTicket?: Ticket;
  feedback?: AiChatFeedback | null;
  showConvertToRequest?: boolean;
}

function formatTimeShort(ms: number | undefined, lang: Language): string {
  if (!ms) return '';
  const locale = lang === 'az' ? 'az-AZ' : lang === 'ru' ? 'ru-RU' : 'en-US';
  return new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' }).format(new Date(ms));
}

export function QuickActionButton({
  label,
  onClick,
  disabled = false,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="px-3 py-1 rounded-full bg-[#ECFEFF] hover:bg-[#CFFAFE] text-[#0E7490] text-[12px] font-medium whitespace-nowrap transition-colors text-left disabled:opacity-50 disabled:cursor-not-allowed"
    >
      {label}
    </button>
  );
}

interface RequestDraftCardProps {
  draft: AiChatRequestDraft;
  lang: Language;
  categories: Category[];
  departments: Department[];
  slaPolicies: SlaPolicy[];
  canSubmitDirectly: boolean;
  submitting: boolean;
  onConfirmSubmit: (finalDraft: AiChatRequestDraft) => Promise<void>;
  onOpenComposerFallback?: (draft: AiChatRequestDraft) => void;
}

function RequestDraftPreviewCard({
  draft,
  lang,
  categories,
  departments,
  slaPolicies,
  canSubmitDirectly,
  submitting,
  onConfirmSubmit,
  onOpenComposerFallback,
}: RequestDraftCardProps) {
  const activeCats = useMemo(() => categories.filter((c) => c.isActive), [categories]);
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(draft.title);
  const [description, setDescription] = useState(draft.description);
  const [categoryId, setCategoryId] = useState(
    activeCats.some((c) => c.id === draft.categoryId) ? draft.categoryId : activeCats[0]?.id || ''
  );
  const [priority, setPriority] = useState<PriorityLevel>(draft.priority || 'normal');

  useEffect(() => {
    setTitle(draft.title);
    setDescription(draft.description);
    setCategoryId(
      activeCats.some((c) => c.id === draft.categoryId) ? draft.categoryId : activeCats[0]?.id || ''
    );
    setPriority(draft.priority || 'normal');
  }, [draft, activeCats]);

  const selectedCat = activeCats.find((c) => c.id === categoryId) || activeCats[0];
  const routing = selectedCat
    ? resolveRoutingForCategory(selectedCat, departments, slaPolicies, priority)
    : null;
  const deptObj = selectedCat ? departments.find((d) => d.id === selectedCat.departmentId) : undefined;
  const resolvedDeptName = deptObj
    ? getDeptName(deptObj, lang)
    : routing?.departmentName || draft.departmentName || t(lang, 'adminReviewQueue');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTitle = title.trim();
    const trimmedDesc = description.trim();
    if (!trimmedTitle || !trimmedDesc || submitting) return;
    await onConfirmSubmit({
      ...draft,
      title: trimmedTitle.slice(0, 180),
      description: trimmedDesc.slice(0, 4000),
      categoryId: selectedCat?.id || categoryId,
      departmentId: routing?.departmentId || selectedCat?.departmentId || '',
      departmentName: resolvedDeptName,
      priority,
    });
  };

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      className="bg-white border border-[#0E7490]/35 rounded-xl p-3.5 space-y-2.5 text-[12px]"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-bold text-[#0B1F3A]">
          <Sparkles className="w-3.5 h-3.5 text-[#0E7490] shrink-0" />
          <span>{t(lang, 'draftCardTitle')}</span>
        </div>
        <button
          type="button"
          onClick={() => setEditing((v) => !v)}
          className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0E7490] hover:underline shrink-0"
        >
          <Edit3 className="w-3 h-3" />
          <span>{t(lang, 'editDraftBtn')}</span>
        </button>
      </div>

      {editing ? (
        <div className="space-y-2">
          <div>
            <label className="block text-[11px] font-semibold text-[#64748B] mb-1">
              {t(lang, 'draftTitleLabel')}
            </label>
            <input
              type="text"
              required
              minLength={4}
              maxLength={180}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full px-2.5 py-1.5 text-[12px] border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A]"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] font-semibold text-[#64748B] mb-1">
                {t(lang, 'draftCategoryLabel')}
              </label>
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full px-2.5 py-1.5 text-[12px] border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A]"
              >
                {activeCats.map((c) => (
                  <option key={c.id} value={c.id}>
                    {getCatName(c, lang)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#64748B] mb-1">
                {t(lang, 'priority')}
              </label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as PriorityLevel)}
                className="w-full px-2.5 py-1.5 text-[12px] border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A]"
              >
                {(['low', 'normal', 'high', 'urgent'] as PriorityLevel[]).map((p) => (
                  <option key={p} value={p}>
                    {PRIORITY_LABELS[lang]?.[p] || p}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-[#64748B] mb-1">
              {t(lang, 'draftDescLabel')}
            </label>
            <textarea
              required
              minLength={10}
              maxLength={4000}
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-2.5 py-1.5 text-[12px] border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A] leading-relaxed"
            />
          </div>
        </div>
      ) : (
        <div className="space-y-1.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg p-2.5">
          <div>
            <span className="text-[10px] font-semibold uppercase tracking-wide text-[#64748B]">
              {t(lang, 'draftTitleLabel')}:{' '}
            </span>
            <span className="font-semibold text-[#0F172A]">{title}</span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            {selectedCat && (
              <span className="px-2 py-0.5 rounded-full bg-[#ECFEFF] text-[#0E7490] font-medium">
                {getCatName(selectedCat, lang)}
              </span>
            )}
            <span className="px-2 py-0.5 rounded-full bg-white border border-[#E2E8F0] text-[#0F172A] font-medium">
              {t(lang, 'draftDeptLabel')}: {resolvedDeptName}
            </span>
            <span className="px-2 py-0.5 rounded-full bg-[#FEF3C7] text-[#B45309] font-medium">
              {PRIORITY_LABELS[lang]?.[priority] || priority}
            </span>
          </div>
          <p className="text-[12px] text-[#0F172A] whitespace-pre-wrap leading-relaxed pt-1 border-t border-[#E2E8F0]/70">
            {description}
          </p>
        </div>
      )}

      {Array.isArray(draft.missingInfoQuestions) && draft.missingInfoQuestions.length > 0 && (
        <div className="rounded-lg bg-[#FEF3C7]/45 border border-[#FEF3C7] px-2.5 py-2 text-[11px] text-[#B45309] space-y-1">
          <div className="font-semibold">{t(lang, 'draftMissingInfoLabel')}:</div>
          <ul className="list-disc pl-4 space-y-0.5">
            {draft.missingInfoQuestions.map((q, i) => (
              <li key={i}>{q}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        {canSubmitDirectly ? (
          <button
            type="submit"
            disabled={submitting || title.trim().length < 4 || description.trim().length < 10}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0E7490] hover:bg-[#0891B2] text-white text-[12px] font-semibold transition-colors disabled:opacity-50"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>{submitting ? t(lang, 'loadingText') : t(lang, 'confirmSubmitDraftBtn')}</span>
          </button>
        ) : (
          onOpenComposerFallback && (
            <button
              type="button"
              onClick={() =>
                onOpenComposerFallback({
                  ...draft,
                  title,
                  description,
                  categoryId: selectedCat?.id || categoryId,
                  departmentName: resolvedDeptName,
                  priority,
                })
              }
              className="px-3.5 py-1.5 rounded-lg bg-[#0B1F3A] text-white text-[12px] font-semibold hover:bg-[#102A4C]"
            >
              {t(lang, 'convertToRequest')}
            </button>
          )
        )}
      </div>
    </form>
  );
}

export function ChatMessage({
  entry,
  lang,
  variant,
  categories,
  departments,
  slaPolicies,
  canSubmitDirectly,
  submittingDraftId,
  onConfirmDraft,
  onFeedback,
  onConvertToRequest,
  onOpenTicket,
  onOpenComposerFallback,
}: {
  entry: ChatEntry;
  lang: Language;
  variant: 'desktop_panel' | 'mobile_page' | 'floating';
  categories: Category[];
  departments: Department[];
  slaPolicies: SlaPolicy[];
  canSubmitDirectly: boolean;
  submittingDraftId: string | null;
  onConfirmDraft?: (messageId: string, finalDraft: AiChatRequestDraft) => Promise<void>;
  onFeedback?: (messageId: string, value: AiChatFeedback) => void;
  onConvertToRequest?: () => void;
  onOpenTicket?: (ticketId: string) => void;
  onOpenComposerFallback?: (draft: AiChatRequestDraft) => void;
}) {
  const [copied, setCopied] = useState(false);
  const isUser = entry.role === 'user';
  const assistantBg = variant === 'mobile_page' ? 'bg-white border border-[#E2E8F0]' : 'bg-[#F1F5F9]';
  const timeText = formatTimeShort(entry.createdAtMs, lang);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(entry.text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard fallback ignored cleanly
    }
  };

  if (isUser) {
    return (
      <div className="flex flex-col items-end gap-1">
        <div className="max-w-[85%] px-3.5 py-2.5 rounded-2xl bg-[#0B1F3A] text-white text-[13px] leading-relaxed whitespace-pre-wrap">
          {entry.text}
        </div>
        {timeText && (
          <span className="text-[10px] font-mono-tabular text-[#64748B] px-1">{timeText}</span>
        )}
      </div>
    );
  }

  const isWelcome = entry.id === 'welcome';

  return (
    <div className="space-y-2.5">
      <div className="flex justify-start">
        <div className={`max-w-[94%] px-3.5 py-3 rounded-2xl ${assistantBg} text-[#0F172A] text-[13px] leading-relaxed space-y-2`}>
          {!isWelcome && entry.intent === 'unverified_fallback' && (
            <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FEF3C7] text-[#B45309] text-[10px] font-semibold">
              <AlertCircle className="w-3 h-3 shrink-0" />
              <span>{t(lang, 'unverifiedNoticeBadge')}</span>
            </div>
          )}
          {!isWelcome && entry.isVerifiedKbMatch && entry.intent !== 'unverified_fallback' && (
            <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#ECFDF5] text-[#0F766E] text-[10px] font-semibold">
              {entry.isDirectKbLookup ? (
                <BookOpen className="w-3 h-3 shrink-0" />
              ) : (
                <ShieldCheck className="w-3 h-3 shrink-0" />
              )}
              <span>
                {entry.isDirectKbLookup ? t(lang, 'kbDirectModeBadge') : t(lang, 'verifiedKbBadge')}
              </span>
            </div>
          )}

          <div className="whitespace-pre-wrap">{entry.text}</div>

          {entry.sourceLabel && (
            <div className="text-[11px] text-[#64748B]">{entry.sourceLabel}</div>
          )}

          {entry.createdTicket && (
            <div className="text-[11px] text-[#64748B]">
              {t(lang, 'responseTargetPrefix')} {entry.createdTicket.slaTargetHours} {t(lang, 'hoursUnit')}
            </div>
          )}

          {!isWelcome && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-[#E2E8F0]/70 text-[11px] text-[#64748B]">
              <div className="flex items-center gap-2">
                {timeText && <span className="font-mono-tabular text-[10px]">{timeText}</span>}
                <button
                  type="button"
                  onClick={() => void handleCopy()}
                  className="inline-flex items-center gap-1 hover:text-[#0B1F3A] transition-colors"
                  title={t(lang, 'copyBtn')}
                >
                  {copied ? <Check className="w-3 h-3 text-[#0F766E]" /> : <Copy className="w-3 h-3" />}
                  <span>{copied ? t(lang, 'copiedBtn') : t(lang, 'copyBtn')}</span>
                </button>
              </div>
              {onFeedback && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onFeedback(entry.id, 'helpful')}
                    aria-label={t(lang, 'helpfulBtn')}
                    className={`p-1 rounded transition-colors ${
                      entry.feedback === 'helpful'
                        ? 'bg-[#ECFDF5] text-[#0F766E]'
                        : 'hover:bg-[#E2E8F0]/60 text-[#64748B]'
                    }`}
                  >
                    <ThumbsUp className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onFeedback(entry.id, 'unhelpful')}
                    aria-label={t(lang, 'unhelpfulBtn')}
                    className={`p-1 rounded transition-colors ${
                      entry.feedback === 'unhelpful'
                        ? 'bg-[#FEF2F2] text-[#B91C1C]'
                        : 'hover:bg-[#E2E8F0]/60 text-[#64748B]'
                    }`}
                  >
                    <ThumbsDown className="w-3 h-3" />
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Guided Request Draft Preview Card (requires explicit student confirmation) */}
      {entry.requestDraft && !entry.submittedTicketId && !entry.createdTicket && onConfirmDraft && (
        <RequestDraftPreviewCard
          draft={entry.requestDraft}
          lang={lang}
          categories={categories}
          departments={departments}
          slaPolicies={slaPolicies}
          canSubmitDirectly={canSubmitDirectly}
          submitting={submittingDraftId === entry.id}
          onConfirmSubmit={(finalDraft) => onConfirmDraft(entry.id, finalDraft)}
          onOpenComposerFallback={onOpenComposerFallback}
        />
      )}

      {/* Persisted or newly created ticket confirmation card */}
      {(entry.createdTicket || entry.submittedTicketNumber) && (
        <button
          type="button"
          onClick={() => {
            const targetId = entry.createdTicket?.id || entry.submittedTicketId;
            if (targetId) onOpenTicket?.(targetId);
          }}
          className="w-full text-left bg-white border border-[#0F766E]/40 rounded-xl p-3.5 space-y-2 hover:border-[#0E7490]/60 transition-colors"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13px] font-bold font-mono-tabular text-[#0F172A]">
              {entry.createdTicket?.ticketNumber || entry.submittedTicketNumber}
            </span>
            <span className="px-2 py-0.5 rounded-full bg-[#ECFDF5] text-[#0F766E] text-[10px] font-semibold">
              {t(lang, 'draftSubmittedBadge')}
            </span>
          </div>
          {entry.createdTicket && (
            <RequestProgress status={entry.createdTicket.status} lang={lang} compact />
          )}
        </button>
      )}

      {/* Optional "Convert to request" action card when no draft card is active */}
      {entry.showConvertToRequest && !entry.requestDraft && !entry.submittedTicketId && onConvertToRequest && (
        <div className="flex justify-start">
          <div className="max-w-[92%] px-3.5 py-2.5 rounded-2xl bg-[#F1F5F9] text-[#0F172A] space-y-2">
            <div className="text-[12px] text-[#64748B]">{t(lang, 'answerNotEnough')}</div>
            <button
              type="button"
              onClick={onConvertToRequest}
              className="px-3.5 py-1.5 rounded-lg bg-white border border-[#0B1F3A] text-[#0B1F3A] text-[12px] font-semibold hover:bg-[#0B1F3A] hover:text-white transition-colors"
            >
              {t(lang, 'convertToRequest')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

interface AIChatPanelProps {
  lang: Language;
  currentUser: UserProfile | null;
  faqs: FaqArticle[];
  categories: Category[];
  departments: Department[];
  slaPolicies?: SlaPolicy[];
  userTickets: Ticket[];
  variant: 'desktop_panel' | 'mobile_page' | 'floating';
  onClose?: () => void;
  onPrefillRequest?: (text: string, categoryId?: string) => void;
  onStartRequestWithCategory?: (categoryId: string) => void;
  onTicketCreated?: (ticket: Ticket) => void;
  onOpenTicket?: (ticketId: string) => void;
}

export function AIChatPanel({
  lang,
  currentUser,
  faqs,
  categories,
  departments,
  slaPolicies = [],
  userTickets,
  variant,
  onClose,
  onPrefillRequest,
  onStartRequestWithCategory,
  onTicketCreated,
  onOpenTicket,
}: AIChatPanelProps) {
  const initialGreeting = t(lang, 'aiWelcomeStudent');

  const [messages, setMessages] = useState<ChatEntry[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: initialGreeting,
    },
  ]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [submittingDraftId, setSubmittingDraftId] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<{ message: string; retryText: string; modeHint?: string } | null>(null);
  const [historyError, setHistoryError] = useState('');
  const [isOffline, setIsOffline] = useState(typeof navigator !== 'undefined' ? !navigator.onLine : false);

  // Persistent history state (verified signed-in users)
  const [sessions, setSessions] = useState<AiChatSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [loadingSessions, setLoadingSessions] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [confirmDeleteSessionId, setConfirmDeleteSessionId] = useState<string | null>(null);

  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const sendingLockRef = useRef(false);
  const clientFaqCacheRef = useRef<Map<string, Record<string, unknown>>>(new Map());
  const dailyQuotaBlockedUntilRef = useRef<number>(0);
  const canPersistHistory = Boolean(currentUser && auth.currentUser?.emailVerified);

  useEffect(() => {
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    setMessages((prev) =>
      prev.length === 1 && prev[0].id === 'welcome'
        ? [{ id: 'welcome', role: 'assistant', text: initialGreeting }]
        : prev
    );
  }, [lang, initialGreeting]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  const loadUserSessions = async (uid: string, activeFlag?: { current: boolean }) => {
    setLoadingSessions(true);
    setHistoryError('');
    try {
      const list = await fetchUserAiChatSessions(uid, { throwOnError: true });
      if (!activeFlag || activeFlag.current) {
        setSessions(list);
      }
    } catch {
      if (!activeFlag || activeFlag.current) {
        setHistoryError(t(lang, 'chatHistoryLoadError'));
      }
    } finally {
      if (!activeFlag || activeFlag.current) {
        setLoadingSessions(false);
      }
    }
  };

  useEffect(() => {
    if (!canPersistHistory || !currentUser?.uid) {
      setSessions([]);
      setActiveSessionId(null);
      setHistoryError('');
      setLoadingSessions(false);
      return;
    }
    const activeFlag = { current: true };
    void loadUserSessions(currentUser.uid, activeFlag);
    return () => {
      activeFlag.current = false;
    };
  }, [canPersistHistory, currentUser?.uid]);

  const startNewChat = () => {
    setActiveSessionId(null);
    setHistoryOpen(false);
    setErrorBanner(null);
    setMessages([
      {
        id: 'welcome',
        role: 'assistant',
        text: initialGreeting,
      },
    ]);
  };

  const openSavedSession = async (session: AiChatSession) => {
    setLoadingHistory(true);
    setHistoryError('');
    setErrorBanner(null);
    try {
      const records: AiChatMessageRecord[] = await fetchAiChatMessages(session.id, { throwOnError: true });
      const mapped: ChatEntry[] = records.map((r) => ({
        id: r.id,
        role: r.role,
        text: r.text,
        createdAtMs: toMillis(r.createdAt) || Date.now(),
        intent: r.intent,
        detectedTopic: r.detectedTopic,
        responseLanguage: r.responseLanguage,
        sourceLabel: r.sourceLabel,
        matchedFaqIds: r.matchedFaqIds,
        isVerifiedKbMatch: r.isVerifiedKbMatch,
        suggestedCategoryId: r.suggestedCategoryId,
        suggestedDepartmentName: r.suggestedDepartmentName,
        requestDraft: r.requestDraft || null,
        submittedTicketId: r.submittedTicketId,
        submittedTicketNumber: r.submittedTicketNumber,
        createdTicket: r.submittedTicketId
          ? userTickets.find((tk) => tk.id === r.submittedTicketId)
          : undefined,
        feedback: r.feedback || null,
        showConvertToRequest:
          r.role === 'assistant' && !r.requestDraft && !r.submittedTicketId && Boolean(currentUser?.role === 'student'),
      }));
      setActiveSessionId(session.id);
      setMessages(
        mapped.length
          ? mapped
          : [{ id: 'welcome', role: 'assistant', text: initialGreeting }]
      );
      setHistoryOpen(false);
    } catch {
      setHistoryError(t(lang, 'chatHistoryLoadError'));
    } finally {
      setLoadingHistory(false);
    }
  };

  const handleDeleteSession = async (sessionId: string) => {
    setConfirmDeleteSessionId(null);
    try {
      await deleteAiChatSession(sessionId);
      setSessions((prev) => prev.filter((s) => s.id !== sessionId));
      if (activeSessionId === sessionId) {
        startNewChat();
      }
    } catch {
      // Deletion error handled softly
    }
  };

  const handleConfirmDraftSubmit = async (messageId: string, finalDraft: AiChatRequestDraft) => {
    if (!currentUser || currentUser.role !== 'student' || submittingDraftId) return;
    const existingMsg = messages.find((m) => m.id === messageId);
    if (existingMsg?.submittedTicketId || existingMsg?.createdTicket) return;

    const activeCats = categories.filter((c) => c.isActive === true);
    const cat =
      activeCats.find((c) => c.id === finalDraft.categoryId) ||
      activeCats.find((c) => c.id === 'cat_other') ||
      activeCats[0];
    if (!cat) {
      setErrorBanner({
        message: t(lang, 'noActiveCategoriesError'),
        retryText: '',
      });
      return;
    }

    setSubmittingDraftId(messageId);
    try {
      const created = await createStudentTicket({
        student: currentUser,
        title: finalDraft.title,
        description: finalDraft.description,
        category: cat,
        departments,
        slaPolicies,
        urgency: finalDraft.priority || cat.defaultPriority || 'normal',
        isConfidential: false,
        aiSuggestedCategoryId: cat.id,
        autoRouted: Boolean(cat.departmentId),
        needsHumanReview: !cat.departmentId,
        routingReason: 'Confirmed by student via BDU Assistant guided request draft',
        uploadedFiles: [],
      });

      setMessages((prev) =>
        prev.map((m) =>
          m.id === messageId
            ? {
                ...m,
                createdTicket: created,
                submittedTicketId: created.id,
                submittedTicketNumber: created.ticketNumber,
              }
            : m
        )
      );

      if (activeSessionId && canPersistHistory) {
        void markAiChatDraftSubmitted(activeSessionId, messageId, created.id, created.ticketNumber);
      }
      onTicketCreated?.(created);
    } catch (err) {
      setErrorBanner({
        message: formatTicketSubmitError(err, lang),
        retryText: '',
      });
    } finally {
      setSubmittingDraftId(null);
    }
  };

  const handleFeedback = (messageId: string, value: AiChatFeedback) => {
    const current = messages.find((m) => m.id === messageId);
    const nextVal = current?.feedback === value ? null : value;
    setMessages((prev) =>
      prev.map((m) => (m.id === messageId ? { ...m, feedback: nextVal } : m))
    );
    if (activeSessionId && canPersistHistory) {
      void setAiChatMessageFeedback(activeSessionId, messageId, nextVal);
    }
  };

  const sendMessage = async (textOverride?: string, modeHint?: string, isRetry = false) => {
    const queryText = (textOverride ?? input).trim();
    if (!queryText || sending || sendingLockRef.current) return;
    if (isOffline) {
      setErrorBanner({
        message: t(lang, 'offlineBannerText'),
        retryText: queryText,
        modeHint,
      });
      return;
    }

    // Prevent identical consecutive message submission unless explicitly retrying a failed request
    if (!isRetry) {
      const lastNonWelcome = [...messages].reverse().find((m) => m.id !== 'welcome');
      const lastUser = [...messages].reverse().find((m) => m.role === 'user');
      const failedLastSame = errorBanner?.retryText.trim().toLowerCase() === queryText.toLowerCase();
      if (
        !failedLastSame &&
        lastUser &&
        lastUser.text.trim().toLowerCase() === queryText.toLowerCase() &&
        lastNonWelcome?.role === 'assistant'
      ) {
        setErrorBanner({
          message: t(lang, 'aiDuplicateMessageNotice'),
          retryText: '',
        });
        if (!textOverride) setInput('');
        return;
      }
    }

    sendingLockRef.current = true;
    setErrorBanner(null);
    const userMsgId = makeId('u');
    const userMsg: ChatEntry = {
      id: userMsgId,
      role: 'user',
      text: queryText,
      createdAtMs: Date.now(),
    };

    if (!isRetry) {
      setMessages((prev) => [...prev, userMsg]);
      if (!textOverride) setInput('');
    }
    setSending(true);

    try {
      const idToken = currentUser ? await auth.currentUser?.getIdToken() : undefined;
      const catPayload = categories.map((c) => {
        const d = departments.find((dep) => dep.id === c.departmentId);
        return {
          id: c.id,
          nameAz: c.nameAz,
          nameEn: c.nameEn,
          nameRu: c.nameRu,
          departmentId: c.departmentId,
          departmentName: d ? getDeptName(d, lang) : t(lang, 'adminReviewQueue'),
        };
      });

      const deptPayload = departments
        .filter((d) => d.isActive)
        .map((d) => ({
          id: d.id,
          nameAz: d.nameAz,
          nameEn: d.nameEn,
          nameRu: d.nameRu,
          contactEmail: d.contactEmail,
          contactPhone: d.contactPhone,
          officeLocation: d.officeLocation,
          workingHours: d.workingHours,
        }));

      const userTicketSummaries = userTickets.slice(0, 15).map((tk) => ({
        id: tk.id,
        ticketNumber: tk.ticketNumber,
        title: tk.title,
        status: tk.status,
        departmentName: tk.departmentName,
        priority: tk.priority,
        slaDeadlineAt: String(tk.slaDeadlineAt?.toDate?.() || ''),
      }));

      const historyPayload = messages
        .filter((m) => m.id !== 'welcome')
        .slice(-4)
        .map((m) => ({ role: m.role, text: m.text.slice(0, 350) }));

      const clientCacheKey =
        historyPayload.length === 0 && modeHint === 'faq'
          ? `${lang}::${queryText.toLowerCase()}`
          : '';
      let data: Record<string, any> | undefined = clientCacheKey
        ? clientFaqCacheRef.current.get(clientCacheKey)
        : undefined;

      const verifiedPublishedFaqs = faqs
        .filter((f) => isKbArticleEligibleForChatbot(f))
        .slice(0, 40)
        .map((f) => ({
          id: f.id,
          title: f.title,
          question: f.question,
          answer: f.answer,
          content: getKbArticleContent(f),
          category: resolveKbCategoryKey(f),
          categoryId: f.categoryId,
          keywords: f.keywords || [],
          language: f.language,
          status: 'published',
          entryType: f.entryType || 'faq',
          requiredDocuments: f.requiredDocuments,
          deadlineNote: f.deadlineNote,
          departmentId: f.departmentId,
          officialSource: f.officialSource,
          isPublished: true,
          verifiedBy: f.verifiedBy || null,
        }));

      if (!data) {
        if (Date.now() < dailyQuotaBlockedUntilRef.current) {
          throw new Error(t(lang, 'aiRateLimitError'));
        }

        const res = await fetch('/api/ai/student-assistant', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
          },
          body: JSON.stringify({
            message: queryText,
            language: lang,
            modeHint,
            faqs: verifiedPublishedFaqs,
            categories: catPayload,
            departments: deptPayload,
            userTickets: userTicketSummaries.slice(0, 8),
            ticketSummary: userTicketSummaries[0] || null,
            history: historyPayload,
          }),
        });

        data = (await res.json()) as Record<string, any>;
        if (!res.ok) {
          if (res.status === 429 || data.code === 'RATE_LIMIT_EXCEEDED') {
            if (data.quotaType === 'daily') {
              dailyQuotaBlockedUntilRef.current = Date.now() + 5 * 60 * 1000;
            }
            throw new Error(t(lang, 'aiRateLimitError'));
          }
          if (res.status === 503 || data.code === 'AI_SERVICE_UNAVAILABLE') {
            throw new Error(t(lang, 'aiTempUnavailableNotice'));
          }
          throw new Error(data.error || t(lang, 'aiTempUnavailableNotice'));
        }
        if (typeof data.reply !== 'string' || !data.reply.trim()) {
          throw new Error(t(lang, 'aiRateLimitError'));
        }
        if (clientCacheKey && data.intent !== 'track_request') {
          clientFaqCacheRef.current.set(clientCacheKey, data);
        }
      }

      const matchedFaqs = Array.isArray(data.matchedFaqs) ? data.matchedFaqs : [];
      const respLang: Language =
        data.responseLanguage === 'en' || data.responseLanguage === 'ru' ? data.responseLanguage : 'az';
      const sourceLabel =
        matchedFaqs.length > 0
          ? `${respLang === 'az' ? 'Mənbə:' : respLang === 'ru' ? 'Источник:' : 'Source:'} ${matchedFaqs
              .map((f: { title?: string }) => f.title)
              .slice(0, 2)
              .join(', ')}`
          : undefined;

      const assistantMsgId = makeId('a');
      const assistantMsg: ChatEntry = {
        id: assistantMsgId,
        role: 'assistant',
        text: data.reply || '',
        createdAtMs: Date.now(),
        intent: data.intent,
        detectedTopic: data.detectedTopic,
        responseLanguage: respLang,
        sourceLabel,
        matchedFaqIds: matchedFaqs.map((f: { id?: string }) => String(f.id || '')).filter(Boolean).slice(0, 5),
        isVerifiedKbMatch: Boolean(data.isVerifiedKbMatch),
        suggestedCategoryId: data.suggestedCategoryId,
        suggestedDepartmentName: data.suggestedDepartmentName,
        requestDraft: data.requestDraft || null,
        showConvertToRequest:
          Boolean(currentUser?.role === 'student') && !data.requestDraft && data.intent !== 'track_request',
      };

      setMessages((prev) => [...prev, assistantMsg]);

      if (canPersistHistory && currentUser) {
        const isNewSession = !activeSessionId;
        const targetSessionId = activeSessionId || makeId('chat');
        const currentCount = messages.filter((m) => m.id !== 'welcome').length;
        const sessionTitle = queryText.slice(0, 80);

        if (isNewSession) {
          setActiveSessionId(targetSessionId);
        }

        void saveAiChatTurn({
          sessionId: targetSessionId,
          userUid: currentUser.uid,
          isNewSession,
          sessionTitle,
          language: respLang,
          currentMessageCount: currentCount,
          userMessage: { id: userMsgId, text: queryText },
          assistantMessage: {
            id: assistantMsgId,
            text: assistantMsg.text,
            intent: assistantMsg.intent,
            detectedTopic: assistantMsg.detectedTopic,
            responseLanguage: assistantMsg.responseLanguage,
            sourceLabel: assistantMsg.sourceLabel,
            matchedFaqIds: assistantMsg.matchedFaqIds,
            isVerifiedKbMatch: assistantMsg.isVerifiedKbMatch,
            suggestedCategoryId: assistantMsg.suggestedCategoryId,
            suggestedDepartmentName: assistantMsg.suggestedDepartmentName,
            requestDraft: assistantMsg.requestDraft,
          },
        })
          .then(() => {
            void fetchUserAiChatSessions(currentUser.uid).then((list) => setSessions(list));
          })
          .catch(() => {
            setErrorBanner({
              message: t(lang, 'chatSaveFailedNotice'),
              retryText: '',
            });
          });

        void logAiSuggestion({
          userUid: currentUser.uid,
          ticketId: userTickets[0]?.id,
          suggestionType: data.requestDraft ? 'draft' : 'faq',
          inputExcerpt: queryText,
          outputText: assistantMsg.text,
          suggestedCategoryId: assistantMsg.suggestedCategoryId,
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to reach assistant.';
      setErrorBanner({
        message: msg.includes('429') || msg.toLowerCase().includes('rate limit')
          ? t(lang, 'aiRateLimitError')
          : msg,
        retryText: queryText,
        modeHint,
      });
    } finally {
      sendingLockRef.current = false;
      setSending(false);
    }
  };

  /** Zero-quota direct lookup strictly against published AND admin-verified Knowledge Base entries (never fabricated AI). */
  const runDirectKbLookup = (queryText: string) => {
    const cleaned = queryText.trim();
    if (!cleaned) return;
    const hits = searchVerifiedKnowledgeBase(cleaned, faqs, 3);
    const hasMatch = hits.length > 0;
    const text = hasMatch
      ? hits
          .map((h) => {
            const art = h.article;
            const catLabel = getKbCategoryLabel(resolveKbCategoryKey(art), lang);
            const parts = [
              `• ${art.title} (${catLabel})`,
              getKbArticleContent(art),
              art.requiredDocuments ? `${t(lang, 'requiredDocsLabel')}: ${art.requiredDocuments}` : '',
              art.deadlineNote ? `${t(lang, 'deadlineNoteLabel')}: ${art.deadlineNote}` : '',
              art.officialSource ? `${t(lang, 'officialSourceLabel')}: ${art.officialSource}` : '',
            ].filter(Boolean);
            return parts.join('\n  ');
          })
          .join('\n\n')
      : t(lang, 'kbNoVerifiedMatch');

    const sourceLabel = hasMatch
      ? `${t(lang, 'kbCitationPrefix')} ${hits.map((h) => `${h.article.title} [${h.article.id}]`).join(', ')}`
      : undefined;

    const assistantMsg: ChatEntry = {
      id: makeId('kb'),
      role: 'assistant',
      text,
      createdAtMs: Date.now(),
      intent: hasMatch ? 'faq_answer' : 'unverified_fallback',
      responseLanguage: lang,
      sourceLabel,
      matchedFaqIds: hits.map((h) => h.article.id),
      isVerifiedKbMatch: hasMatch,
      isDirectKbLookup: hasMatch,
      showConvertToRequest: Boolean(currentUser?.role === 'student'),
    };
    setErrorBanner(null);
    setMessages((prev) => [...prev, assistantMsg]);
  };

  const starterPrompts = [
    {
      label: t(lang, 'quickTopicScholarship'),
      prompt:
        lang === 'az'
          ? 'Təqaüd haqqında məlumat verin'
          : lang === 'ru'
          ? 'Расскажите о правилах стипендии'
          : 'Provide information about scholarships',
      modeHint: 'faq',
    },
    {
      label: t(lang, 'quickTopicExams'),
      prompt:
        lang === 'az'
          ? 'İmtahan qaydaları və apelyasiya necə işləyir?'
          : lang === 'ru'
          ? 'Как работают правила экзаменов и апелляции?'
          : 'How do exam rules and grade appeals work?',
      modeHint: 'faq',
    },
    {
      label: t(lang, 'quickTopicAcademicDoc'),
      prompt:
        lang === 'az'
          ? 'Akademik arayış almaq üçün nə etməliyəm?'
          : lang === 'ru'
          ? 'Как получить академическую справку?'
          : 'How can I obtain an academic certificate?',
      modeHint: 'faq',
    },
    {
      label: t(lang, 'quickTopicTrack'),
      prompt:
        userTickets[0]
          ? `${userTickets[0].ticketNumber} statusu nədir?`
          : lang === 'az'
          ? 'Müraciətlərimin hazırkı statusunu göstər'
          : lang === 'ru'
          ? 'Покажи статус моих обращений'
          : 'Check the status of my requests',
      modeHint: 'track',
    },
    {
      label: t(lang, 'quickTopicCreate'),
      prompt:
        lang === 'az'
          ? 'Yeni rəsmi müraciət hazırlamaqda kömək et'
          : lang === 'ru'
          ? 'Помоги оформить новое официальное обращение'
          : 'Help me prepare a new official request',
      modeHint: 'create_request',
    },
    {
      label: t(lang, 'quickTopicContactStaff'),
      prompt:
        lang === 'az'
          ? 'Əməkdaşla əlaqə saxlamaq və universitet şöbələrinin əlaqə məlumatlarını göstər'
          : lang === 'ru'
          ? 'Как связаться с сотрудником и какие контакты отделов доступны?'
          : 'How can I contact university staff and departments?',
      modeHint: 'faq',
    },
  ];

  const displayedMessages: ChatEntry[] =
    messages.length > 0
      ? messages
      : [{ id: 'welcome', role: 'assistant', text: initialGreeting }];
  const isInitialEmpty = displayedMessages.length === 1 && displayedMessages[0].id === 'welcome';

  const containerClass =
    variant === 'desktop_panel'
      ? 'flex flex-col h-full bg-white border-l border-[#E2E8F0] relative'
      : variant === 'mobile_page'
      ? 'flex flex-col h-full bg-[#F4F7FA] relative'
      : 'flex flex-col h-[540px] w-[370px] max-w-[94vw] bg-white border border-[#E2E8F0] rounded-xl shadow-lg overflow-hidden relative';

  return (
    <div className={containerClass}>
      {/* Header */}
      <div
        className={
          variant === 'mobile_page'
            ? 'px-4 py-3 bg-[#0B1F3A] text-white flex items-center justify-between gap-2 shrink-0'
            : 'px-4 py-3 bg-white border-b border-[#E2E8F0] flex items-center justify-between gap-2 shrink-0'
        }
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
              variant === 'mobile_page' ? 'bg-white/15 text-white' : 'bg-[#0B1F3A] text-white'
            }`}
          >
            <Bot className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className={`text-[15px] font-bold truncate ${variant === 'mobile_page' ? 'text-white' : 'text-[#0F172A]'}`}>
              {t(lang, 'bduHelperTitle')}
            </div>
            <p className={`text-[11px] truncate ${variant === 'mobile_page' ? 'text-white/80' : 'text-[#64748B]'}`}>
              {t(lang, 'bduHelperStatus')}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={startNewChat}
            title={t(lang, 'newChatBtn')}
            aria-label={t(lang, 'newChatBtn')}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
              variant === 'mobile_page'
                ? 'bg-white/15 hover:bg-white/25 text-white'
                : 'bg-[#F4F7FA] hover:bg-[#E2E8F0] text-[#0B1F3A]'
            }`}
          >
            <Plus className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{t(lang, 'newChatBtn')}</span>
          </button>

          {canPersistHistory && (
            <button
              type="button"
              onClick={() => setHistoryOpen((v) => !v)}
              title={t(lang, 'chatHistoryBtn')}
              aria-label={t(lang, 'chatHistoryBtn')}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                historyOpen
                  ? 'bg-[#0E7490] text-white'
                  : variant === 'mobile_page'
                  ? 'bg-white/15 hover:bg-white/25 text-white'
                  : 'bg-[#F4F7FA] hover:bg-[#E2E8F0] text-[#0B1F3A]'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              {sessions.length > 0 && (
                <span className="font-mono-tabular text-[10px]">{sessions.length}</span>
              )}
            </button>
          )}

          {variant === 'floating' && onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close AI assistant"
              className="p-1 text-[#64748B] hover:text-[#0F172A]"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Offline / API Error Banner */}
      {(isOffline || errorBanner) && (
        <div className="px-3.5 py-2.5 bg-[#FEF2F2] border-b border-[#E2E8F0] text-[11px] text-[#B91C1C] flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-start gap-1.5 min-w-0 flex-1">
            {isOffline ? <WifiOff className="w-3.5 h-3.5 shrink-0 mt-0.5" /> : <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />}
            <span className="leading-snug">{isOffline ? t(lang, 'offlineBannerText') : errorBanner?.message}</span>
          </div>
          {errorBanner?.retryText && !isOffline && (
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => runDirectKbLookup(errorBanner.retryText)}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white text-[#0B1F3A] font-semibold hover:bg-[#F8FAFC] border border-[#A5F3FC]"
              >
                <BookOpen className="w-3 h-3" />
                <span>{t(lang, 'kbDirectSearchBtn')}</span>
              </button>
              <button
                type="button"
                disabled={sending}
                onClick={() => void sendMessage(errorBanner.retryText, errorBanner.modeHint, true)}
                className="px-2 py-0.5 rounded bg-white text-[#B91C1C] font-semibold hover:bg-[#F8FAFC] shrink-0 disabled:opacity-50"
              >
                {t(lang, 'retryBtn')}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Chat History Drawer */}
      {historyOpen && canPersistHistory ? (
        <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5 bg-[#F8FAFC]">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold text-[#0F172A]">{t(lang, 'chatHistoryTitle')}</h4>
            <button
              type="button"
              onClick={() => setHistoryOpen(false)}
              className="text-xs text-[#64748B] hover:text-[#0F172A]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {loadingSessions || loadingHistory ? (
            <div className="text-xs text-[#64748B] py-6 text-center">{t(lang, 'loadingText')}</div>
          ) : historyError ? (
            <div className="bg-[#FEF2F2]/60 border border-[#E2E8F0] rounded-xl p-4 text-center space-y-2">
              <p className="text-xs text-[#B91C1C]">{historyError}</p>
              {currentUser?.uid && (
                <button
                  type="button"
                  onClick={() => void loadUserSessions(currentUser.uid)}
                  className="px-3 py-1 rounded-lg bg-white border border-[#E2E8F0] text-[11px] font-semibold text-[#0B1F3A] hover:bg-[#F8FAFC]"
                >
                  {t(lang, 'retryBtn')}
                </button>
              )}
            </div>
          ) : sessions.length === 0 ? (
            <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 text-center text-xs text-[#64748B]">
              {t(lang, 'chatHistoryEmpty')}
            </div>
          ) : (
            <div className="space-y-2">
              {sessions.map((s) => {
                const isSelected = activeSessionId === s.id;
                const isConfirming = confirmDeleteSessionId === s.id;
                return (
                  <div
                    key={s.id}
                    className={`bg-white border rounded-xl p-3 space-y-1.5 transition-colors ${
                      isSelected ? 'border-[#0E7490]' : 'border-[#E2E8F0]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => void openSavedSession(s)}
                        className="text-left min-w-0 flex-1"
                      >
                        <div className="text-xs font-semibold text-[#0F172A] truncate">{s.title}</div>
                        <p className="text-[11px] text-[#64748B] truncate mt-0.5">{s.lastMessagePreview}</p>
                      </button>
                      {!isConfirming ? (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteSessionId(s.id)}
                          aria-label={t(lang, 'deleteBtn')}
                          className="p-1 text-[#64748B] hover:text-[#B91C1C] shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      ) : (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => void handleDeleteSession(s.id)}
                            className="px-2 py-0.5 rounded bg-[#C53030] text-white text-[10px] font-semibold"
                          >
                            {t(lang, 'deleteBtn')}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteSessionId(null)}
                            className="px-1.5 py-0.5 rounded bg-[#F4F7FA] text-[#0F172A] text-[10px]"
                          >
                            {t(lang, 'cancel')}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <>
          {/* Conversation Stream */}
          <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3.5">
            {displayedMessages.map((m, idx) => {
              const prevUser = displayedMessages.slice(0, idx).reverse().find((x) => x.role === 'user');
              return (
                <ChatMessage
                  key={m.id}
                  entry={m}
                  lang={lang}
                  variant={variant}
                  categories={categories}
                  departments={departments}
                  slaPolicies={slaPolicies}
                  canSubmitDirectly={currentUser?.role === 'student'}
                  submittingDraftId={submittingDraftId}
                  onConfirmDraft={handleConfirmDraftSubmit}
                  onFeedback={canPersistHistory ? handleFeedback : undefined}
                  onOpenTicket={onOpenTicket}
                  onOpenComposerFallback={(draft) => onPrefillRequest?.(draft.description, draft.categoryId)}
                  onConvertToRequest={
                    m.showConvertToRequest
                      ? () => {
                          if (onPrefillRequest) {
                            onPrefillRequest(prevUser?.text || '', m.suggestedCategoryId);
                          } else if (m.suggestedCategoryId && onStartRequestWithCategory) {
                            onStartRequestWithCategory(m.suggestedCategoryId);
                          }
                        }
                      : undefined
                  }
                />
              );
            })}

            {/* Initial 6 Quick Questions Showcase */}
            {isInitialEmpty && !sending && (
              <div className="pt-1 space-y-1.5">
                {starterPrompts.map((qb) => (
                  <button
                    key={qb.label}
                    type="button"
                    disabled={sending || isOffline}
                    onClick={() => void sendMessage(qb.prompt, qb.modeHint)}
                    className="w-full text-left px-3 py-2 rounded-xl bg-white border border-[#E2E8F0] hover:border-[#0E7490]/60 hover:bg-[#F8FAFC] text-[12px] font-medium text-[#0B1F3A] transition-colors flex items-center justify-between gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <span>{qb.label}</span>
                    <span className="text-[#0E7490] text-[11px]">→</span>
                  </button>
                ))}
              </div>
            )}

            {/* Animated AI Typing Indicator */}
            {sending && (
              <div className="flex justify-start">
                <div className="px-3.5 py-2.5 rounded-2xl bg-[#F1F5F9] text-[#64748B] text-[12px] flex items-center gap-2">
                  <span className="inline-flex gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#0E7490] animate-bounce" />
                    <span className="w-1.5 h-1.5 rounded-full bg-[#0E7490] animate-bounce [animation-delay:150ms]" />
                    <span className="w-1.5 h-1.5 rounded-full bg-[#0E7490] animate-bounce [animation-delay:300ms]" />
                  </span>
                  <span>{t(lang, 'aiThinkingText')}</span>
                </div>
              </div>
            )}
            <div ref={scrollEndRef} />
          </div>

          {/* Compact Quick Action Chips during active chat */}
          {!isInitialEmpty && (
            <div className={`px-4 py-2 flex flex-wrap gap-1.5 shrink-0 ${variant === 'mobile_page' ? 'bg-[#F4F7FA]' : 'bg-white border-t border-[#E2E8F0]/60'}`}>
              {starterPrompts.slice(0, 3).map((qb) => (
                <QuickActionButton
                  key={qb.label}
                  label={qb.label}
                  disabled={sending || isOffline}
                  onClick={() => void sendMessage(qb.prompt, qb.modeHint)}
                />
              ))}
            </div>
          )}

          {/* Bottom Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage();
            }}
            className="px-4 py-3 flex items-center gap-2 shrink-0 bg-white border-t border-[#E2E8F0]"
          >
            <input
              type="text"
              maxLength={2000}
              value={input}
              disabled={sending}
              onChange={(e) => setInput(e.target.value)}
              placeholder={variant === 'mobile_page' ? t(lang, 'writeMessagePlaceholder') : t(lang, 'aiAskPlaceholder')}
              className="flex-1 px-3 py-2 text-[13px] text-[#0F172A] placeholder:text-[#9CA3AF] bg-white border border-[#E2E8F0] rounded-lg focus:outline-none focus:border-[#0E7490] disabled:bg-[#F8FAFC]"
            />
            <button
              type="submit"
              disabled={sending || !input.trim() || isOffline}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0E7490] hover:bg-[#0891B2] text-white text-[13px] font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{sending ? t(lang, 'sendingBtn') : t(lang, 'sendBtn')}</span>
            </button>
          </form>
        </>
      )}
    </div>
  );
}
