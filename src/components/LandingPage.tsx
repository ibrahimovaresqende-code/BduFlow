import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Bot,
  Building2,
  Check,
  ChevronDown,
  Clock,
  FileText,
  Layers,
  Menu,
  MessageSquare,
  Route,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { LanguageSwitcher } from './design-system/NavySidebar';
import { getKbArticleContent, isKbArticleEligibleForChatbot } from '../constants/knowledgeBase';
import { getDeptName, t } from '../i18n/translations';
import type { Department, FaqArticle, Language, PublicStats } from '../types';

interface LandingPageProps {
  lang: Language;
  onChangeLang: (l: Language) => void;
  departments: Department[];
  faqs: FaqArticle[];
  publicStats: PublicStats | null;
  onNavigateLogin: () => void;
  onNavigateRegister: () => void;
  onOpenAiChat: () => void;
}

export function LandingPage({
  lang,
  onChangeLang,
  departments,
  faqs,
  publicStats,
  onNavigateLogin,
  onNavigateRegister,
  onOpenAiChat,
}: LandingPageProps) {
  const [faqQuery, setFaqQuery] = useState('');
  const [openFaqId, setOpenFaqId] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const visibleFaqs = useMemo(() => {
    const verifiedPublished = faqs.filter((f) => isKbArticleEligibleForChatbot(f));
    const langFaqs = verifiedPublished.filter((f) => f.language === lang);
    const pool = langFaqs.length > 0 ? langFaqs : verifiedPublished;
    const q = faqQuery.trim().toLowerCase();
    if (!q) return pool.slice(0, 8);
    return pool.filter(
      (f) =>
        f.title.toLowerCase().includes(q) ||
        f.question.toLowerCase().includes(q) ||
        getKbArticleContent(f).toLowerCase().includes(q) ||
        (f.keywords || []).some((k) => k.toLowerCase().includes(q))
    );
  }, [faqs, lang, faqQuery]);

  const activeDeptCount =
    departments.filter((d) => d.isActive).length || publicStats?.activeDepartments || 0;
  const totalRequestsCount = publicStats?.totalRequests ?? 0;
  const resolvedCount = publicStats?.resolvedRequests ?? 0;

  const benefitsHeading =
    lang === 'en'
      ? 'Platform Advantages'
      : lang === 'ru'
      ? 'Преимущества платформы'
      : 'Platformanın üstünlükləri';

  const heroCaption =
    lang === 'en'
      ? 'All university services in one workspace.'
      : lang === 'ru'
      ? 'Все университетские службы в одном окне.'
      : 'Universitet xidmətləri bir platformada.';

  const ctaSectionTitle =
    lang === 'en'
      ? 'Ready to submit your request?'
      : lang === 'ru'
      ? 'Готовы отправить обращение?'
      : 'Müraciətinizi göndərməyə hazırsınız?';

  const ctaSectionDesc =
    lang === 'en'
      ? 'Sign in with your student account or register in under a minute to track responses directly.'
      : lang === 'ru'
      ? 'Войдите в личный кабинет или зарегистрируйтесь за минуту, чтобы отслеживать ответы напрямую.'
      : 'Tələbə hesabınızla daxil olun və ya bir dəqiqədən az müddətdə qeydiyyatdan keçib cavabları birbaşa izləyin.';

  const navBenefitsLabel =
    lang === 'en' ? 'Advantages' : lang === 'ru' ? 'Преимущества' : 'Üstünlüklər';

  return (
    <div className="min-h-screen bg-[#F4F7FA] text-[#0F172A] scroll-smooth">
      {/* Dark Navy Sticky Header */}
      <header className="sticky top-0 z-40 bg-[#0B1F3A]/95 backdrop-blur-md text-white border-b border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-6">
          <a
            href="#top"
            className="focus-visible:outline-2 focus-visible:outline-[#22D3EE] rounded shrink-0"
          >
            <BrandLogo lightText />
          </a>

          <nav className="hidden lg:flex items-center gap-7 text-[13px] font-medium text-white/80">
            <a href="#features" className="hover:text-white whitespace-nowrap transition-colors">
              {t(lang, 'navFeatures')}
            </a>
            <a href="#how-it-works" className="hover:text-white whitespace-nowrap transition-colors">
              {t(lang, 'navHowItWorks')}
            </a>
            <a href="#benefits" className="hover:text-white whitespace-nowrap transition-colors">
              {navBenefitsLabel}
            </a>
            <a href="#faq" className="hover:text-white whitespace-nowrap transition-colors">
              {t(lang, 'navFaq')}
            </a>
            <button
              type="button"
              onClick={onOpenAiChat}
              className="hover:text-[#22D3EE] whitespace-nowrap transition-colors cursor-pointer"
            >
              {t(lang, 'bduHelperTitle')}
            </button>
          </nav>

          <div className="hidden lg:flex items-center gap-3 shrink-0">
            <LanguageSwitcher lang={lang} onChangeLang={onChangeLang} variant="navy" />
            <div className="h-5 w-px bg-white/15" aria-hidden="true" />
            <button
              type="button"
              onClick={onNavigateLogin}
              className="px-3.5 py-1.5 text-[13px] font-medium text-white/90 hover:text-white hover:bg-white/10 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              {t(lang, 'navLogin')}
            </button>
            <button
              type="button"
              onClick={onNavigateRegister}
              className="px-4 py-1.5 text-[13px] font-semibold text-white bg-[#0E7490] hover:bg-[#0891B2] rounded-lg transition-all whitespace-nowrap shadow-xs cursor-pointer"
            >
              {t(lang, 'navRegister')}
            </button>
          </div>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label="Menu"
            className="lg:hidden p-2 rounded-lg border border-white/20 text-white hover:bg-white/10 transition-colors"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>

        {mobileMenuOpen && (
          <div className="lg:hidden border-t border-white/10 bg-[#0B1F3A] px-4 py-4 space-y-3">
            <div className="flex flex-col gap-2 text-sm font-medium text-white/90">
              <a
                href="#features"
                onClick={() => setMobileMenuOpen(false)}
                className="py-1.5 hover:text-[#22D3EE]"
              >
                {t(lang, 'navFeatures')}
              </a>
              <a
                href="#how-it-works"
                onClick={() => setMobileMenuOpen(false)}
                className="py-1.5 hover:text-[#22D3EE]"
              >
                {t(lang, 'navHowItWorks')}
              </a>
              <a
                href="#benefits"
                onClick={() => setMobileMenuOpen(false)}
                className="py-1.5 hover:text-[#22D3EE]"
              >
                {navBenefitsLabel}
              </a>
              <a
                href="#faq"
                onClick={() => setMobileMenuOpen(false)}
                className="py-1.5 hover:text-[#22D3EE]"
              >
                {t(lang, 'navFaq')}
              </a>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onOpenAiChat();
                }}
                className="text-left py-1.5 hover:text-[#22D3EE]"
              >
                {t(lang, 'bduHelperTitle')}
              </button>
            </div>
            <div className="pt-3 border-t border-white/10 space-y-3">
              <LanguageSwitcher lang={lang} onChangeLang={onChangeLang} variant="sidebar" />
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onNavigateLogin}
                  className="flex-1 py-2.5 text-sm font-medium border border-white/25 rounded-lg text-white hover:bg-white/10"
                >
                  {t(lang, 'navLogin')}
                </button>
                <button
                  type="button"
                  onClick={onNavigateRegister}
                  className="flex-1 py-2.5 text-sm font-semibold text-white bg-[#0E7490] hover:bg-[#0891B2] rounded-lg"
                >
                  {t(lang, 'navRegister')}
                </button>
              </div>
            </div>
          </div>
        )}
      </header>

      {/* Architectural Dark Navy Hero (Preserving the exact existing campus image) */}
      <section
        id="top"
        className="relative bg-[#0B1F3A] text-white overflow-hidden border-b border-white/10"
      >
        <div
          className="absolute inset-0 bg-gradient-to-br from-[#0B1F3A] via-[#0F2B4D] to-[#083344]"
          aria-hidden="true"
        />
        <img
          src="/src/assets/images/bduflow_campus_hero_1797679679647.jpg"
          alt="Müasir Bakı Dövlət Universiteti kampusu — axşam arxitekturası"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover object-center opacity-35 mix-blend-luminosity pointer-events-none select-none"
        />
        <div
          className="absolute inset-0 bg-gradient-to-r from-[#0B1F3A] via-[#0B1F3A]/88 to-[#0B1F3A]/55"
          aria-hidden="true"
        />
        {/* Subtle top cyan edge rule */}
        <div
          className="absolute bottom-0 left-0 right-0 h-px bg-gradient-to-r from-transparent via-[#22D3EE]/50 to-transparent"
          aria-hidden="true"
        />

        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-22 lg:py-28">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center">
            <div className="lg:col-span-7 space-y-6">
              <div className="flex items-center gap-3 text-[12px] font-semibold uppercase tracking-[0.14em] text-[#22D3EE]">
                <span className="w-8 h-px bg-[#22D3EE]/70" aria-hidden="true" />
                <span>
                  {t(lang, 'centerBrandLine1')} · {t(lang, 'centerBrandLine2')}
                </span>
              </div>

              <h1 className="text-[32px] sm:text-[44px] lg:text-[50px] font-bold tracking-[-0.02em] text-white leading-[1.08] text-balance">
                {t(lang, 'heroTitle')}
              </h1>

              <p className="text-[16px] sm:text-[18px] text-white/80 leading-relaxed max-w-2xl">
                {t(lang, 'heroSubtitle')}
              </p>

              <div className="flex flex-wrap items-center gap-3.5 pt-3">
                <button
                  type="button"
                  onClick={onNavigateLogin}
                  className="group inline-flex items-center gap-2.5 px-6 py-3.5 text-[14px] font-semibold text-white bg-[#0E7490] hover:bg-[#0891B2] rounded-xl transition-all shadow-lg shadow-[#083344]/40 cursor-pointer"
                >
                  <span>{t(lang, 'submitRequestCta')}</span>
                  <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
                </button>
                <a
                  href="#how-it-works"
                  className="inline-flex items-center gap-2 px-5 py-3.5 text-[14px] font-medium text-white border border-white/25 hover:border-white/45 hover:bg-white/10 rounded-xl transition-colors"
                >
                  {t(lang, 'learnMoreCta')}
                </a>
              </div>
            </div>

            <div className="lg:col-span-5">
              <div className="relative rounded-2xl overflow-hidden border border-white/15 bg-[#102A4C]/70 backdrop-blur-sm shadow-2xl transition-transform duration-500 hover:-translate-y-0.5">
                <div className="aspect-[16/10] w-full bg-[#091930] overflow-hidden relative">
                  <img
                    src="/src/assets/images/bduflow_campus_hero_1797679679647.jpg"
                    alt="BduFlow rəqəmsal universitet xidmət platforması kampusu"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#0B1F3A]/92 via-[#0B1F3A]/20 to-transparent" />
                  <div className="absolute bottom-0 left-0 right-0 p-5 flex items-end justify-between gap-3">
                    <div>
                      <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#22D3EE]">
                        BduFlow
                      </div>
                      <div className="text-[15px] font-bold text-white leading-snug mt-0.5">
                        {heroCaption}
                      </div>
                    </div>
                  </div>
                </div>
                <div className="px-5 py-4 bg-[#0B1F3A]/95 border-t border-white/10 flex items-center justify-between gap-4 text-xs">
                  <span className="text-white/75">{t(lang, 'statsSourceNote')}</span>
                  <span className="font-mono-tabular font-semibold text-[#22D3EE] shrink-0">
                    AZ · RU · EN
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Full-Width Live Firestore Stats Strip */}
      <section className="bg-white border-b border-[#E2E8F0]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-7">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 lg:gap-0 lg:divide-x divide-[#E2E8F0]">
            <div className="lg:pr-8">
              <div className="text-[30px] sm:text-[34px] font-bold font-mono-tabular text-[#0B1F3A] leading-none">
                {totalRequestsCount}
              </div>
              <div className="text-[12px] font-medium text-[#64748B] mt-2">
                {t(lang, 'statsTotalLabel')}
              </div>
            </div>
            <div className="lg:px-8">
              <div className="text-[30px] sm:text-[34px] font-bold font-mono-tabular text-[#0E7490] leading-none">
                {resolvedCount}
              </div>
              <div className="text-[12px] font-medium text-[#64748B] mt-2">
                {t(lang, 'statsResolvedLabel')}
              </div>
            </div>
            <div className="lg:px-8">
              <div className="text-[30px] sm:text-[34px] font-bold font-mono-tabular text-[#0B1F3A] leading-none">
                {activeDeptCount}
              </div>
              <div className="text-[12px] font-medium text-[#64748B] mt-2">
                {t(lang, 'statsDepartmentsLabel')}
              </div>
            </div>
            <div className="lg:pl-8">
              <div className="text-[30px] sm:text-[34px] font-bold font-mono-tabular text-[#0B1F3A] leading-none">
                3
              </div>
              <div className="text-[12px] font-medium text-[#64748B] mt-2">
                {t(lang, 'statsLanguagesLabel')} (AZ / RU / EN)
              </div>
            </div>
          </div>
          {publicStats?.isDemoSeeded && (
            <p className="text-[11px] text-[#64748B] mt-4 pt-3 border-t border-[#F1F5F9]">
              {t(lang, 'statsDemoNote')}
            </p>
          )}
        </div>
      </section>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 space-y-20">
        {/* 3-Step Request Process */}
        <section
          id="how-it-works"
          className="bg-white border border-[#E2E8F0] rounded-2xl p-6 sm:p-10 lg:p-12 shadow-xs space-y-10"
        >
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="max-w-2xl">
              <div className="text-[12px] font-semibold uppercase tracking-[0.12em] text-[#0E7490] mb-1.5">
                {t(lang, 'navHowItWorks')}
              </div>
              <h2 className="text-[26px] sm:text-[32px] font-bold tracking-tight text-[#0B1F3A] leading-tight">
                {t(lang, 'howItWorksTitle')}
              </h2>
            </div>
            <button
              type="button"
              onClick={onNavigateLogin}
              className="group inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#0E7490] hover:text-[#0891B2] shrink-0 cursor-pointer"
            >
              <span>{t(lang, 'submitRequestCta')}</span>
              <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 lg:gap-8">
            {[
              {
                num: '01',
                icon: FileText,
                title: t(lang, 'step1Title'),
                desc: t(lang, 'step1Desc'),
              },
              {
                num: '02',
                icon: Route,
                title: t(lang, 'step2Title'),
                desc: t(lang, 'step2Desc'),
              },
              {
                num: '03',
                icon: MessageSquare,
                title: t(lang, 'step3Title'),
                desc: t(lang, 'step3Desc'),
              },
            ].map((step) => {
              const StepIcon = step.icon;
              return (
                <div
                  key={step.num}
                  className="group relative bg-[#F8FAFC] hover:bg-white border border-[#E2E8F0] hover:border-[#0891B2]/40 rounded-xl p-6 transition-all duration-200 hover:shadow-sm space-y-4"
                >
                  <div className="flex items-center justify-between">
                    <span className="w-10 h-10 rounded-lg bg-[#0B1F3A] group-hover:bg-[#0E7490] text-white flex items-center justify-center transition-colors">
                      <StepIcon className="w-5 h-5" />
                    </span>
                    <span className="font-mono-tabular text-[22px] font-bold text-[#CBD5E1] group-hover:text-[#0891B2]/60 transition-colors">
                      {step.num}
                    </span>
                  </div>
                  <div className="space-y-2">
                    <h3 className="text-[17px] font-bold text-[#0F172A] leading-snug">
                      {step.title}
                    </h3>
                    <p className="text-[14px] text-[#475569] leading-relaxed">{step.desc}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Core Platform Capabilities — Asymmetric SaaS Grid */}
        <section id="features" className="space-y-7">
          <div className="max-w-2xl">
            <div className="text-[12px] font-semibold uppercase tracking-[0.12em] text-[#0E7490] mb-1.5">
              {t(lang, 'navFeatures')}
            </div>
            <h2 className="text-[26px] sm:text-[32px] font-bold tracking-tight text-[#0B1F3A] leading-tight">
              {t(lang, 'featuresTitle')}
            </h2>
            <p className="text-[15px] text-[#475569] mt-2 leading-relaxed">
              {t(lang, 'featuresSubtitle')}
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Primary Feature 01 */}
            <div className="lg:col-span-7 bg-white border border-[#E2E8F0] hover:border-[#0891B2]/40 rounded-2xl p-6 sm:p-8 flex flex-col justify-between gap-6 transition-all duration-200 hover:shadow-sm">
              <div className="space-y-3">
                <div className="flex items-center gap-3">
                  <span className="w-10 h-10 rounded-lg bg-[#ECFEFF] border border-[#CFFAFE] flex items-center justify-center text-[#0E7490]">
                    <Building2 className="w-5 h-5" />
                  </span>
                  <span className="font-mono-tabular text-[12px] font-semibold text-[#64748B]">01</span>
                </div>
                <h3 className="text-[19px] font-bold text-[#0F172A]">{t(lang, 'feat1Title')}</h3>
                <p className="text-[14px] text-[#475569] leading-relaxed">{t(lang, 'feat1Desc')}</p>
              </div>
              {departments.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-2.5 pt-4 border-t border-[#E2E8F0]">
                  {departments.slice(0, 6).map((dept) => (
                    <div
                      key={dept.id}
                      className="text-[12px] text-[#334155] truncate flex items-center gap-2"
                    >
                      <span className="font-mono-tabular font-semibold text-[#0E7490] shrink-0">
                        {dept.code}
                      </span>
                      <span className="truncate">{getDeptName(dept, lang)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Feature 04 Dark Navy AI Card */}
            <div className="lg:col-span-5 bg-[#0B1F3A] text-white rounded-2xl p-6 sm:p-8 flex flex-col justify-between gap-6 border border-[#163A63] hover:border-[#22D3EE]/40 transition-colors">
              <div className="space-y-3">
                <div className="flex items-center gap-3">
                  <span className="w-10 h-10 rounded-lg bg-[#163A63] border border-[#22D3EE]/30 flex items-center justify-center text-[#22D3EE]">
                    <Bot className="w-5 h-5" />
                  </span>
                  <span className="font-mono-tabular text-[12px] font-semibold text-[#22D3EE]/80">04</span>
                </div>
                <h3 className="text-[19px] font-bold text-white">{t(lang, 'feat4Title')}</h3>
                <p className="text-[14px] text-white/75 leading-relaxed">{t(lang, 'feat4Desc')}</p>
              </div>
              <div>
                <button
                  type="button"
                  onClick={onOpenAiChat}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-[13px] font-semibold bg-[#0E7490] hover:bg-[#0891B2] text-white rounded-lg transition-colors cursor-pointer"
                >
                  <MessageSquare className="w-4 h-4" />
                  <span>{t(lang, 'bduHelperTitle')}</span>
                </button>
              </div>
            </div>

            {/* Feature 02 */}
            <div className="lg:col-span-6 bg-white border border-[#E2E8F0] hover:border-[#0891B2]/40 rounded-2xl p-6 sm:p-8 space-y-3 transition-all duration-200 hover:shadow-sm">
              <div className="flex items-center gap-3">
                <span className="w-10 h-10 rounded-lg bg-[#ECFDF5] border border-[#A7F3D0] flex items-center justify-center text-[#0F766E]">
                  <Clock className="w-5 h-5" />
                </span>
                <span className="font-mono-tabular text-[12px] font-semibold text-[#64748B]">02</span>
              </div>
              <h3 className="text-[19px] font-bold text-[#0F172A]">{t(lang, 'feat2Title')}</h3>
              <p className="text-[14px] text-[#475569] leading-relaxed">{t(lang, 'feat2Desc')}</p>
            </div>

            {/* Feature 03 */}
            <div className="lg:col-span-6 bg-white border border-[#E2E8F0] hover:border-[#0891B2]/40 rounded-2xl p-6 sm:p-8 space-y-3 transition-all duration-200 hover:shadow-sm">
              <div className="flex items-center gap-3">
                <span className="w-10 h-10 rounded-lg bg-[#ECFEFF] border border-[#CFFAFE] flex items-center justify-center text-[#0E7490]">
                  <Layers className="w-5 h-5" />
                </span>
                <span className="font-mono-tabular text-[12px] font-semibold text-[#64748B]">03</span>
              </div>
              <h3 className="text-[19px] font-bold text-[#0F172A]">{t(lang, 'feat3Title')}</h3>
              <p className="text-[14px] text-[#475569] leading-relaxed">{t(lang, 'feat3Desc')}</p>
            </div>
          </div>
        </section>

        {/* Platform Benefits */}
        <section id="benefits" className="space-y-7">
          <div className="max-w-2xl">
            <div className="text-[12px] font-semibold uppercase tracking-[0.12em] text-[#0E7490] mb-1.5">
              {navBenefitsLabel}
            </div>
            <h2 className="text-[26px] sm:text-[32px] font-bold tracking-tight text-[#0B1F3A] leading-tight">
              {benefitsHeading}
            </h2>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="bg-white border border-[#E2E8F0] border-t-4 border-t-[#0E7490] rounded-2xl p-6 sm:p-8 space-y-5 shadow-xs">
              <h3 className="text-[19px] font-bold text-[#0B1F3A]">
                {t(lang, 'benefitsStudentsTitle')}
              </h3>
              <ul className="space-y-3.5 text-[14px] text-[#475569]">
                {[
                  t(lang, 'benefitsStudents1'),
                  t(lang, 'benefitsStudents2'),
                  t(lang, 'benefitsStudents3'),
                ].map((item) => (
                  <li key={item} className="flex items-start gap-3">
                    <span className="w-5 h-5 rounded-full bg-[#ECFEFF] text-[#0E7490] flex items-center justify-center shrink-0 mt-0.5">
                      <Check className="w-3.5 h-3.5" />
                    </span>
                    <span className="leading-relaxed">{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="bg-white border border-[#E2E8F0] border-t-4 border-t-[#0B1F3A] rounded-2xl p-6 sm:p-8 space-y-5 shadow-xs">
              <h3 className="text-[19px] font-bold text-[#0B1F3A]">
                {t(lang, 'benefitsStaffTitle')}
              </h3>
              <ul className="space-y-3.5 text-[14px] text-[#475569]">
                {[
                  t(lang, 'benefitsStaff1'),
                  t(lang, 'benefitsStaff2'),
                  t(lang, 'benefitsStaff3'),
                ].map((item) => (
                  <li key={item} className="flex items-start gap-3">
                    <span className="w-5 h-5 rounded-full bg-[#F1F5F9] text-[#0B1F3A] flex items-center justify-center shrink-0 mt-0.5">
                      <ShieldCheck className="w-3.5 h-3.5" />
                    </span>
                    <span className="leading-relaxed">{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        {/* Searchable Verified FAQ */}
        <section id="faq" className="bg-white border border-[#E2E8F0] rounded-2xl p-6 sm:p-8 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <h2 className="text-[22px] sm:text-[24px] font-bold text-[#0B1F3A]">
              {t(lang, 'faqSectionTitle')}
            </h2>
            <div className="relative w-full sm:w-80">
              <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={faqQuery}
                onChange={(e) => setFaqQuery(e.target.value)}
                placeholder={t(lang, 'faqSearchPlaceholder')}
                className="w-full pl-9 pr-3 py-2 text-sm bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg text-[#0F172A] placeholder:text-[#94A3B8] focus:bg-white focus:outline-none focus:border-[#0891B2]"
              />
            </div>
          </div>

          {visibleFaqs.length === 0 ? (
            <div className="p-8 text-center border border-[#E2E8F0] bg-[#F8FAFC] rounded-xl text-sm text-[#64748B]">
              {t(lang, 'emptyRequests')}
            </div>
          ) : (
            <div className="divide-y divide-[#E2E8F0] border border-[#E2E8F0] rounded-xl overflow-hidden">
              {visibleFaqs.map((faq) => {
                const isOpen = openFaqId === faq.id;
                return (
                  <div key={faq.id} className="bg-white">
                    <button
                      type="button"
                      onClick={() => setOpenFaqId(isOpen ? null : faq.id)}
                      className="w-full px-5 py-4 text-left flex items-center justify-between gap-4 hover:bg-[#F8FAFC] transition-colors cursor-pointer"
                    >
                      <span className="text-[14px] font-semibold text-[#0F172A]">
                        {faq.question}
                      </span>
                      <ChevronDown
                        className={`w-4 h-4 text-[#64748B] shrink-0 transition-transform ${
                          isOpen ? 'rotate-180 text-[#0E7490]' : ''
                        }`}
                      />
                    </button>
                    {isOpen && (
                      <div className="px-5 pb-4 text-[13px] text-[#475569] leading-relaxed bg-[#F8FAFC]/60">
                        {faq.answer}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Bottom Conversion Band */}
        <section className="bg-[#0B1F3A] text-white rounded-2xl p-8 sm:p-10 lg:p-12 border border-[#163A63] flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
          <div className="max-w-xl space-y-2">
            <h2 className="text-[24px] sm:text-[28px] font-bold tracking-tight">
              {ctaSectionTitle}
            </h2>
            <p className="text-[14px] sm:text-[15px] text-white/75 leading-relaxed">
              {ctaSectionDesc}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onNavigateLogin}
              className="group inline-flex items-center gap-2 px-6 py-3 text-[14px] font-semibold text-white bg-[#0E7490] hover:bg-[#0891B2] rounded-xl transition-colors cursor-pointer"
            >
              <span>{t(lang, 'navLogin')}</span>
              <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
            </button>
            <button
              type="button"
              onClick={onNavigateRegister}
              className="px-5 py-3 text-[14px] font-medium text-white border border-white/25 hover:bg-white/10 rounded-xl transition-colors cursor-pointer"
            >
              {t(lang, 'navRegister')}
            </button>
          </div>
        </section>
      </main>

      {/* Dark Navy Footer */}
      <footer className="bg-[#0B1F3A] text-white/80 mt-10 border-t border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 grid grid-cols-1 md:grid-cols-3 gap-8">
          <div>
            <BrandLogo lightText />
            <p className="text-[13px] text-white/65 mt-3 max-w-xs leading-relaxed">
              {t(lang, 'footerDesc')}
            </p>
          </div>
          <div>
            <h4 className="text-[13px] font-semibold text-white mb-3">{t(lang, 'navFeatures')}</h4>
            <ul className="space-y-2 text-[13px] text-white/70">
              <li>
                <a href="#features" className="hover:text-[#22D3EE] transition-colors">
                  {t(lang, 'navFeatures')}
                </a>
              </li>
              <li>
                <a href="#how-it-works" className="hover:text-[#22D3EE] transition-colors">
                  {t(lang, 'navHowItWorks')}
                </a>
              </li>
              <li>
                <a href="#benefits" className="hover:text-[#22D3EE] transition-colors">
                  {navBenefitsLabel}
                </a>
              </li>
              <li>
                <a href="#faq" className="hover:text-[#22D3EE] transition-colors">
                  {t(lang, 'navFaq')}
                </a>
              </li>
              <li className="flex items-center gap-4 pt-1">
                <button
                  type="button"
                  onClick={onNavigateLogin}
                  className="hover:text-[#22D3EE] transition-colors cursor-pointer"
                >
                  {t(lang, 'navLogin')}
                </button>
                <button
                  type="button"
                  onClick={onNavigateRegister}
                  className="hover:text-[#22D3EE] transition-colors cursor-pointer"
                >
                  {t(lang, 'navRegister')}
                </button>
              </li>
            </ul>
          </div>
          <div>
            <h4 className="text-[13px] font-semibold text-white mb-3">{t(lang, 'footerContact')}</h4>
            <p className="text-[13px] text-white/70">Akademik Z. Xəlilov küç. 33, Bakı</p>
            <p className="text-[13px] text-white/70 mt-1">support@bduflow.edu.az</p>
            <p className="text-[12px] text-white/45 mt-5">
              © {new Date().getFullYear()} BduFlow. {t(lang, 'footerRights')}
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}
