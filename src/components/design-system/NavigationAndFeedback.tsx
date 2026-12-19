import React, { useMemo, useState } from 'react';
import { Building2, CheckCircle2, ChevronDown, Clock, Mail, MapPin, Phone, Search, ShieldAlert } from 'lucide-react';
import {
  getKbArticleContent,
  getKbCategoryLabel,
  isKbArticleEligibleForChatbot,
  isKbArticleVerified,
  KB_CATEGORIES,
  resolveKbCategoryKey,
} from '../../constants/knowledgeBase';
import { getCatName, getDeptName, t } from '../../i18n/translations';
import { formatDateTime } from '../../services/firestoreService';
import type {
  Category,
  Department,
  FaqArticle,
  KnowledgeEntryType,
  Language,
  NotificationItem as NotificationRecord,
} from '../../types';

export function NotificationItem({
  item,
  lang,
  onClick,
}: {
  item: NotificationRecord;
  lang: Language;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`w-full px-5 py-3.5 text-left flex items-start justify-between gap-4 hover:bg-[#F8FAFC] transition-colors ${
        item.isRead ? 'bg-white' : 'bg-[#ECFEFF]/35'
      }`}
    >
      <div className="min-w-0">
        <p className="text-[13px] font-semibold text-[#0F172A]">
          {lang === 'en' ? item.titleEn : lang === 'ru' ? item.titleRu : item.titleAz}
        </p>
        <p className="text-[12px] text-[#64748B] mt-0.5">
          {lang === 'en' ? item.bodyEn : lang === 'ru' ? item.bodyRu : item.bodyAz}
        </p>
      </div>
      <div className="text-right shrink-0">
        <span className="text-[11px] font-mono-tabular text-[#64748B]">
          {formatDateTime(item.createdAt, lang)}
        </span>
        {!item.isRead && (
          <div className="mt-1 inline-block px-2 py-0.5 rounded-full bg-[#ECFEFF] text-[#0E7490] text-[10px] font-semibold">
            {lang === 'en' ? 'New' : lang === 'ru' ? 'Новое' : 'Yeni'}
          </div>
        )}
      </div>
    </button>
  );
}

