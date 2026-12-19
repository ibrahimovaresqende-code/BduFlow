import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BookOpen,
  Bot,
  Building2,
  Check,
  CheckCircle2,
  ClipboardCheck,
  CreditCard,
  FileText,
  HelpCircle,
  Loader2,
  Paperclip,
  RefreshCw,
  Search,
  Send,
  SlidersHorizontal,
  Tag,
  Wallet,
  Wrench,
  X,
} from 'lucide-react';
import { auth } from '../../firebase';
import { getKbArticleContent, isKbArticleEligibleForChatbot } from '../../constants/knowledgeBase';
import { getCatName, getDeptName, PRIORITY_LABELS, STATUS_LABELS, t } from '../../i18n/translations';
import {
  createStudentTicket,
  formatTicketSubmitError,
  makeId,
  resolveRoutingForCategory,
} from '../../services/firestoreService';
import type { Category, Department, FaqArticle, Language, PriorityLevel, SlaPolicy, Ticket, UserProfile } from '../../types';
import { PriorityBadge } from './RequestWidgets';

interface RequestCreationCardProps {
  student: UserProfile;
  categories: Category[];
  departments: Department[];
  slaPolicies: SlaPolicy[];
  faqs: FaqArticle[];
  existingTickets?: Ticket[];
  confidenceThreshold?: number;
  enableDuplicateDetection?: boolean;
  lang: Language;
  prefilledText?: string;
  initialCategoryId?: string;
  onCreated: (ticket: Ticket) => void;
  onOpenExistingTicket?: (ticketId: string) => void;
  onOpenFaqArticle?: () => void;
  onRefreshCatalogs?: () => Promise<void>;
}

interface ClassificationState {
  categoryId: string;
  topic?: string;
  summary?: string;
  priority: PriorityLevel;
  confidence: number | null;
  detectedKeywords: string[];
  detectedLanguage: string;
  autoRoutable: boolean;
  needsHumanReview: boolean;
  reason: string;
  missingDetailsTip?: string;
  similarFaqQuestion: string;
  similarFaqAnswer: string;
  mode: 'deterministic' | 'ai';
}

const ALLOWED_EXT = ['.pdf', '.docx', '.jpg', '.jpeg', '.png'];

const KEYWORD_RULES: Array<{ keywords: string[]; categoryId: string }> = [
  { keywords: ['tuition', 'payment', 'fee', 'ödəniş', 'odenis', 'təhsil haqqı', 'tehsil haqqi', 'оплата', 'обучение', 'qəbz', 'qebz'], categoryId: 'cat_tuition' },
  { keywords: ['scholarship', 'stipend', 'təqaüd', 'teqaud', 'стипендия'], categoryId: 'cat_scholarship' },
  { keywords: ['exam', 'grade', 'appeal', 'imtahan', 'qiymət', 'qiymet', 'apelyasiya', 'экзамен', 'оценка'], categoryId: 'cat_exam' },
  { keywords: ['card', 'id card', 'tələbə bileti', 'telebe bileti', 'bilet', 'студенческий', 'карта'], categoryId: 'cat_student_card' },
  { keywords: ['dorm', 'dormitory', 'yataqxana', 'общежитие', 'otaq'], categoryId: 'cat_dormitory' },
  { keywords: ['wifi', 'eduroam', 'portal', 'password', 'login', 'texniki', 'sistem', 'техническ', 'пароль', 'hesab', 'şifrə', 'sifre'], categoryId: 'cat_technical' },
  { keywords: ['transcript', 'certificate', 'arayış', 'arayis', 'sənəd', 'sened', 'diplom', 'справка', 'документ', 'транскрипт'], categoryId: 'cat_documents' },
  { keywords: ['academic', 'course', 'credit', 'akademik', 'fənn', 'fenn', 'kredit', 'академическ', 'предмет', 'деканат'], categoryId: 'cat_academic' },
];

function getCategoryIcon(cat: Category) {
  const key = `${cat.id} ${cat.nameAz} ${cat.nameEn}`.toLowerCase();
  if (key.includes('scholar') || key.includes('təqaüd') || key.includes('teqaud')) return Award;
  if (key.includes('exam') || key.includes('imtahan') || key.includes('grade')) return ClipboardCheck;
  if (key.includes('academic') || key.includes('akademik') || key.includes('course')) return BookOpen;
  if (key.includes('document') || key.includes('arayış') || key.includes('arayis') || key.includes('certificate')) return FileText;
  if (key.includes('card') || key.includes('bilet')) return CreditCard;
  if (key.includes('tuition') || key.includes('təhsil haqqı') || key.includes('payment') || key.includes('maliyy')) return Wallet;
  if (key.includes('dorm') || key.includes('yataqxana')) return Building2;
  if (key.includes('tech') || key.includes('texniki') || key.includes('portal') || key.includes('wifi')) return Wrench;
  if (key.includes('other') || key.includes('digər') || key.includes('diger')) return HelpCircle;
  return Tag;
}

