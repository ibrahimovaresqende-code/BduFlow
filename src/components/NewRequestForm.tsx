import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Bot, Loader2, Paperclip, RefreshCw, Send, X } from 'lucide-react';
import { auth } from '../firebase';
import { getCatName, getDeptName, PRIORITY_LABELS, t } from '../i18n/translations';
import {
  createStudentTicket,
  formatTicketSubmitError,
  makeId,
  resolveRoutingForCategory,
} from '../services/firestoreService';
import type { Category, Department, Language, PriorityLevel, SlaPolicy, Ticket, UserProfile } from '../types';

interface NewRequestFormProps {
  student: UserProfile;
  categories: Category[];
  departments: Department[];
  slaPolicies: SlaPolicy[];
  existingTickets: Ticket[];
  enableDuplicateDetection?: boolean;
  confidenceThreshold?: number;
  lang: Language;
  initialCategoryId?: string;
  initialDescription?: string;
  onOpenExistingTicket?: (ticketId: string) => void;
  onRefreshCatalogs?: () => Promise<void>;
  onCreated: (ticket: Ticket) => void;
  onCancel: () => void;
}

const ALLOWED_EXT = ['.pdf', '.docx', '.jpg', '.jpeg', '.png'];

export function NewRequestForm({
  student,
  categories,
  departments,
  slaPolicies,
  existingTickets,
  enableDuplicateDetection = true,
  confidenceThreshold = 65,
  lang,
  initialCategoryId,
  initialDescription = '',
  onOpenExistingTicket,
  onRefreshCatalogs,
  onCreated,
  onCancel,
}: NewRequestFormProps) {
  const activeCategories = useMemo(() => categories.filter((c) => c.isActive === true), [categories]);

  const [title, setTitle] = useState('');
  const [categoryId, setCategoryId] = useState(
    (initialCategoryId && activeCategories.some((c) => c.id === initialCategoryId)
      ? initialCategoryId
      : activeCategories[0]?.id) || ''
  );
  const [description, setDescription] = useState(initialDescription);

  useEffect(() => {
    if (initialDescription) {
      setDescription(initialDescription);
    }
  }, [initialDescription]);

  useEffect(() => {
    if (initialCategoryId && activeCategories.some((c) => c.id === initialCategoryId)) {
      setCategoryId(initialCategoryId);
      return;
    }
    if (!activeCategories.some((c) => c.id === categoryId)) {
      setCategoryId(activeCategories[0]?.id || '');
    }
  }, [initialCategoryId, activeCategories, categoryId]);
  const [urgency, setUrgency] = useState<PriorityLevel>('normal');
  const [contactPhone, setContactPhone] = useState(student.phone || '');
  const [isConfidential, setIsConfidential] = useState(false);
  const [files, setFiles] = useState<File[]>([]);

  const [aiLoading, setAiLoading] = useState(false);
  const [aiHint, setAiHint] = useState<{ reason: string; tip: string; suggestedCatId: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [refreshingCats, setRefreshingCats] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const submittingRef = useRef(false);
  const aiLockRef = useRef(false);
  const aiSuggestCacheRef = useRef<Map<string, { suggestedCategoryId: string; reason: string; missingDetailsTip: string }>>(new Map());

  const selectedCategory = activeCategories.find((c) => c.id === categoryId) || activeCategories[0];
  const effectiveCategoryId = selectedCategory?.id || '';
  const routingPreview = selectedCategory
    ? resolveRoutingForCategory(selectedCategory, departments, slaPolicies, urgency)
    : null;
  const routedDeptObj = routingPreview
    ? departments.find((d) => d.id === routingPreview.departmentId)
    : undefined;

  const similarTickets = useMemo(() => {
    if (!enableDuplicateDetection) return [];
    const words = title
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w.length >= 4);
    if (!words.length) return [];
    return existingTickets
      .filter((tkt) => tkt.status !== 'resolved' && tkt.status !== 'rejected')
      .filter((tkt) => words.some((w) => tkt.title.toLowerCase().includes(w)))
      .slice(0, 2);
  }, [title, existingTickets, enableDuplicateDetection]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setErrorMsg('');
    const picked = Array.from(e.target.files || []);
    for (const f of picked) {
      const lower = f.name.toLowerCase();
      if (!ALLOWED_EXT.some((ext) => lower.endsWith(ext))) {
        setErrorMsg(`Unsupported format: ${f.name}. Allowed: PDF, DOCX, JPG, JPEG, PNG.`);
        return;
      }
      if (f.size > 10 * 1024 * 1024) {
        setErrorMsg(`File too large: ${f.name} (max 10 MB).`);
        return;
      }
    }
    setFiles((prev) => [...prev, ...picked].slice(0, 5));
  };

  const handleAiSuggestCategory = async () => {
    if ((!title.trim() && !description.trim()) || aiLoading || aiLockRef.current) return;
    const cacheKey = `${lang}::${title.trim().toLowerCase()}::${description.trim().toLowerCase()}`;
    const cached = aiSuggestCacheRef.current.get(cacheKey);
    if (cached) {
      if (cached.suggestedCategoryId) setCategoryId(cached.suggestedCategoryId);
      setAiHint({
        reason: cached.reason,
        tip: cached.missingDetailsTip,
        suggestedCatId: cached.suggestedCategoryId,
      });
      return;
    }

    aiLockRef.current = true;
    setAiLoading(true);
    setErrorMsg('');
    try {
      const idToken = await auth.currentUser?.getIdToken();
      const catPayload = activeCategories.map((c) => {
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
      const res = await fetch('/api/ai/suggest-category', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken || ''}`,
        },
        body: JSON.stringify({ title, description, language: lang, categories: catPayload }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (res.status === 429 || data.code === 'RATE_LIMIT_EXCEEDED') {
          throw new Error(t(lang, 'aiRateLimitError'));
        }
        throw new Error(data.error || 'Suggestion failed');
      }
      if (data.suggestedCategoryId) {
        setCategoryId(data.suggestedCategoryId);
      }
      const nextHint = {
        reason: data.reason || '',
        tip: data.missingDetailsTip || '',
        suggestedCatId: data.suggestedCategoryId || '',
      };
      aiSuggestCacheRef.current.set(cacheKey, {
        suggestedCategoryId: data.suggestedCategoryId || '',
        reason: nextHint.reason,
        missingDetailsTip: nextHint.tip,
      });
      setAiHint(nextHint);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'AI suggestion failed');
    } finally {
      aiLockRef.current = false;
      setAiLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;
    setErrorMsg('');
    if (!selectedCategory) {
      setErrorMsg(t(lang, 'noActiveCategoriesError'));
      return;
    }
    if (title.trim().length < 4) {
      setErrorMsg(formatTicketSubmitError(new Error('TITLE_TOO_SHORT'), lang));
      return;
    }
    if (description.trim().length < 10) {
      setErrorMsg(formatTicketSubmitError(new Error('DESCRIPTION_TOO_SHORT'), lang));
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    try {
      const idToken = await auth.currentUser?.getIdToken();
      const preTicketId = makeId('uploadref');
      const uploadedFiles: Array<{ fileId: string; fileName: string; mimeType: string; sizeBytes: number }> = [];

      for (const f of files) {
        const formData = new FormData();
        formData.append('ticketId', preTicketId);
        formData.append('file', f);
        const upRes = await fetch('/api/attachments', {
          method: 'POST',
          headers: { Authorization: `Bearer ${idToken || ''}` },
          body: formData,
        });
        const upJson = await upRes.json();
        if (!upRes.ok) throw new Error(upJson.error || `Failed to upload ${f.name}`);
        uploadedFiles.push(upJson);
      }

      const created = await createStudentTicket({
        student,
        title,
        description,
        category: selectedCategory,
        departments,
        slaPolicies,
        urgency,
        contactEmail: student.email,
        contactPhone,
        isConfidential,
        aiSuggestedCategoryId: aiHint?.suggestedCatId || '',
        confidenceThreshold,
        uploadedFiles,
      });

      onCreated(created);
    } catch (err) {
      setErrorMsg(formatTicketSubmitError(err, lang));
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-3xl bg-white border border-[#E2E8F0] rounded-xl p-6">
      <div className="flex items-center justify-between gap-4 mb-5">
        <h2 className="text-[18px] font-bold text-[#0F172A]">{t(lang, 'newRequestTitle')}</h2>
        <button
          type="button"
          onClick={onCancel}
          className="text-xs font-medium text-[#64748B] hover:text-[#0F172A]"
        >
          {t(lang, 'cancel')}
        </button>
      </div>

      {activeCategories.length === 0 && !errorMsg && (
        <div className="mb-4 p-3 rounded-lg bg-[#FEF3C7]/80 border border-[#FDE68A] text-xs text-[#92400E] flex flex-wrap items-center justify-between gap-2">
          <span>{t(lang, 'noActiveCategoriesError')}</span>
          {onRefreshCatalogs && (
            <button
              type="button"
              disabled={refreshingCats}
              onClick={async () => {
                setRefreshingCats(true);
                try {
                  await onRefreshCatalogs();
                } finally {
                  setRefreshingCats(false);
                }
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white border border-[#FDE68A] text-[#92400E] font-semibold hover:bg-[#F8FAFC] disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3 h-3 ${refreshingCats ? 'animate-spin' : ''}`} />
              <span>{t(lang, 'refreshCategoriesBtn')}</span>
            </button>
          )}
        </div>
      )}
      {errorMsg && (
        <div className="mb-4 p-3 rounded-lg bg-[#FEF2F2] text-xs text-[#B91C1C]">
          {errorMsg}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-semibold text-[#0F172A] mb-1">
            {t(lang, 'requestTitleLabel')}
          </label>
          <input
            type="text"
            required
            maxLength={180}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={t(lang, 'requestTitlePlaceholder')}
            className="w-full px-3.5 py-2.5 text-sm border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A] focus:outline-none focus:border-[#0E7490]"
          />
        </div>

        {similarTickets.length > 0 && (
          <div className="p-3.5 rounded-lg bg-[#FEF3C7]/70 text-xs text-[#B45309]">
            <div className="flex items-center gap-2 font-semibold mb-1">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{t(lang, 'similarWarningTitle')}</span>
            </div>
            <ul className="space-y-1.5 pl-6 list-disc">
              {similarTickets.map((st) => (
                <li key={st.id} className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    <span className="font-mono-tabular font-semibold">{st.ticketNumber}</span> — {st.title}
                  </span>
                  {onOpenExistingTicket && (
                    <button
                      type="button"
                      onClick={() => onOpenExistingTicket(st.id)}
                      className="text-[11px] font-semibold text-[#0E7490] hover:underline"
                    >
                      {t(lang, 'openExistingTicketBtn')}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-[#0F172A] mb-1">
              {t(lang, 'requestCategoryLabel')}
            </label>
            <select
              value={effectiveCategoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              disabled={activeCategories.length === 0}
              className="w-full px-3.5 py-2.5 text-sm border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A] disabled:bg-[#F8FAFC] disabled:text-[#64748B]"
            >
              {activeCategories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {getCatName(cat, lang)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#0F172A] mb-1">
              {t(lang, 'urgencyLabel')}
            </label>
            <select
              value={urgency}
              onChange={(e) => setUrgency(e.target.value as PriorityLevel)}
              className="w-full px-3.5 py-2.5 text-sm border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A]"
            >
              {(['low', 'normal', 'high', 'urgent'] as PriorityLevel[]).map((lvl) => (
                <option key={lvl} value={lvl}>
                  {PRIORITY_LABELS[lang][lvl]}
                </option>
              ))}
            </select>
          </div>
        </div>

        {routingPreview && (
          <div className="px-4 py-2.5 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2 text-xs">
            <div>
              <span className="text-[#64748B] mr-1.5">{t(lang, 'autoRoutingPreview')}</span>
              <span className="font-semibold text-[#0F172A]">
                {routedDeptObj ? getDeptName(routedDeptObj, lang) : t(lang, 'adminReviewQueue')}
              </span>
            </div>
            <span className="font-mono-tabular text-[#64748B]">SLA: {routingPreview.slaTargetHours}h</span>
          </div>
        )}

        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="text-xs font-semibold text-[#0F172A]">
              {t(lang, 'requestDescLabel')}
            </label>
            <button
              type="button"
              disabled={aiLoading || (!title.trim() && !description.trim())}
              onClick={handleAiSuggestCategory}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0E7490] hover:underline disabled:opacity-40"
            >
              <Bot className="w-3.5 h-3.5" />
              <span>{aiLoading ? '...' : t(lang, 'aiSuggestCatBtn')}</span>
            </button>
          </div>
          <textarea
            required
            rows={4}
            maxLength={4000}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={t(lang, 'requestDescPlaceholder')}
            className="w-full px-3.5 py-2.5 text-sm border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A] focus:outline-none focus:border-[#0E7490]"
          />
        </div>

        {aiHint && (
          <div className="p-3.5 rounded-xl bg-[#F1F5F9] text-xs text-[#0F172A] space-y-1">
            <div className="font-semibold text-[#0B1F3A]">{t(lang, 'aiSuggestionBadge')}</div>
            {aiHint.reason && <p>{aiHint.reason}</p>}
            {aiHint.tip && <p className="text-[#64748B]">{aiHint.tip}</p>}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
          <div>
            <label className="block text-xs font-semibold text-[#0F172A] mb-1">
              {t(lang, 'contactInfoLabel')}
            </label>
            <input
              type="text"
              maxLength={40}
              value={contactPhone}
              onChange={(e) => setContactPhone(e.target.value)}
              placeholder="+994 50 000 00 00"
              className="w-full px-3.5 py-2 text-sm border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A]"
            />
          </div>

          <label className="flex items-start gap-2 text-xs text-[#64748B] pt-4">
            <input
              type="checkbox"
              checked={isConfidential}
              onChange={(e) => setIsConfidential(e.target.checked)}
              className="mt-0.5 rounded border-[#E2E8F0]"
            />
            <span>{t(lang, 'confidentialLabel')}</span>
          </label>
        </div>

        <div>
          <label className="block text-xs font-semibold text-[#0F172A] mb-1">
            {t(lang, 'attachmentsLabel')}
          </label>
          <label className="flex items-center justify-center gap-2 px-4 py-3.5 border border-dashed border-[#E2E8F0] rounded-lg cursor-pointer hover:bg-[#F8FAFC] text-xs text-[#64748B]">
            <Paperclip className="w-4 h-4" />
            <span>Select PDF, DOCX, JPG, or PNG files</span>
            <input
              type="file"
              multiple
              accept=".pdf,.docx,.jpg,.jpeg,.png"
              onChange={handleFileChange}
              className="hidden"
            />
          </label>
          {files.length > 0 && (
            <ul className="mt-2 space-y-1.5">
              {files.map((f, idx) => (
                <li
                  key={`${f.name}-${idx}`}
                  className="flex items-center justify-between px-3 py-1.5 text-xs bg-[#F8FAFC] rounded border border-[#E2E8F0] text-[#0F172A]"
                >
                  <span className="truncate">{f.name} ({Math.ceil(f.size / 1024)} KB)</span>
                  <button
                    type="button"
                    onClick={() => setFiles((prev) => prev.filter((_, i) => i !== idx))}
                    className="text-[#64748B] hover:text-[#B91C1C] ml-2"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="px-3.5 py-2.5 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-xs font-medium flex items-start gap-2"
          >
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="flex items-center justify-end gap-3 pt-4 border-t border-[#E2E8F0]">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 text-sm font-medium border border-[#E2E8F0] rounded-lg text-[#0F172A] hover:bg-[#F8FAFC]"
          >
            {t(lang, 'cancel')}
          </button>
          <button
            type="submit"
            disabled={submitting || activeCategories.length === 0}
            className="inline-flex items-center gap-2 px-5 py-2 text-sm font-semibold text-white bg-[#0B1F3A] rounded-lg hover:bg-[#102A4C] transition-colors disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>{t(lang, 'sendingBtn')}</span>
              </>
            ) : (
              <>
                <Send className="w-4 h-4" />
                <span>{t(lang, 'submitTicketBtn')}</span>
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