export function MobileBottomNavigation({
  items,
  activeId,
  onSelect,
}: {
  items: Array<{ id: string; label: string; badgeCount?: number }>;
  activeId: string;
  onSelect: (id: string) => void;
}) {
  return (
    <nav
      aria-label="Mobile navigation"
      className="md:hidden fixed bottom-0 inset-x-0 z-40 h-14 bg-white border-t border-[#E2E8F0] flex items-center justify-around px-1"
    >
      {items.map((item) => {
        const active = activeId === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onSelect(item.id)}
            className={`relative h-full flex-1 flex items-center justify-center gap-1 text-[12px] transition-colors ${
              active ? 'font-bold text-[#0B1F3A]' : 'font-medium text-[#64748B]'
            }`}
          >
            {active && <span className="absolute top-0 inset-x-4 h-[2.5px] rounded-full bg-[#0B1F3A]" />}
            <span className="truncate">{item.label}</span>
            {typeof item.badgeCount === 'number' && item.badgeCount > 0 && (
              <span className="px-1.5 py-0.5 text-[10px] font-bold rounded-full bg-[#0E7490] text-white font-mono-tabular">
                {item.badgeCount}
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );
}

export function KnowledgeBasePanel({
  faqs,
  categories,
  departments = [],
  lang,
  onUseCategory,
}: {
  faqs: FaqArticle[];
  categories: Category[];
  departments?: Department[];
  lang: Language;
  onUseCategory?: (categoryId: string) => void;
}) {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | KnowledgeEntryType>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [langFilter, setLangFilter] = useState<'all' | Language>('all');
  const [openId, setOpenId] = useState<string | null>(null);
  const [showDepts, setShowDepts] = useState(false);

  const visibleFaqs = useMemo(() => {
    const verifiedPublished = faqs.filter((f) => isKbArticleEligibleForChatbot(f));
    const q = search.trim().toLowerCase();
    return verifiedPublished.filter((f) => {
      const fType = f.entryType || 'faq';
      const kbCat = resolveKbCategoryKey(f);
      if (typeFilter !== 'all' && fType !== typeFilter) return false;
      if (categoryFilter !== 'all' && kbCat !== categoryFilter) return false;
      if (langFilter !== 'all' && f.language !== langFilter) return false;
      if (!q) return true;
      const body = getKbArticleContent(f).toLowerCase();
      const kwText = (f.keywords || []).join(' ').toLowerCase();
      const catText = `${getKbCategoryLabel(kbCat, 'az')} ${getKbCategoryLabel(kbCat, 'en')} ${getKbCategoryLabel(kbCat, 'ru')}`.toLowerCase();
      return (
        f.title.toLowerCase().includes(q) ||
        f.question.toLowerCase().includes(q) ||
        body.includes(q) ||
        kwText.includes(q) ||
        catText.includes(q) ||
        (f.requiredDocuments || '').toLowerCase().includes(q)
      );
    });
  }, [faqs, search, typeFilter, categoryFilter, langFilter]);

  const entryTypeLabel = (type: KnowledgeEntryType) => {
    if (type === 'procedure') return t(lang, 'kbTypeProcedure');
    if (type === 'document_guide') return t(lang, 'kbTypeDocumentGuide');
    if (type === 'deadline') return t(lang, 'kbTypeDeadline');
    return t(lang, 'kbTypeFaq');
  };

  const activeDepts = departments.filter((d) => d.isActive);

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-bold text-[#0F172A]">{t(lang, 'navKnowledgeBase')}</h1>
          <p className="text-[13px] text-[#64748B]">{t(lang, 'kbSubtitle')}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <div className="relative flex-1 sm:w-64">
            <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t(lang, 'faqSearchPlaceholder')}
              className="w-full pl-9 pr-3 py-2 text-[13px] bg-white border border-[#E2E8F0] rounded-lg focus:outline-none focus:border-[#0E7490]"
            />
          </div>
          <select
            aria-label="Filter KB language"
            value={langFilter}
            onChange={(e) => setLangFilter(e.target.value as 'all' | Language)}
            className="px-2.5 py-2 text-[12px] bg-white border border-[#E2E8F0] rounded-lg text-[#0F172A]"
          >
            <option value="all">{t(lang, 'kbAllLanguages')}</option>
            <option value="az">AZ</option>
            <option value="en">EN</option>
            <option value="ru">RU</option>
          </select>
        </div>
      </div>

      {/* 10 Knowledge Base Category Filter Chips */}
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => setCategoryFilter('all')}
          className={`px-3 py-1 rounded-full text-xs font-medium border transition-colors ${
            categoryFilter === 'all'
              ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
              : 'bg-white text-[#64748B] border-[#E2E8F0] hover:text-[#0F172A]'
          }`}
        >
          {t(lang, 'filterAll')}
        </button>
        {KB_CATEGORIES.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => setCategoryFilter(c.id)}
            className={`px-3 py-1 rounded-full text-xs font-medium border transition-colors ${
              categoryFilter === c.id
                ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                : 'bg-white text-[#64748B] border-[#E2E8F0] hover:text-[#0F172A]'
            }`}
          >
            {lang === 'en' ? c.nameEn : lang === 'ru' ? c.nameRu : c.nameAz}
          </button>
        ))}
      </div>

      {/* Entry Type Filter Pills & Department Directory Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {(['all', 'faq', 'procedure', 'document_guide', 'deadline'] as const).map((et) => (
            <button
              key={et}
              type="button"
              onClick={() => setTypeFilter(et)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors ${
                typeFilter === et
                  ? 'bg-[#ECFEFF] text-[#0B1F3A] border-[#0E7490]/40'
                  : 'bg-white text-[#64748B] border-[#E2E8F0] hover:text-[#0F172A]'
              }`}
            >
              {et === 'all' ? t(lang, 'filterAll') : entryTypeLabel(et)}
            </button>
          ))}
        </div>

        {activeDepts.length > 0 && (
          <button
            type="button"
            onClick={() => setShowDepts((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-[#E2E8F0] text-xs font-semibold text-[#0B1F3A] hover:bg-[#F8FAFC]"
          >
            <Building2 className="w-3.5 h-3.5" />
            <span>{t(lang, 'deptDirectoryTitle')}</span>
          </button>
        )}
      </div>

      {/* Optional Department Contact Directory */}
      {showDepts && activeDepts.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {activeDepts.map((dept) => (
            <div key={dept.id} className="bg-white border border-[#E2E8F0] rounded-xl p-4 space-y-1.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-[#0F172A]">{getDeptName(dept, lang)}</span>
                <span className="font-mono-tabular text-[11px] px-2 py-0.5 rounded bg-[#ECFEFF] text-[#0E7490] font-semibold">
                  {dept.code}
                </span>
              </div>
              {dept.contactEmail && (
                <div className="flex items-center gap-1.5 text-[#64748B]">
                  <Mail className="w-3.5 h-3.5 shrink-0" />
                  <span>{dept.contactEmail}</span>
                </div>
              )}
              {dept.contactPhone && (
                <div className="flex items-center gap-1.5 text-[#64748B]">
                  <Phone className="w-3.5 h-3.5 shrink-0" />
                  <span>{dept.contactPhone}</span>
                </div>
              )}
              {dept.officeLocation && (
                <div className="flex items-center gap-1.5 text-[#64748B]">
                  <MapPin className="w-3.5 h-3.5 shrink-0" />
                  <span>{dept.officeLocation}</span>
                </div>
              )}
              {dept.workingHours && (
                <div className="flex items-center gap-1.5 text-[#64748B]">
                  <Clock className="w-3.5 h-3.5 shrink-0" />
                  <span>{dept.workingHours}</span>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {visibleFaqs.length === 0 ? (
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-8 text-center text-sm text-[#64748B]">
          {t(lang, 'kbNoVerifiedMatch')}
        </div>
      ) : (
        <div className="bg-white border border-[#E2E8F0] rounded-xl divide-y divide-[#E2E8F0]">
          {visibleFaqs.map((faq) => {
            const isOpen = openId === faq.id;
            const cat = categories.find((c) => c.id === faq.categoryId);
            const kbCat = resolveKbCategoryKey(faq);
            const fType = faq.entryType || 'faq';
            const verified = isKbArticleVerified(faq);
            const body = getKbArticleContent(faq);
            return (
              <div key={faq.id}>
                <button
                  type="button"
                  onClick={() => setOpenId(isOpen ? null : faq.id)}
                  className="w-full px-5 py-4 text-left flex items-center justify-between gap-4 hover:bg-[#F8FAFC] transition-colors"
                >
                  <div className="min-w-0">
                    <div className="text-[14px] font-semibold text-[#0F172A]">{faq.title || faq.question}</div>
                    {faq.question && faq.question !== faq.title && (
                      <div className="text-[12px] text-[#64748B] mt-0.5">{faq.question}</div>
                    )}
                    <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                          verified ? 'bg-[#ECFDF5] text-[#0F766E]' : 'bg-[#FEF3C7] text-[#B45309]'
                        }`}
                      >
                        {verified ? <CheckCircle2 className="w-3 h-3" /> : <ShieldAlert className="w-3 h-3" />}
                        <span>{verified ? t(lang, 'kbVerifiedBadge') : t(lang, 'kbUnverifiedBadge')}</span>
                      </span>
                      <span className="inline-block px-2 py-0.5 rounded-full bg-[#F8FAFC] border border-[#E2E8F0] text-[#0F172A] text-[10px] font-medium">
                        {getKbCategoryLabel(kbCat, lang)}
                      </span>
                      <span className="inline-block px-2 py-0.5 rounded-full bg-[#F1F5F9] text-[#64748B] text-[10px] font-semibold">
                        {entryTypeLabel(fType)}
                      </span>
                      {cat && (
                        <span className="inline-block px-2 py-0.5 rounded-full bg-[#ECFEFF] text-[#0E7490] text-[10px] font-medium">
                          {getCatName(cat, lang)}
                        </span>
                      )}
                      <span className="inline-block px-1.5 py-0.5 rounded bg-[#F4F7FA] text-[#64748B] text-[10px] font-mono-tabular uppercase">
                        {faq.language}
                      </span>
                    </div>
                  </div>
                  <ChevronDown className={`w-4 h-4 text-[#64748B] shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                </button>
                {isOpen && (
                  <div className="px-5 pb-4 text-[13px] text-[#0F172A] leading-relaxed space-y-2">
                    <p>{body}</p>
                    {faq.keywords && faq.keywords.length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-0.5">
                        {faq.keywords.map((kw) => (
                          <span
                            key={kw}
                            className="px-2 py-0.5 rounded bg-[#F8FAFC] border border-[#E2E8F0] text-[10px] text-[#64748B]"
                          >
                            #{kw}
                          </span>
                        ))}
                      </div>
                    )}
                    {faq.requiredDocuments && (
                      <div className="text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg px-3 py-2">
                        <span className="font-semibold text-[#0B1F3A]">{t(lang, 'requiredDocsLabel')}: </span>
                        <span>{faq.requiredDocuments}</span>
                      </div>
                    )}
                    {faq.deadlineNote && (
                      <div className="text-xs text-[#B45309] bg-[#FEF3C7]/50 rounded-lg px-3 py-1.5">
                        <span className="font-semibold">{t(lang, 'deadlineNoteLabel')}: </span>
                        <span>{faq.deadlineNote}</span>
                      </div>
                    )}
                    {faq.officialSource && (
                      <div className="text-[11px] text-[#64748B]">
                        {t(lang, 'officialSourceLabel')}: {faq.officialSource}
                      </div>
                    )}
                    {onUseCategory && faq.categoryId && (
                      <button
                        type="button"
                        onClick={() => onUseCategory(faq.categoryId)}
                        className="text-xs font-semibold text-[#0E7490] hover:underline block pt-1"
                      >
                        {t(lang, 'submitRequestCta')} →
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