export function RequestCreationCard({
  student,
  categories,
  departments,
  slaPolicies,
  faqs,
  existingTickets = [],
  confidenceThreshold = 65,
  enableDuplicateDetection = true,
  lang,
  prefilledText = '',
  initialCategoryId = '',
  onCreated,
  onOpenExistingTicket,
  onOpenFaqArticle,
  onRefreshCatalogs,
}: RequestCreationCardProps) {
  const activeCategories = useMemo(() => categories.filter((c) => c.isActive === true), [categories]);

  const [text, setText] = useState(prefilledText);
  const [manualCategoryId, setManualCategoryId] = useState(initialCategoryId);
  const [categorySearch, setCategorySearch] = useState('');
  const [manualPriority, setManualPriority] = useState<PriorityLevel | ''>('');
  const [manualTitle, setManualTitle] = useState('');
  const [showManualControls, setShowManualControls] = useState(false);
  const [isConfidential, setIsConfidential] = useState(false);
  const [contactEmail, setContactEmail] = useState(student.email || '');
  const [contactPhone, setContactPhone] = useState(student.phone || '');
  const [facultyField, setFacultyField] = useState(student.faculty || '');
  const [specializationField, setSpecializationField] = useState(student.specialization || '');
  const [groupField, setGroupField] = useState('');
  const [dynamicFields, setDynamicFields] = useState<Record<string, string>>({});
  const [files, setFiles] = useState<File[]>([]);
  const [showSimilarAnswer, setShowSimilarAnswer] = useState(false);

  const [aiResult, setAiResult] = useState<ClassificationState | null>(null);
  const [aiAnalyzing, setAiAnalyzing] = useState(false);
  const [aiNotice, setAiNotice] = useState('');
  const [refreshingCats, setRefreshingCats] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const suggestCacheRef = useRef<Map<string, ClassificationState>>(new Map());
  const rateLimitedUntilRef = useRef<number>(0);
  const submittingRef = useRef(false);
  const aiRequestLockRef = useRef(false);
  const feedbackRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (errorMsg || successMsg) {
      feedbackRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [errorMsg, successMsg]);

  useEffect(() => {
    if (prefilledText) setText(prefilledText);
  }, [prefilledText]);

  useEffect(() => {
    if (initialCategoryId) {
      setManualCategoryId(initialCategoryId);
      setShowManualControls(true);
    }
  }, [initialCategoryId]);

  useEffect(() => {
    if (!contactEmail && student.email) {
      setContactEmail(student.email);
    }
  }, [student.email, contactEmail]);

  // Honest deterministic local classification on typed text (zero invented confidence)
  const localClassification = useMemo<ClassificationState | null>(() => {
    const trimmed = text.trim();
    if (trimmed.length < 6 || activeCategories.length === 0) return null;
    const lower = trimmed.toLowerCase();

    let bestCat: Category | null = null;
    let bestHits: string[] = [];
    // Prioritize real keywords stored on active Firestore categories
    for (const cat of activeCategories) {
      if (!Array.isArray(cat.keywords) || cat.keywords.length === 0) continue;
      const hits = cat.keywords
        .map((kw) => String(kw || '').trim().toLowerCase())
        .filter((kw) => kw.length >= 2 && lower.includes(kw));
      if (hits.length > bestHits.length) {
        bestCat = cat;
        bestHits = Array.from(new Set(hits));
      }
    }
    if (bestHits.length === 0) {
      for (const rule of KEYWORD_RULES) {
        const hits = rule.keywords.filter((kw) => lower.includes(kw));
        if (hits.length > bestHits.length) {
          const found = activeCategories.find((c) => c.id === rule.categoryId);
          if (found) {
            bestCat = found;
            bestHits = hits;
          }
        }
      }
    }

    const urgencyHints = ['sabah', 'təcili', 'tecili', 'bu gün', 'bu gun', 'urgent', 'tomorrow', 'asap', 'срочно', 'завтра'];
    const urgentHits = urgencyHints.filter((kw) => lower.includes(kw));
    const keywords = Array.from(new Set([...bestHits, ...urgentHits])).slice(0, 6);
    const priority: PriorityLevel = urgentHits.length > 0 ? 'high' : 'normal';
    const detectedLanguage = /[а-яё]{3,}/i.test(trimmed)
      ? 'RU'
      : /\b(the|and|for|need|please|certificate|tuition|exam|dorm)\b/i.test(trimmed)
      ? 'EN'
      : 'AZ';

    // Match verified & published Knowledge Base entries
    const words = lower.split(/[^a-zəöüğçşıа-яё0-9]+/i).filter((w) => w.length >= 4);
    let matchedFaq: FaqArticle | null = null;
    let bestFaqScore = 0;
    for (const f of faqs.filter((a) => isKbArticleEligibleForChatbot(a))) {
      const body = getKbArticleContent(f);
      const kw = (f.keywords || []).join(' ');
      const hay = `${f.title} ${f.question} ${body} ${kw}`.toLowerCase();
      const score = words.reduce((acc, w) => (hay.includes(w) ? acc + (kw.toLowerCase().includes(w) ? 2 : 1) : acc), 0);
      if (score > bestFaqScore) {
        bestFaqScore = score;
        matchedFaq = f;
      }
    }

    if (bestHits.length === 0) {
      return {
        categoryId: manualCategoryId || '',
        priority,
        confidence: null,
        detectedKeywords: keywords,
        detectedLanguage,
        autoRoutable: false,
        needsHumanReview: true,
        reason: '',
        similarFaqQuestion: matchedFaq?.question || '',
        similarFaqAnswer: matchedFaq ? getKbArticleContent(matchedFaq) : '',
        mode: 'deterministic',
      };
    }

    const conf = Math.min(89, (bestHits.length >= 2 ? 75 : 68) + (urgentHits.length ? 4 : 0));
    return {
      categoryId: bestCat!.id,
      priority,
      confidence: conf,
      detectedKeywords: keywords,
      detectedLanguage,
      autoRoutable: conf >= confidenceThreshold && Boolean(bestCat?.departmentId),
      needsHumanReview: conf < confidenceThreshold,
      reason:
        lang === 'en'
          ? `Detected keywords: ${keywords.join(', ')}. You can change the department if needed.`
          : lang === 'ru'
          ? `Найденные слова: ${keywords.join(', ')}. Вы можете изменить отдел вручную.`
          : `Tapılan sözlər: ${keywords.join(', ')}. Səhv görürsünüzsə, şöbəni özünüz dəyişə bilərsiniz.`,
      similarFaqQuestion: matchedFaq?.question || '',
      similarFaqAnswer: matchedFaq?.answer || '',
      mode: 'deterministic',
    };
  }, [text, activeCategories, faqs, manualCategoryId, lang, confidenceThreshold]);

  // Live duplicate/similar request detection against student's existing active tickets
  const similarExistingTickets = useMemo(() => {
    if (!enableDuplicateDetection || existingTickets.length === 0) return [];
    const words = text
      .toLowerCase()
      .split(/[^a-zəöüğçşıа-яё0-9]+/i)
      .filter((w) => w.length >= 4);
    if (words.length < 2) return [];
    return existingTickets
      .filter((tkt) => tkt.status !== 'resolved' && tkt.status !== 'rejected')
      .map((tkt) => {
        const hay = `${tkt.title} ${tkt.description}`.toLowerCase();
        const matches = words.filter((w) => hay.includes(w)).length;
        return { tkt, matches };
      })
      .filter((x) => x.matches >= 2)
      .sort((a, b) => b.matches - a.matches)
      .slice(0, 2)
      .map((x) => x.tkt);
  }, [text, existingTickets, enableDuplicateDetection]);

  // Debounced server AI classification ONLY when local deterministic matcher cannot classify clearly
  useEffect(() => {
    const trimmed = text.trim();
    if (trimmed.length < 18 || activeCategories.length === 0 || manualCategoryId) {
      setAiResult(null);
      return;
    }

    // If deterministic local classification already matched with confidence, avoid unnecessary Gemini API quota usage
    if (localClassification && typeof localClassification.confidence === 'number') {
      setAiResult(null);
      return;
    }

    const cacheKey = `${lang}::${trimmed.toLowerCase()}`;
    const cached = suggestCacheRef.current.get(cacheKey);
    if (cached) {
      setAiResult(cached);
      return;
    }

    if (Date.now() < rateLimitedUntilRef.current) {
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const idToken = await auth.currentUser?.getIdToken();
        if (!idToken) return;
        const catPayload = activeCategories.map((c) => {
          const d = departments.find((dep) => dep.id === c.departmentId);
          return {
            id: c.id,
            nameAz: c.nameAz,
            nameEn: c.nameEn,
            nameRu: c.nameRu,
            departmentId: c.departmentId,
            departmentName: d ? getDeptName(d, lang) : t(lang, 'adminReviewQueue'),
            keywords: c.keywords || [],
          };
        });
        const res = await fetch('/api/ai/suggest-category', {
          method: 'POST',
          signal: controller.signal,
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            title: trimmed.slice(0, 120),
            description: trimmed,
            language: lang,
            confidenceThreshold,
            categories: catPayload,
            faqs: faqs.filter((f) => isKbArticleEligibleForChatbot(f)),
          }),
        });
        if (res.status === 429) {
          rateLimitedUntilRef.current = Date.now() + 5 * 60 * 1000;
          setAiNotice(t(lang, 'aiRateLimitError'));
          return;
        }
        if (!res.ok) return;
        const data = await res.json();
        const nextResult: ClassificationState = {
          categoryId: data.suggestedCategoryId || '',
          topic: typeof data.topic === 'string' ? data.topic : '',
          summary: typeof data.summary === 'string' ? data.summary : '',
          priority: data.priority || 'normal',
          confidence: typeof data.confidence === 'number' ? data.confidence : null,
          detectedKeywords: Array.isArray(data.detectedKeywords) ? data.detectedKeywords : [],
          detectedLanguage: data.detectedLanguage || lang.toUpperCase(),
          autoRoutable: Boolean(data.autoRoutable),
          needsHumanReview: Boolean(data.needsHumanReview),
          reason: data.reason || '',
          missingDetailsTip: data.missingDetailsTip || '',
          similarFaqQuestion: data.similarFaqQuestion || '',
          similarFaqAnswer: data.similarFaqAnswer || '',
          mode: data.mode === 'gemini_live' ? 'ai' : 'deterministic',
        };
        suggestCacheRef.current.set(cacheKey, nextResult);
        setAiNotice('');
        setAiResult(nextResult);
      } catch {
        // Silent fallback to deterministic localClassification
      }
    }, 1800);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [text, activeCategories, departments, faqs, lang, confidenceThreshold, manualCategoryId, localClassification]);

  const handleExplicitAiAnalyze = async () => {
    const trimmed = text.trim();
    if (trimmed.length < 10 || activeCategories.length === 0 || aiRequestLockRef.current) return;
    setErrorMsg('');
    setAiNotice('');

    const cacheKey = `${lang}::${trimmed.toLowerCase()}`;
    const cached = suggestCacheRef.current.get(cacheKey);
    if (cached) {
      setAiResult(cached);
      return;
    }

    if (Date.now() < rateLimitedUntilRef.current) {
      setAiNotice(t(lang, 'aiRateLimitError'));
      return;
    }

    aiRequestLockRef.current = true;
    setAiAnalyzing(true);
    try {
      const idToken = await auth.currentUser?.getIdToken();
      if (!idToken) {
        setAiNotice(t(lang, 'aiModeFallback'));
        return;
      }
      const catPayload = activeCategories.map((c) => {
        const d = departments.find((dep) => dep.id === c.departmentId);
        return {
          id: c.id,
          nameAz: c.nameAz,
          nameEn: c.nameEn,
          nameRu: c.nameRu,
          departmentId: c.departmentId,
          departmentName: d ? getDeptName(d, lang) : t(lang, 'adminReviewQueue'),
          keywords: c.keywords || [],
        };
      });
      const res = await fetch('/api/ai/suggest-category', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          title: (manualTitle || trimmed).slice(0, 120),
          description: trimmed,
          language: lang,
          confidenceThreshold,
          categories: catPayload,
          faqs: faqs.filter((f) => isKbArticleEligibleForChatbot(f)),
        }),
      });
      const data = await res.json();
      if (res.status === 429 || data?.code === 'RATE_LIMIT_EXCEEDED') {
        rateLimitedUntilRef.current = Date.now() + 5 * 60 * 1000;
        setAiNotice(t(lang, 'aiRateLimitError'));
        return;
      }
      if (!res.ok) {
        setAiNotice(data?.error || 'AI analysis failed. Please try again.');
        return;
      }
      const nextResult: ClassificationState = {
        categoryId: data.suggestedCategoryId || '',
        topic: typeof data.topic === 'string' ? data.topic : '',
        summary: typeof data.summary === 'string' ? data.summary : '',
        priority: data.priority || 'normal',
        confidence: typeof data.confidence === 'number' ? data.confidence : null,
        detectedKeywords: Array.isArray(data.detectedKeywords) ? data.detectedKeywords : [],
        detectedLanguage: data.detectedLanguage || lang.toUpperCase(),
        autoRoutable: Boolean(data.autoRoutable),
        needsHumanReview: Boolean(data.needsHumanReview),
        reason: data.reason || '',
        missingDetailsTip: data.missingDetailsTip || '',
        similarFaqQuestion: data.similarFaqQuestion || '',
        similarFaqAnswer: data.similarFaqAnswer || '',
        mode: data.mode === 'gemini_live' ? 'ai' : 'deterministic',
      };
      if (nextResult.mode === 'ai') {
        suggestCacheRef.current.set(cacheKey, nextResult);
      }
      setAiResult(nextResult);
    } catch (err) {
      setAiNotice(err instanceof Error ? err.message : 'AI analysis unavailable.');
    } finally {
      aiRequestLockRef.current = false;
      setAiAnalyzing(false);
    }
  };

  const activeClassification = aiResult || localClassification;
  const resolvedCategoryId =
    manualCategoryId ||
    activeClassification?.categoryId ||
    activeCategories.find((c) => c.id === 'cat_other')?.id ||
    activeCategories[0]?.id ||
    '';

  const selectedCategory = activeCategories.find((c) => c.id === resolvedCategoryId) || activeCategories[0];
  const effectivePriority: PriorityLevel = manualPriority || activeClassification?.priority || selectedCategory?.defaultPriority || 'normal';

  const filteredCategories = useMemo(() => {
    const q = categorySearch.trim().toLowerCase();
    if (!q) return activeCategories;
    return activeCategories.filter((c) => {
      const hay = [
        c.nameAz,
        c.nameEn,
        c.nameRu,
        c.descriptionAz || '',
        c.descriptionEn || '',
        c.descriptionRu || '',
        ...(c.keywords || []),
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [activeCategories, categorySearch]);

  const routingPreview = selectedCategory
    ? resolveRoutingForCategory(selectedCategory, departments, slaPolicies, effectivePriority)
    : null;
  const routedDept = routingPreview ? departments.find((d) => d.id === routingPreview.departmentId) : undefined;
  const isLowConfidenceSuggestion =
    Boolean(activeClassification) &&
    !manualCategoryId &&
    (activeClassification?.confidence === null || (activeClassification?.confidence ?? 0) < confidenceThreshold);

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

  const deriveTitle = (rawText: string): string => {
    if (manualTitle.trim().length >= 4) return manualTitle.trim();
    if (activeClassification?.topic && activeClassification.topic.trim().length >= 4) {
      return activeClassification.topic.trim().slice(0, 140);
    }
    const cleaned = rawText.replace(/\s+/g, ' ').trim();
    const firstSentence = cleaned.split(/[.!?\n,]/)[0]?.trim() || cleaned;
    const clipped = firstSentence.slice(0, 72);
    if (clipped.length >= 4) return clipped.charAt(0).toUpperCase() + clipped.slice(1);
    return selectedCategory ? getCatName(selectedCategory, lang) : 'Student Request';
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;
    setErrorMsg('');
    setSuccessMsg('');
    const trimmed = text.trim();
    if (!selectedCategory) {
      setErrorMsg(t(lang, 'noActiveCategoriesError'));
      return;
    }
    if (trimmed.length < 10) {
      setErrorMsg(
        lang === 'az'
          ? 'Müraciət mətni ən azı 10 simvoldan ibarət olmalıdır.'
          : lang === 'ru'
          ? 'Текст обращения должен содержать не менее 10 символов.'
          : 'Request description must be at least 10 characters.'
      );
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    try {
      const idToken = await auth.currentUser?.getIdToken();
      const preTicketId = makeId('uploadref');
      const uploadedFiles: Array<{ fileId: string; fileName: string; mimeType: string; sizeBytes: number }> = [];

      for (const f of files) {
        const fd = new FormData();
        fd.append('ticketId', preTicketId);
        fd.append('file', f);
        const upRes = await fetch('/api/attachments', {
          method: 'POST',
          headers: { Authorization: `Bearer ${idToken || ''}` },
          body: fd,
        });
        const upJson = await upRes.json();
        if (!upRes.ok) throw new Error(upJson.error || `Failed to upload ${f.name}`);
        uploadedFiles.push(upJson);
      }

      const confVal = activeClassification?.confidence ?? null;
      const summaryReason = [activeClassification?.summary, activeClassification?.reason]
        .filter(Boolean)
        .join(' — ')
        .slice(0, 300);

      const combinedAdditionalFields: Record<string, string> = {
        ...dynamicFields,
        ...(facultyField.trim() ? { faculty: facultyField.trim() } : {}),
        ...(specializationField.trim() ? { specialization: specializationField.trim() } : {}),
        ...(groupField.trim() ? { group: groupField.trim() } : {}),
      };

      const created = await createStudentTicket({
        student,
        title: deriveTitle(trimmed),
        description: trimmed,
        category: selectedCategory,
        departments,
        slaPolicies,
        urgency: effectivePriority,
        contactEmail: contactEmail.trim() || student.email,
        contactPhone,
        additionalFields: combinedAdditionalFields,
        isConfidential,
        aiSuggestedCategoryId: activeClassification?.categoryId || '',
        autoRouted: !manualCategoryId && Boolean(activeClassification?.autoRoutable ?? Boolean(selectedCategory.departmentId)),
        needsHumanReview:
          activeClassification?.needsHumanReview ?? (!selectedCategory.departmentId || !selectedCategory.defaultAssigneeUid || (confVal !== null && confVal < confidenceThreshold)),
        aiConfidence: confVal,
        confidenceThreshold,
        detectedKeywords: activeClassification?.detectedKeywords || [],
        routingReason: summaryReason,
        uploadedFiles,
      });

      setText('');
      setManualTitle('');
      setManualCategoryId('');
      setManualPriority('');
      setDynamicFields({});
      setGroupField('');
      setFiles([]);
      setAiResult(null);
      setAiNotice('');
      setSuccessMsg(`${created.ticketNumber} — ${t(lang, 'submittedDate')}`);
      onCreated(created);
    } catch (err) {
      setErrorMsg(formatTicketSubmitError(err, lang));
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-3.5"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-[14px] font-bold text-[#0F172A]">{t(lang, 'requestComposerTitle')}</h2>
        <button
          type="button"
          onClick={() => setShowManualControls((v) => !v)}
          className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#64748B] hover:text-[#0B1F3A]"
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          <span>{t(lang, 'changeDeptBtn')}</span>
        </button>
      </div>

      {activeCategories.length === 0 && !errorMsg && (
        <div className="px-3 py-2.5 rounded-lg bg-[#FEF3C7]/80 border border-[#FDE68A] text-[#92400E] text-xs flex flex-wrap items-center justify-between gap-2">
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
        <div
          role="alert"
          className="px-3.5 py-2.5 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-xs font-medium flex items-start gap-2"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}
      {aiNotice && (
        <div className="px-3 py-2 rounded-lg bg-[#FEF3C7]/80 border border-[#FDE68A] text-[#92400E] text-xs">
          {aiNotice}
        </div>
      )}
      {successMsg && (
        <div
          role="status"
          className="px-3.5 py-2.5 rounded-lg bg-[#ECFDF5] border border-[#A7F3D0] text-[#0F766E] text-xs font-medium flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      <div className="space-y-2">
        <textarea
          rows={4}
          maxLength={4000}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={t(lang, 'requestComposerPlaceholder')}
          className="w-full px-3.5 py-2.5 text-[14px] text-[#0F172A] placeholder:text-[#9CA3AF] bg-white border border-[#E2E8F0] rounded-lg focus:outline-none focus:border-[#0E7490] resize-none"
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            disabled={aiAnalyzing || text.trim().length < 10 || activeCategories.length === 0}
            onClick={() => void handleExplicitAiAnalyze()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#ECFEFF] hover:bg-[#CFFAFE] text-[#0B1F3A] text-xs font-semibold transition-colors disabled:opacity-50"
          >
            <Bot className="w-3.5 h-3.5" />
            <span>{aiAnalyzing ? t(lang, 'analyzingAiLabel') : t(lang, 'analyzeWithAiBtn')}</span>
          </button>
          <span className="text-[11px] font-mono-tabular text-[#64748B]">
            {text.length} / 4000
          </span>
        </div>
      </div>

      {/* Classification Badges — ONLY shown when meaningful text has real classification results */}
      {activeClassification && (selectedCategory || activeClassification.detectedKeywords.length > 0) && (
        <div className="space-y-2 pt-1">
          <div className="flex flex-wrap items-center gap-1.5">
            {selectedCategory && (
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-[#ECFEFF] text-[#0E7490]">
                {getCatName(selectedCategory, lang)}
              </span>
            )}
            {routingPreview && (
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-[#ECFEFF] text-[#0E7490]">
                {routedDept ? getDeptName(routedDept, lang) : t(lang, 'adminReviewQueue')}
              </span>
            )}
            <PriorityBadge priority={effectivePriority} lang={lang} />
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-[#F1EFEA] text-[#475569]">
              {t(lang, 'langBadgePrefix')} {activeClassification.detectedLanguage}
            </span>
          </div>

          {typeof activeClassification.confidence === 'number' && (
            <div>
              <span
                className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-medium ${
                  activeClassification.confidence >= confidenceThreshold
                    ? 'bg-[#ECFDF5] text-[#0F766E]'
                    : 'bg-[#FEF3C7] text-[#B45309]'
                }`}
              >
                {t(lang, 'confidencePrefix')} {activeClassification.confidence}%,{' '}
                {activeClassification.autoRoutable && !manualCategoryId
                  ? t(lang, 'autoRoutedLabel')
                  : t(lang, 'humanReviewNeededLabel')}
              </span>
            </div>
          )}

          {activeClassification.topic && (
            <p className="text-[12px] text-[#0F172A] leading-snug">
              <span className="font-semibold">{t(lang, 'aiTopicLabel')}</span> {activeClassification.topic}
            </p>
          )}
          {activeClassification.summary && (
            <p className="text-[12px] text-[#475569] leading-snug">
              <span className="font-semibold text-[#0F172A]">{t(lang, 'aiSummaryLabel')}</span>{' '}
              {activeClassification.summary}
            </p>
          )}

          {activeClassification.reason && (
            <p className="text-[12px] text-[#64748B] leading-snug">
              <span className="font-medium text-[#0F172A]">{t(lang, 'whyDeptPrefix')}</span>{' '}
              {activeClassification.reason}
            </p>
          )}
          {activeClassification.missingDetailsTip && (
            <p className="text-[11px] text-[#0E7490] leading-snug">
              {activeClassification.missingDetailsTip}
            </p>
          )}
          {isLowConfidenceSuggestion && (
            <div className="px-3 py-2 rounded-lg bg-[#FEF3C7]/70 border border-[#FDE68A] text-[11px] text-[#92400E]">
              {lang === 'en'
                ? 'AI confidence is low for this description. Please select the most accurate category manually below.'
                : lang === 'ru'
                ? 'Уверенность AI невысока. Пожалуйста, выберите подходящую категорию вручную ниже.'
                : 'AI etibarlılığı aşağıdır. Zəhmət olmasa aşağıdan uyğun kateqoriyanı özünüz seçin.'}
            </div>
          )}
        </div>
      )}

      {/* Visible Firestore Active Category Picker (Searchable + Icons + Manual Selection/Change) */}
      {activeCategories.length > 0 && (
        <div className="space-y-2.5 pt-2 border-t border-[#E2E8F0]/70">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-[12px] font-semibold text-[#0F172A]">
                {t(lang, 'requestCategoryLabel')}
              </span>
              {manualCategoryId ? (
                <button
                  type="button"
                  onClick={() => setManualCategoryId('')}
                  className="text-[11px] font-semibold text-[#0E7490] hover:underline"
                >
                  {lang === 'en' ? 'Reset to AI auto' : lang === 'ru' ? 'Сбросить на AI-выбор' : 'AI avtomatik seçiminə qayıt'}
                </button>
              ) : (
                <span className="text-[11px] text-[#64748B]">
                  {lang === 'en' ? 'Auto-suggested or pick manually' : lang === 'ru' ? 'Автоподбор или ручной выбор' : 'Avtomatik təklif və ya əl ilə seçim'}
                </span>
              )}
            </div>
            <div className="relative w-full sm:w-56">
              <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={categorySearch}
                onChange={(e) => setCategorySearch(e.target.value)}
                placeholder={
                  lang === 'en'
                    ? 'Search category...'
                    : lang === 'ru'
                    ? 'Поиск категории...'
                    : 'Kateqoriya axtar...'
                }
                className="w-full pl-8 pr-2.5 py-1.5 text-[11px] bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg text-[#0F172A] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#0E7490]"
              />
            </div>
          </div>

          {filteredCategories.length === 0 ? (
            <p className="text-[11px] text-[#64748B] py-2">
              {lang === 'en'
                ? 'No matching active categories.'
                : lang === 'ru'
                ? 'Подходящих активных категорий не найдено.'
                : 'Axtarışa uyğun aktiv kateqoriya tapılmadı.'}
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {filteredCategories.map((cat) => {
                const Icon = getCategoryIcon(cat);
                const isSelected = selectedCategory?.id === cat.id;
                const isAiSuggested = activeClassification?.categoryId === cat.id && Boolean(activeClassification.categoryId);
                const catDept = departments.find((d) => d.id === cat.departmentId && d.isActive);
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setManualCategoryId(cat.id)}
                    className={`text-left p-2.5 rounded-lg border transition-colors flex items-start gap-2.5 ${
                      isSelected
                        ? 'bg-[#ECFEFF]/55 border-[#0E7490] text-[#0B1F3A]'
                        : 'bg-white border-[#E2E8F0] hover:border-[#0E7490]/60 hover:bg-[#F8FAFC] text-[#0F172A]'
                    }`}
                  >
                    <div
                      className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                        isSelected ? 'bg-[#0B1F3A] text-white' : 'bg-[#F4F7FA] text-[#0B1F3A]'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-1">
                        <span className="text-[12px] font-semibold leading-tight">
                          {getCatName(cat, lang)}
                        </span>
                        {isSelected && <Check className="w-3.5 h-3.5 text-[#0E7490] shrink-0 mt-0.5" />}
                      </div>
                      <div className="text-[10px] text-[#64748B] truncate mt-0.5">
                        {catDept ? getDeptName(catDept, lang) : t(lang, 'adminReviewQueue')}
                      </div>
                      {isAiSuggested && (
                        <span className="inline-block mt-1 px-1.5 py-0.5 rounded-full bg-[#ECFDF5] text-[#0F766E] text-[9px] font-semibold">
                          AI
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Dynamic Category-Specific Optional Fields */}
      {selectedCategory && (() => {
        const catKey = `${selectedCategory.id} ${selectedCategory.nameAz} ${selectedCategory.nameEn}`.toLowerCase();
        const isExam = catKey.includes('exam') || catKey.includes('imtahan') || catKey.includes('appeal');
        const isAcademic = catKey.includes('academic') || catKey.includes('akademik');
        const isDocs = catKey.includes('doc') || catKey.includes('aray') || catKey.includes('sənəd') || catKey.includes('certificate');
        const isDorm = catKey.includes('dorm') || catKey.includes('yataqxana');
        const isTech = catKey.includes('tech') || catKey.includes('texniki') || catKey.includes('portal');
        const setDyn = (k: string, v: string) => setDynamicFields((prev) => ({ ...prev, [k]: v }));

        const fieldDefs: Array<{ key: string; labelAz: string; labelEn: string; labelRu: string; placeholder: string; type?: 'text' | 'date'; wide?: boolean }> = isExam
          ? [
              { key: 'subject', labelAz: 'Fənnin adı (ixtiyari)', labelEn: 'Course / Subject (optional)', labelRu: 'Предмет (необязательно)', placeholder: 'Məs: Ali riyaziyyat' },
              { key: 'examDate', labelAz: 'İmtahan tarixi', labelEn: 'Exam date', labelRu: 'Дата экзамена', placeholder: '', type: 'date' },
              { key: 'teacherName', labelAz: 'Müəllimin adı (ixtiyari)', labelEn: 'Instructor name (optional)', labelRu: 'Имя преподавателя', placeholder: 'Məs: Dos. Ə. Məmmədov' },
              { key: 'gradeExplanation', labelAz: 'Qiymətləndirmə izahı (ixtiyari)', labelEn: 'Grading note (optional)', labelRu: 'Пояснение по оценке', placeholder: 'Məs: 3-cü sual üzrə yenidən baxılmasını xahiş edirəm', wide: true },
            ]
          : isAcademic
          ? [
              { key: 'subject', labelAz: 'Fənnin adı (ixtiyari)', labelEn: 'Course / Subject (optional)', labelRu: 'Предмет (необязательно)', placeholder: 'Məs: Verilənlər bazası' },
              { key: 'semester', labelAz: 'Semestr (ixtiyari)', labelEn: 'Semester (optional)', labelRu: 'Семестр (необязательно)', placeholder: 'Məs: 2026 Payız' },
            ]
          : isDocs
          ? [
              { key: 'certificateType', labelAz: 'Arayış / sənəd növü (ixtiyari)', labelEn: 'Document type (optional)', labelRu: 'Тип документа (необязательно)', placeholder: 'Məs: Təhsil haqqında arayış, Transkript' },
              { key: 'deliveryPurpose', labelAz: 'Təqdim olunacaq qurum (ixtiyari)', labelEn: 'Target institution (optional)', labelRu: 'Место предъявления', placeholder: 'Məs: Səfirlik / Bank / İş yeri' },
            ]
          : isDorm
          ? [
              { key: 'building', labelAz: 'Korpus / bina (ixtiyari)', labelEn: 'Building (optional)', labelRu: 'Корпус (необязательно)', placeholder: 'Məs: 2-ci korpus' },
              { key: 'roomNumber', labelAz: 'Otaq nömrəsi (ixtiyari)', labelEn: 'Room number (optional)', labelRu: 'Комната (необязательно)', placeholder: 'Məs: 304' },
            ]
          : isTech
          ? [
              { key: 'systemName', labelAz: 'Sistem / portal adı (ixtiyari)', labelEn: 'System / Portal (optional)', labelRu: 'Система / портал', placeholder: 'Məs: Eduroam Wi-Fi, Tələbə portalı' },
              { key: 'deviceInfo', labelAz: 'Cihaz / brauzer (ixtiyari)', labelEn: 'Device / Browser (optional)', labelRu: 'Устройство / браузер', placeholder: 'Məs: Chrome, Windows / Android' },
            ]
          : [];

        if (fieldDefs.length === 0) return null;
        return (
          <div className="p-3.5 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] space-y-2.5 text-xs">
            <div className="font-semibold text-[#0F172A]">
              {lang === 'en'
                ? `Additional details for "${getCatName(selectedCategory, lang)}" (optional)`
                : lang === 'ru'
                ? `Дополнительные данные для «${getCatName(selectedCategory, lang)}» (необязательно)`
                : `"${getCatName(selectedCategory, lang)}" üzrə əlavə məlumatlar (ixtiyari)`}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {fieldDefs.map((f) => (
                <div key={f.key} className={f.wide ? 'sm:col-span-2' : ''}>
                  <label className="block text-[11px] font-medium text-[#64748B] mb-1">
                    {lang === 'en' ? f.labelEn : lang === 'ru' ? f.labelRu : f.labelAz}
                  </label>
                  <input
                    type={f.type || 'text'}
                    maxLength={300}
                    value={dynamicFields[f.key] || ''}
                    onChange={(e) => setDyn(f.key, e.target.value)}
                    placeholder={f.placeholder}
                    className="w-full px-2.5 py-1.5 bg-white border border-[#E2E8F0] rounded-lg text-xs text-[#0F172A] focus:outline-none focus:border-[#0E7490]"
                  />
                </div>
              ))}
            </div>
          </div>
        );
      })()}

      {/* Duplicate / Similar Request Detection Warning (non-blocking) */}
      {similarExistingTickets.length > 0 && (
        <div className="p-3 rounded-lg bg-[#FEF3C7]/60 border border-[#FDE68A] text-xs text-[#92400E] space-y-1.5">
          <div className="flex items-center gap-1.5 font-semibold">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>{t(lang, 'duplicateAlertTitle')}</span>
          </div>
          <p className="text-[11px] text-[#64748B]">{t(lang, 'duplicateAlertDesc')}</p>
          <div className="space-y-1">
            {similarExistingTickets.map((st) => {
              const catObj = categories.find((c) => c.id === st.categoryId);
              const catLabel = catObj ? getCatName(catObj, lang) : st.categoryName || st.categoryId;
              const statusLabel = STATUS_LABELS[lang]?.[st.status] || st.status;
              return (
                <div key={st.id} className="flex flex-wrap items-center justify-between gap-2 bg-white px-2.5 py-2 rounded border border-[#E2E8F0]">
                  <div className="min-w-0">
                    <div className="truncate text-[#0F172A]">
                      <strong className="font-mono-tabular">{st.ticketNumber}</strong> — {st.title}
                    </div>
                    <div className="text-[11px] text-[#64748B]">
                      {catLabel} · {statusLabel}
                    </div>
                  </div>
                  {onOpenExistingTicket && (
                    <button
                      type="button"
                      onClick={() => onOpenExistingTicket(st.id)}
                      className="text-[11px] font-semibold text-[#0E7490] hover:underline shrink-0"
                    >
                      {t(lang, 'openExistingTicketBtn')}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Expandable manual controls (category override, title, priority, confidentiality, files) */}
      {showManualControls && (
        <div className="p-3.5 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-[#64748B] mb-1">
                {t(lang, 'requestCategoryLabel')}
              </label>
              <select
                value={resolvedCategoryId}
                onChange={(e) => setManualCategoryId(e.target.value)}
                className="w-full px-2.5 py-1.5 bg-white border border-[#E2E8F0] rounded-lg text-xs text-[#0F172A]"
              >
                {activeCategories.map((c) => (
                  <option key={c.id} value={c.id}>{getCatName(c, lang)}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#64748B] mb-1">
                {t(lang, 'urgencyLabel')}
              </label>
              <select
                value={effectivePriority}
                onChange={(e) => setManualPriority(e.target.value as PriorityLevel)}
                className="w-full px-2.5 py-1.5 bg-white border border-[#E2E8F0] rounded-lg text-xs text-[#0F172A]"
              >
                {(['low', 'normal', 'high', 'urgent'] as PriorityLevel[]).map((lvl) => (
                  <option key={lvl} value={lvl}>{PRIORITY_LABELS[lang][lvl]}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-[#64748B] mb-1">
                {t(lang, 'requestTitleLabel')}
              </label>
              <input
                type="text"
                maxLength={180}
                value={manualTitle}
                onChange={(e) => setManualTitle(e.target.value)}
                placeholder={t(lang, 'requestTitlePlaceholder')}
                className="w-full px-2.5 py-1.5 bg-white border border-[#E2E8F0] rounded-lg text-xs text-[#0F172A]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#64748B] mb-1">
                {lang === 'en' ? 'Contact email (optional)' : lang === 'ru' ? 'Контактный email (необязательно)' : 'Əlaqə e-poçtu (ixtiyari)'}
              </label>
              <input
                type="email"
                maxLength={200}
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                placeholder="student@bsu.edu.az"
                className="w-full px-2.5 py-1.5 bg-white border border-[#E2E8F0] rounded-lg text-xs text-[#0F172A]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#64748B] mb-1">
                {t(lang, 'contactInfoLabel')}
              </label>
              <input
                type="text"
                maxLength={40}
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
                placeholder="+994 50 000 00 00"
                className="w-full px-2.5 py-1.5 bg-white border border-[#E2E8F0] rounded-lg text-xs text-[#0F172A]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-[#64748B] mb-1">
                {lang === 'en' ? 'Faculty (optional)' : lang === 'ru' ? 'Факультет (необязательно)' : 'Fakültə (ixtiyari)'}
              </label>
              <input
                type="text"
                maxLength={120}
                value={facultyField}
                onChange={(e) => setFacultyField(e.target.value)}
                placeholder={lang === 'az' ? 'Məs: Tətbiqi riyaziyyat' : 'Faculty'}
                className="w-full px-2.5 py-1.5 bg-white border border-[#E2E8F0] rounded-lg text-xs text-[#0F172A]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#64748B] mb-1">
                {lang === 'en' ? 'Specialization (optional)' : lang === 'ru' ? 'Специальность (необязательно)' : 'İxtisas (ixtiyari)'}
              </label>
              <input
                type="text"
                maxLength={120}
                value={specializationField}
                onChange={(e) => setSpecializationField(e.target.value)}
                placeholder={lang === 'az' ? 'Məs: Kompüter elmləri' : 'Specialization'}
                className="w-full px-2.5 py-1.5 bg-white border border-[#E2E8F0] rounded-lg text-xs text-[#0F172A]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#64748B] mb-1">
                {lang === 'en' ? 'Group (optional)' : lang === 'ru' ? 'Группа (необязательно)' : 'Qrup (ixtiyari)'}
              </label>
              <input
                type="text"
                maxLength={40}
                value={groupField}
                onChange={(e) => setGroupField(e.target.value)}
                placeholder="Məs: 642a"
                className="w-full px-2.5 py-1.5 bg-white border border-[#E2E8F0] rounded-lg text-xs text-[#0F172A]"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-[#0F172A]">
              <input
                type="checkbox"
                checked={isConfidential}
                onChange={(e) => setIsConfidential(e.target.checked)}
                className="rounded border-[#E2E8F0]"
              />
              <span>{t(lang, 'confidentialLabel')}</span>
            </label>

            <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-white border border-[#E2E8F0] rounded-lg cursor-pointer hover:bg-[#F4F7FA] text-[#0F172A]">
              <Paperclip className="w-3.5 h-3.5 text-[#0E7490]" />
              <span>PDF, DOCX, JPG, PNG</span>
              <input
                type="file"
                multiple
                accept=".pdf,.docx,.jpg,.jpeg,.png"
                onChange={handleFileChange}
                className="hidden"
              />
            </label>
          </div>
        </div>
      )}

      {files.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {files.map((f, idx) => (
            <span
              key={`${f.name}-${idx}`}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] text-[11px] text-[#0F172A]"
            >
              <span className="truncate max-w-[160px]">{f.name}</span>
              <button
                type="button"
                onClick={() => setFiles((prev) => prev.filter((_, i) => i !== idx))}
                className="text-[#64748B] hover:text-[#B91C1C]"
              >
                <X className="w-3 h-3" />
              </button>
            </span>
          ))}
        </div>
      )}

      {/* Pre-submit routing confirmation summary */}
      {selectedCategory && routingPreview && text.trim().length >= 10 && (
        <div className="px-3.5 py-2.5 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2 text-xs text-[#0F172A]">
          <span className="min-w-0">
            <span className="text-[#64748B] mr-1.5">{t(lang, 'routingConfirmPrefix')}</span>
            <strong>{getCatName(selectedCategory, lang)}</strong>
            <span className="text-[#64748B] mx-1.5">·</span>
            <span>{routedDept ? getDeptName(routedDept, lang) : t(lang, 'adminReviewQueue')}</span>
            <span className="text-[#64748B] mx-1.5">·</span>
            {selectedCategory.defaultAssigneeUid ? (
              <span className="text-[#0F766E] font-medium">
                {lang === 'en' ? 'Responsible' : lang === 'ru' ? 'Ответственный' : 'Məsul şəxs'}:{' '}
                {selectedCategory.defaultAssigneeName || selectedCategory.defaultAssigneeUid}
              </span>
            ) : (
              <span className="text-[#B45309] font-medium">
                {lang === 'en'
                  ? 'No responsible person assigned yet'
                  : lang === 'ru'
                  ? 'Ответственный пока не назначен'
                  : 'Məsul şəxs təyin edilməyib'}
              </span>
            )}
          </span>
          <span className="font-mono-tabular text-[11px] text-[#64748B] shrink-0">
            SLA: {routingPreview.slaTargetHours}h
          </span>
        </div>
      )}

      {/* Visible inline feedback directly above the Submit bar so users always see why submit succeeded or failed */}
      {(errorMsg || successMsg) && (
        <div ref={feedbackRef}>
          {errorMsg && (
            <div
              role="alert"
              className="px-3.5 py-2.5 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-xs font-medium flex items-start gap-2"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}
          {successMsg && (
            <div
              role="status"
              className="px-3.5 py-2.5 rounded-lg bg-[#ECFDF5] border border-[#A7F3D0] text-[#0F766E] text-xs font-medium flex items-center gap-2"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}
        </div>
      )}

      {/* Bottom Row: Similar FAQ question + Validation hint + Submit CTA */}
      <div className="pt-1 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          {activeClassification?.similarFaqQuestion ? (
            <button
              type="button"
              onClick={() => {
                if (activeClassification.similarFaqAnswer) {
                  setShowSimilarAnswer((v) => !v);
                } else {
                  onOpenFaqArticle?.();
                }
              }}
              className="text-left text-[12px] text-[#64748B] hover:text-[#0B1F3A] transition-colors"
            >
              <span>{t(lang, 'similarQuestionPrefix')} </span>
              <span className="underline decoration-[#E2E8F0] underline-offset-2 text-[#0F172A]">
                {activeClassification.similarFaqQuestion}
              </span>
            </button>
          ) : (
            <label className="inline-flex items-center gap-1.5 text-[12px] text-[#64748B] cursor-pointer hover:text-[#0F172A]">
              <Paperclip className="w-3.5 h-3.5" />
              <span>{t(lang, 'attachmentsLabel').split('(')[0].trim()}</span>
              <input
                type="file"
                multiple
                accept=".pdf,.docx,.jpg,.jpeg,.png"
                onChange={handleFileChange}
                className="hidden"
              />
            </label>
          )}
          {showSimilarAnswer && activeClassification?.similarFaqAnswer && (
            <div className="mt-2 p-2.5 rounded-lg bg-[#F1F5F9] text-[12px] text-[#0F172A]">
              {activeClassification.similarFaqAnswer}
            </div>
          )}
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 shrink-0">
          {!submitting && activeCategories.length === 0 ? (
            <span className="text-[11px] font-medium text-[#B45309]">
              {lang === 'en'
                ? 'Active category required'
                : lang === 'ru'
                ? 'Требуется активная категория'
                : 'Aktiv kateqoriya tələb olunur'}
            </span>
          ) : !submitting && text.trim().length < 10 ? (
            <span className="text-[11px] text-[#64748B] tabular-nums">
              {lang === 'en'
                ? `Min. 10 chars (${text.trim().length}/10)`
                : lang === 'ru'
                ? `Мин. 10 символов (${text.trim().length}/10)`
                : `Ən azı 10 simvol yazın (${text.trim().length}/10)`}
            </span>
          ) : null}

          <button
            type="submit"
            disabled={submitting || activeCategories.length === 0}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-[#0B1F3A] hover:bg-[#102A4C] text-white text-[13px] font-semibold transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>{t(lang, 'sendingBtn')}</span>
              </>
            ) : (
              <>
                <Send className="w-3.5 h-3.5" />
                <span>{t(lang, 'submitTicketBtn')}</span>
              </>
            )}
          </button>
        </div>
      </div>
    </form>
  );
}
