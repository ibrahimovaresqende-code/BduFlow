import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, sendEmailVerification, signOut } from 'firebase/auth';
import { Bot, Menu, X } from 'lucide-react';
import { auth } from './firebase';
import { AdminDashboard, computeLeadershipMetrics, type AdminSection } from './components/AdminDashboard';
import { AuthPages } from './components/AuthPages';
import { BrandLogo } from './components/BrandLogo';
import { EmployeeOverview, type EmployeeSection } from './components/EmployeeOverview';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LandingPage } from './components/LandingPage';
import { MessagesPanel } from './components/MessagesPanel';
import { NotificationsPanel } from './components/NotificationsPanel';
import { ProfileSettingsPanel } from './components/ProfileSettingsPanel';
import { StudentOverviewDashboard } from './components/StudentOverviewDashboard';
import { TicketDetailPage } from './components/TicketDetailPage';
import { TicketListPanel } from './components/TicketListPanel';
import { AIChatPanel } from './components/design-system/AIChatPanel';
import { AISummaryCard } from './components/design-system/AnalyticsWidgets';
import { KnowledgeBasePanel, MobileBottomNavigation } from './components/design-system/NavigationAndFeedback';
import { LanguageSwitcher, NavySidebar, type SidebarNavEntry } from './components/design-system/NavySidebar';
import { RequestCreationCard } from './components/design-system/RequestCreationCard';
import { StudentHeader } from './components/design-system/RequestWidgets';
import { t } from './i18n/translations';
import {
  DEFAULT_PLATFORM_SETTINGS,
  ensureAuthenticatedUserProfile,
  fetchAllRatings,
  fetchAllTicketsAdmin,
  fetchAllUsersAdmin,
  fetchAnnouncements,
  fetchAuditLogs,
  fetchCategories,
  fetchDepartments,
  fetchEmployeeInvites,
  fetchEmployeesDirectory,
  fetchEmployeeTickets,
  fetchFaqs,
  fetchPlatformSettings,
  fetchPublicStats,
  fetchResponseTemplates,
  fetchSlaPolicies,
  fetchStudentTickets,
  fetchUserNotifications,
  subscribeToConversations,
  subscribeToNotifications,
  syncSlaDeadlineWarnings,
} from './services/firestoreService';
import type {
  Announcement,
  AuditLog,
  Category,
  Conversation,
  Department,
  EmployeeInvite,
  EmployeeRecord,
  FaqArticle,
  Language,
  NotificationItem,
  PlatformSettings,
  PublicStats,
  RatingRecord,
  ResponseTemplate,
  SlaPolicy,
  Ticket,
  UserProfile,
} from './types';

type WorkspaceSection =
  | 'overview'
  | 'new_request'
  | 'requests'
  | 'messages'
  | 'knowledge_base'
  | 'notifications'
  | 'ai_assistant'
  | 'human_review'
  | 'analytics'
  | 'templates'
  | 'reports'
  | 'users'
  | 'departments'
  | 'categories'
  | 'sla'
  | 'faq_admin'
  | 'audit_logs'
  | 'settings'
  | 'profile'
  | 'ticket_detail';

function isAdminPathRequested(): boolean {
  if (typeof window === 'undefined') return false;
  const path = window.location.pathname.toLowerCase();
  const hash = window.location.hash.toLowerCase();
  return path === '/admin' || path.startsWith('/admin/') || hash === '#admin';
}

function MainApp() {
  const [lang, setLang] = useState<Language>(() => {
    const saved = localStorage.getItem('bduflow_lang');
    return saved === 'en' || saved === 'ru' || saved === 'az' ? saved : 'az';
  });

  const [publicView, setPublicView] = useState<'landing' | 'login' | 'register'>(() =>
    isAdminPathRequested() ? 'login' : 'landing'
  );
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUserVerified, setFirebaseUserVerified] = useState(true);
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);

  const [activeSection, setActiveSection] = useState<WorkspaceSection>('overview');
  const [selectedTicketId, setSelectedTicketId] = useState<string>('');
  const [selectedChatTicketId, setSelectedChatTicketId] = useState<string>('');
  const [preselectedCategoryId, setPreselectedCategoryId] = useState<string>('');
  const [prefilledRequestText, setPrefilledRequestText] = useState<string>('');
  const [floatingAiOpen, setFloatingAiOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [tabletRightPanelOpen, setTabletRightPanelOpen] = useState(false);
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(max-width: 767px)').matches : false
  );
  const [adminOverdueOnly, setAdminOverdueOnly] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(max-width: 767px)');
    const onChange = (e: MediaQueryListEvent) => setIsMobileViewport(e.matches);
    setIsMobileViewport(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // Shared & Role-Scoped Data
  const [departments, setDepartments] = useState<Department[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [faqs, setFaqs] = useState<FaqArticle[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [publicStats, setPublicStats] = useState<PublicStats | null>(null);
  const [platformSettings, setPlatformSettings] = useState<PlatformSettings>(DEFAULT_PLATFORM_SETTINGS);

  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [slaPolicies, setSlaPolicies] = useState<SlaPolicy[]>([]);
  const [employees, setEmployees] = useState<EmployeeRecord[]>([]);
  const [responseTemplates, setResponseTemplates] = useState<ResponseTemplate[]>([]);

  // Admin-only datasets
  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);
  const [invites, setInvites] = useState<EmployeeInvite[]>([]);
  const [ratings, setRatings] = useState<RatingRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [adminLoadWarnings, setAdminLoadWarnings] = useState<string[]>([]);
  const [dataLoading, setDataLoading] = useState(false);
  const [authInitError, setAuthInitError] = useState('');
  const [retryingAuth, setRetryingAuth] = useState(false);
  const [verifyFeedback, setVerifyFeedback] = useState('');
  const [verifyError, setVerifyError] = useState('');
  const [submitConfirmation, setSubmitConfirmation] = useState<{
    ticketNumber: string;
    departmentName: string;
  } | null>(null);
  const slaSyncedUidRef = useRef<string>('');

  const clearWorkspaceState = useCallback(() => {
    slaSyncedUidRef.current = '';
    setCurrentUser(null);
    setTickets([]);
    setConversations([]);
    setNotifications([]);
    setAllUsers([]);
    setInvites([]);
    setRatings([]);
    setAuditLogs([]);
    setAdminLoadWarnings([]);
    setEmployees([]);
    setSlaPolicies([]);
    setResponseTemplates([]);
    setSelectedTicketId('');
    setSelectedChatTicketId('');
    setPreselectedCategoryId('');
    setPrefilledRequestText('');
    setAdminOverdueOnly(false);
    setAuthInitError('');
    setSubmitConfirmation(null);
  }, []);

  const consumePendingRegDefaults = (uid: string): Partial<UserProfile> => {
    try {
      const localKey = `bduflow_pending_reg_${uid}`;
      const raw = sessionStorage.getItem('bduflow_pending_reg') || localStorage.getItem(localKey);
      if (!raw) return {};
      const parsed = JSON.parse(raw) as {
        uid?: string;
        fullName?: string;
        studentId?: string;
        faculty?: string;
        specialization?: string;
        studyYear?: string;
        preferredLang?: Language;
      };
      if (parsed.uid && parsed.uid !== uid) return {};
      sessionStorage.removeItem('bduflow_pending_reg');
      localStorage.removeItem(localKey);
      return {
        fullName: parsed.fullName,
        studentId: parsed.studentId,
        faculty: parsed.faculty,
        specialization: parsed.specialization,
        studyYear: parsed.studyYear,
        preferredLang: parsed.preferredLang,
      };
    } catch {
      return {};
    }
  };

  useEffect(() => {
    document.documentElement.classList.remove('dark');
    localStorage.setItem('bduflow_lang', lang);
    document.documentElement.lang = lang;
  }, [lang]);

  const loadPublicCatalogs = useCallback(async () => {
    try {
      const [depts, cats, faqList, stats, anns] = await Promise.all([
        fetchDepartments(),
        fetchCategories(),
        fetchFaqs(false),
        fetchPublicStats(),
        fetchAnnouncements(true),
      ]);
      setDepartments(depts);
      setCategories(cats);
      setFaqs(faqList);
      setPublicStats(stats);
      setAnnouncements(anns);
    } catch (err) {
      console.warn('Failed to load public catalogs:', err);
    }
  }, []);

  const loadAuthenticatedWorkspace = useCallback(async (profile: UserProfile) => {
    setDataLoading(true);
    try {
      const warnings: string[] = [];
      const formatLoadErr = (reason: unknown): string => {
        const raw = reason instanceof Error ? reason.message : String(reason || 'failed');
        try {
          const parsed = JSON.parse(raw) as { error?: string };
          if (parsed && typeof parsed.error === 'string' && parsed.error.trim()) {
            return parsed.error.trim();
          }
        } catch {
          // Not JSON
        }
        return raw;
      };
      const [deptsRes, catsRes, policiesRes, notifsRes, annsRes, settingsRes] = await Promise.allSettled([
        fetchDepartments(),
        fetchCategories(),
        fetchSlaPolicies(),
        fetchUserNotifications(profile.uid),
        fetchAnnouncements(profile.role !== 'admin'),
        fetchPlatformSettings(),
      ]);

      if (deptsRes.status === 'fulfilled') setDepartments(deptsRes.value);
      else warnings.push(`departments: ${formatLoadErr(deptsRes.reason)}`);

      if (catsRes.status === 'fulfilled') setCategories(catsRes.value);
      else warnings.push(`categories: ${formatLoadErr(catsRes.reason)}`);

      if (policiesRes.status === 'fulfilled') setSlaPolicies(policiesRes.value);
      else warnings.push(`sla_policies: ${formatLoadErr(policiesRes.reason)}`);

      if (notifsRes.status === 'fulfilled') setNotifications(notifsRes.value);
      else warnings.push(`notifications: ${formatLoadErr(notifsRes.reason)}`);

      if (annsRes.status === 'fulfilled') setAnnouncements(annsRes.value);
      else warnings.push(`announcements: ${formatLoadErr(annsRes.reason)}`);

      if (settingsRes.status === 'fulfilled') setPlatformSettings(settingsRes.value);

      if (profile.role === 'admin') {
        const [tktsRes, usrsRes, empsRes, invsRes, rtsRes, logsRes, faqsRes, tplsRes] =
          await Promise.allSettled([
            fetchAllTicketsAdmin(),
            fetchAllUsersAdmin(),
            fetchEmployeesDirectory(),
            fetchEmployeeInvites(),
            fetchAllRatings(),
            fetchAuditLogs(),
            fetchFaqs(true),
            fetchResponseTemplates(),
          ]);

        if (tktsRes.status === 'fulfilled') setTickets(tktsRes.value);
        else warnings.push(`tickets: ${formatLoadErr(tktsRes.reason)}`);

        if (usrsRes.status === 'fulfilled') setAllUsers(usrsRes.value);
        else warnings.push(`users: ${formatLoadErr(usrsRes.reason)}`);

        if (empsRes.status === 'fulfilled') setEmployees(empsRes.value);
        else warnings.push(`employees: ${formatLoadErr(empsRes.reason)}`);

        if (invsRes.status === 'fulfilled') setInvites(invsRes.value);
        else warnings.push(`employee_invites: ${formatLoadErr(invsRes.reason)}`);

        if (rtsRes.status === 'fulfilled') setRatings(rtsRes.value);
        else warnings.push(`ratings: ${formatLoadErr(rtsRes.reason)}`);

        if (logsRes.status === 'fulfilled') setAuditLogs(logsRes.value);
        else warnings.push(`audit_logs: ${formatLoadErr(logsRes.reason)}`);

        if (faqsRes.status === 'fulfilled') setFaqs(faqsRes.value);
        else warnings.push(`faq_articles: ${formatLoadErr(faqsRes.reason)}`);

        if (tplsRes.status === 'fulfilled') setResponseTemplates(tplsRes.value);

        setAdminLoadWarnings(warnings);
        if (warnings.length > 0) {
          console.warn('Admin workspace partial load warnings:', warnings);
        }
      } else if (profile.role === 'employee') {
        setAdminLoadWarnings([]);
        if (warnings.length > 0) {
          console.warn('Employee workspace partial load warnings:', warnings);
        }
        const [empTkts, emps, faqList, tpls] = await Promise.all([
          fetchEmployeeTickets(profile.departmentId || 'dept_general', profile.uid, profile.assignedCategories || []),
          fetchEmployeesDirectory(),
          fetchFaqs(true),
          fetchResponseTemplates(),
        ]);
        setTickets(empTkts);
        setEmployees(emps);
        setFaqs(faqList);
        setResponseTemplates(tpls);
      } else {
        setAdminLoadWarnings([]);
        if (warnings.length > 0) {
          console.warn('Student workspace partial load warnings:', warnings);
        }
        const [stuTkts, faqList] = await Promise.all([
          fetchStudentTickets(profile.uid),
          fetchFaqs(false),
        ]);
        setTickets(stuTkts);
        setFaqs(faqList);
      }
    } catch (err) {
      console.error('Workspace load error:', err);
      if (profile.role === 'admin') {
        setAdminLoadWarnings([err instanceof Error ? err.message : 'Unable to load workspace data.']);
      }
    } finally {
      setDataLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPublicCatalogs();
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        clearWorkspaceState();
        setFirebaseUserVerified(true);
        setAuthReady(true);
        return;
      }
      if (!fbUser.emailVerified) {
        clearWorkspaceState();
        setFirebaseUserVerified(false);
        setAuthReady(true);
        return;
      }
      setFirebaseUserVerified(true);
      setVerifyFeedback('');
      setVerifyError('');
      setAuthInitError('');
      try {
        const regDefaults = consumePendingRegDefaults(fbUser.uid);
        const profile = await ensureAuthenticatedUserProfile({ preferredLang: lang, ...regDefaults });
        setCurrentUser(profile);
        if (profile) {
          setActiveSection(
            profile.role === 'admin'
              ? 'analytics'
              : profile.role === 'employee'
              ? 'requests'
              : 'overview'
          );
          await loadAuthenticatedWorkspace(profile);
        }
      } catch (err) {
        console.error('Auth initialization error:', err);
        setAuthInitError(err instanceof Error ? err.message : 'Unable to load workspace profile.');
      } finally {
        setAuthReady(true);
      }
    });
    return unsub;
  }, [loadPublicCatalogs, loadAuthenticatedWorkspace, clearWorkspaceState]);

  // Real-time Firestore listeners for Notifications and Live Chat Conversations
  useEffect(() => {
    if (!currentUser?.uid || !currentUser.isActive) {
      setConversations([]);
      return;
    }
    const unsubNotifs = subscribeToNotifications(
      currentUser.uid,
      (items) => {
        setNotifications(items);
      },
      (err) => {
        console.error('Notifications subscription error:', err);
      }
    );
    const unsubConvs = subscribeToConversations(
      currentUser,
      (items) => {
        setConversations(items);
      },
      (err) => {
        console.error('Conversations subscription error:', err);
      }
    );
    return () => {
      unsubNotifs();
      unsubConvs();
    };
  }, [currentUser?.uid, currentUser?.role, currentUser?.departmentId, currentUser?.isActive]);

  // Non-spam SLA warning alert sync once per authenticated session load
  useEffect(() => {
    if (!currentUser || dataLoading || tickets.length === 0) return;
    if (slaSyncedUidRef.current === currentUser.uid) return;
    slaSyncedUidRef.current = currentUser.uid;
    void syncSlaDeadlineWarnings(tickets, currentUser, notifications);
  }, [currentUser, dataLoading, tickets, notifications]);

  const handleRefreshWorkspace = async () => {
    if (!currentUser) return;
    await loadAuthenticatedWorkspace(currentUser);
  };

  const handleRefreshCatalogsOnly = useCallback(async () => {
    try {
      const [depts, cats] = await Promise.all([fetchDepartments(), fetchCategories()]);
      setDepartments(depts);
      setCategories(cats);
    } catch (err) {
      console.warn('Failed to refresh categories/departments:', err);
    }
  }, []);

  const refreshedEmptyCatsForVisitRef = useRef(false);
  useEffect(() => {
    if (!currentUser || currentUser.role !== 'student' || activeSection !== 'new_request') {
      refreshedEmptyCatsForVisitRef.current = false;
      return;
    }
    if (refreshedEmptyCatsForVisitRef.current) return;
    if (categories.some((c) => c.isActive === true)) return;
    refreshedEmptyCatsForVisitRef.current = true;
    void handleRefreshCatalogsOnly();
  }, [currentUser, activeSection, categories, handleRefreshCatalogsOnly]);

  const handleLogout = async () => {
    const loggedOutUid = auth.currentUser?.uid || currentUser?.uid;
    try {
      sessionStorage.removeItem('bduflow_pending_reg');
      if (loggedOutUid) {
        localStorage.removeItem(`bduflow_pending_reg_${loggedOutUid}`);
      }
    } catch {
      // Ignore storage unavailable
    }
    await signOut(auth);
    clearWorkspaceState();
    setPublicView('landing');
    setActiveSection('overview');
    if (typeof window !== 'undefined' && isAdminPathRequested()) {
      window.history.replaceState({}, '', '/');
    }
  };

  const leadershipMetrics = useMemo(
    () => computeLeadershipMetrics(tickets, departments, lang),
    [tickets, departments, lang]
  );

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F4F7FA] text-sm text-[#64748B]">
        {t(lang, 'loadingText')}
      </div>
    );
  }

  // Email verification gate
  if (!firebaseUserVerified && auth.currentUser) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F4F7FA] p-6">
        <div className="max-w-md w-full bg-white border border-[#E2E8F0] rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-lg font-bold text-[#0F172A]">
              {lang === 'az'
                ? 'Universitet e-poçtunuzu təsdiqləyin'
                : lang === 'ru'
                ? 'Подтвердите университетский email'
                : 'Verify Your University Email'}
            </h2>
            <LanguageSwitcher lang={lang} onChangeLang={setLang} variant="light" />
          </div>
          <p className="text-xs text-[#64748B] leading-relaxed">
            {lang === 'az' ? (
              <>
                Təsdiq linki <span className="font-semibold text-[#0F172A]">{auth.currentUser.email}</span> ünvanına göndərildi. Linkə kliklədikdən sonra aşağıdan yoxlayın.
              </>
            ) : lang === 'ru' ? (
              <>
                Ссылка подтверждения отправлена на <span className="font-semibold text-[#0F172A]">{auth.currentUser.email}</span>. Перейдите по ссылке и нажмите кнопку ниже.
              </>
            ) : (
              <>
                A verification link was sent to <span className="font-semibold text-[#0F172A]">{auth.currentUser.email}</span>. Click the link in your inbox, then refresh below.
              </>
            )}
          </p>
          {verifyFeedback && (
            <div className="p-2.5 rounded-lg bg-[#ECFDF5] text-xs text-[#0F766E]">{verifyFeedback}</div>
          )}
          {verifyError && (
            <div className="p-2.5 rounded-lg bg-[#FEF2F2] text-xs text-[#B91C1C]">{verifyError}</div>
          )}
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={async () => {
                setVerifyError('');
                setVerifyFeedback('');
                try {
                  await auth.currentUser?.reload();
                  if (auth.currentUser?.emailVerified) {
                    setFirebaseUserVerified(true);
                    const regDefaults = consumePendingRegDefaults(auth.currentUser.uid);
                    const profile = await ensureAuthenticatedUserProfile({ preferredLang: lang, ...regDefaults });
                    setCurrentUser(profile);
                    if (profile) {
                      setActiveSection(
                        profile.role === 'admin'
                          ? 'analytics'
                          : profile.role === 'employee'
                          ? 'requests'
                          : 'overview'
                      );
                      await loadAuthenticatedWorkspace(profile);
                    }
                  } else {
                    setVerifyError(
                      lang === 'az'
                        ? 'E-poçt hələ təsdiqlənməyib. Zəhmət olmasa gələn qutusunu yoxlayın.'
                        : lang === 'ru'
                        ? 'Email еще не подтвержден. Проверьте входящие письма.'
                        : 'Email is not verified yet. Please check your inbox and spam folder.'
                    );
                  }
                } catch (err) {
                  setVerifyError(err instanceof Error ? err.message : 'Unable to check verification status.');
                }
              }}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#0B1F3A] rounded-lg"
            >
              {lang === 'az'
                ? 'E-poçtumu təsdiqlədim'
                : lang === 'ru'
                ? 'Я подтвердил(а) email'
                : 'I Verified My Email'}
            </button>
            <button
              type="button"
              onClick={async () => {
                if (!auth.currentUser) return;
                setVerifyError('');
                setVerifyFeedback('');
                try {
                  await sendEmailVerification(auth.currentUser);
                  setVerifyFeedback(
                    lang === 'az'
                      ? 'Təsdiq məktubu yenidən göndərildi.'
                      : lang === 'ru'
                      ? 'Письмо с подтверждением отправлено повторно.'
                      : 'Verification email resent.'
                  );
                } catch (err) {
                  setVerifyError(err instanceof Error ? err.message : 'Unable to resend verification email.');
                }
              }}
              className="px-4 py-2 text-xs font-medium border border-[#E2E8F0] rounded-lg text-[#0F172A]"
            >
              {lang === 'az' ? 'Yenidən göndər' : lang === 'ru' ? 'Отправить повторно' : 'Resend Email'}
            </button>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="px-4 py-2 text-xs text-[#64748B] hover:underline"
            >
              {t(lang, 'logout')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Auth profile initialization recovery guard
  if (auth.currentUser && firebaseUserVerified && !currentUser && authInitError) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F4F7FA] p-6">
        <div className="max-w-md w-full bg-white border border-[#E2E8F0] rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-lg font-bold text-[#0F172A]">
              {lang === 'az'
                ? 'Sessiya yüklənə bilmədi'
                : lang === 'ru'
                ? 'Не удалось загрузить сессию'
                : 'Unable to Load Session'}
            </h2>
            <LanguageSwitcher lang={lang} onChangeLang={setLang} variant="light" />
          </div>
          <p className="text-xs text-[#B91C1C] bg-[#FEF2F2] p-3 rounded-lg">{authInitError}</p>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              disabled={retryingAuth}
              onClick={async () => {
                if (!auth.currentUser) return;
                setRetryingAuth(true);
                setAuthInitError('');
                try {
                  const regDefaults = consumePendingRegDefaults(auth.currentUser.uid);
                  const profile = await ensureAuthenticatedUserProfile({ preferredLang: lang, ...regDefaults });
                  setCurrentUser(profile);
                  if (profile) {
                    setActiveSection(
                      profile.role === 'admin'
                        ? 'analytics'
                        : profile.role === 'employee'
                        ? 'requests'
                        : 'overview'
                    );
                    await loadAuthenticatedWorkspace(profile);
                  }
                } catch (err) {
                  setAuthInitError(err instanceof Error ? err.message : 'Unable to load workspace profile.');
                } finally {
                  setRetryingAuth(false);
                }
              }}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#0B1F3A] rounded-lg hover:bg-[#102A4C] disabled:opacity-50"
            >
              {lang === 'az' ? 'Yenidən cəhd et' : lang === 'ru' ? 'Повторить' : 'Retry'}
            </button>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="px-4 py-2 text-xs font-medium border border-[#E2E8F0] rounded-lg text-[#0F172A]"
            >
              {t(lang, 'logout')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Unauthenticated Public Views
  if (!currentUser) {
    return (
      <>
        {publicView === 'landing' ? (
          <LandingPage
            lang={lang}
            onChangeLang={setLang}
            departments={departments}
            faqs={faqs}
            publicStats={publicStats}
            onNavigateLogin={() => setPublicView('login')}
            onNavigateRegister={() => setPublicView('register')}
            onOpenAiChat={() => setFloatingAiOpen(true)}
          />
        ) : (
          <AuthPages
            mode={publicView}
            lang={lang}
            onChangeLang={setLang}
            onSwitchMode={(m) => setPublicView(m)}
            onBackHome={() => setPublicView('landing')}
            onAuthComplete={() => {}}
          />
        )}

        {/* Public Floating AI Helper */}
        <div className="fixed bottom-5 right-5 z-50">
          {floatingAiOpen ? (
            <AIChatPanel
              lang={lang}
              currentUser={null}
              faqs={faqs}
              categories={categories}
              departments={departments}
              userTickets={[]}
              variant="floating"
              onClose={() => setFloatingAiOpen(false)}
            />
          ) : (
            <button
              type="button"
              onClick={() => setFloatingAiOpen(true)}
              aria-label={t(lang, 'bduHelperTitle')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-[#0B1F3A] text-white border border-white/15 hover:bg-[#102A4C] transition-colors text-xs font-semibold"
            >
              <Bot className="w-4 h-4" />
              <span>{t(lang, 'bduHelperTitle')}</span>
            </button>
          )}
        </div>
      </>
    );
  }

  // Deactivated account guard
  if (!currentUser.isActive) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F4F7FA] p-6">
        <div className="max-w-md w-full bg-white border border-[#E2E8F0] rounded-xl p-6 space-y-4">
          <h2 className="text-lg font-bold text-[#0F172A]">
            {lang === 'az' ? 'Hesab deaktiv edilib' : lang === 'ru' ? 'Аккаунт деактивирован' : 'Account Deactivated'}
          </h2>
          <p className="text-xs text-[#64748B]">
            {lang === 'az'
              ? 'BduFlow hesabınız administrator tərəfindən deaktiv edilib.'
              : lang === 'ru'
              ? 'Ваш аккаунт BduFlow деактивирован администратором.'
              : 'Your BduFlow account has been deactivated by an administrator.'}
          </p>
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="px-4 py-2 text-xs font-semibold text-white bg-[#0B1F3A] rounded-lg"
          >
            {t(lang, 'logout')}
          </button>
        </div>
      </div>
    );
  }

  const unreadNotifications = notifications.filter((n) => !n.isRead).length;
  const unreadMessagesCount = conversations.reduce(
    (sum, c) => sum + (currentUser.role === 'student' ? c.unreadForStudent || 0 : c.unreadForStaff || 0),
    0
  );
  const humanReviewCount = tickets.filter(
    (tkt) =>
      tkt.status !== 'resolved' &&
      tkt.status !== 'rejected' &&
      (tkt.needsHumanReview === true ||
        tkt.departmentId === 'ADMIN_REVIEW_QUEUE' ||
        (typeof tkt.aiConfidence === 'number' &&
          tkt.aiConfidence < platformSettings.autoRouteConfidenceThreshold))
  ).length;

  const openTicket = (id: string) => {
    setSelectedTicketId(id);
    setActiveSection('ticket_detail');
  };

  const openTicketChat = (id: string) => {
    setSelectedChatTicketId(id);
    setActiveSection('messages');
  };

  // Enforce strict role guard on workspace sections
  const resolveSafeSection = (): WorkspaceSection => {
    if (currentUser.role === 'student') {
      const allowed: WorkspaceSection[] = [
        'overview',
        'new_request',
        'requests',
        'messages',
        'knowledge_base',
        'notifications',
        'ai_assistant',
        'profile',
        'ticket_detail',
      ];
      return allowed.includes(activeSection) ? activeSection : 'overview';
    }
    if (currentUser.role === 'employee') {
      const allowed: WorkspaceSection[] = [
        'requests',
        'messages',
        'human_review',
        'analytics',
        'templates',
        'notifications',
        'profile',
        'ticket_detail',
      ];
      return allowed.includes(activeSection) ? activeSection : 'requests';
    }
    const allowedAdmin: WorkspaceSection[] = [
      'analytics',
      'requests',
      'messages',
      'human_review',
      'reports',
      'users',
      'departments',
      'categories',
      'sla',
      'faq_admin',
      'audit_logs',
      'settings',
      'notifications',
      'profile',
      'ticket_detail',
    ];
    return allowedAdmin.includes(activeSection) ? activeSection : 'analytics';
  };

  const safeSection = resolveSafeSection();

  // Sidebar items matching PDF views + Mesajlar Live Chat + Admin Settings
  let navItems: SidebarNavEntry[] = [];
  let secondaryItems: SidebarNavEntry[] = [];

  if (currentUser.role === 'student') {
    navItems = [
      { id: 'overview', label: t(lang, 'navHomePage') },
      { id: 'new_request', label: t(lang, 'sidebarNewRequest') },
      { id: 'requests', label: t(lang, 'sidebarMyRequests') },
      { id: 'messages', label: t(lang, 'navMessages'), badgeCount: unreadMessagesCount },
      { id: 'knowledge_base', label: t(lang, 'navKnowledgeBase') },
      { id: 'notifications', label: t(lang, 'sidebarNotifications'), badgeCount: unreadNotifications },
    ];
  } else if (currentUser.role === 'employee') {
    navItems = [
      { id: 'requests', label: t(lang, 'navIncomingRequests') },
      { id: 'messages', label: t(lang, 'navMessages'), badgeCount: unreadMessagesCount },
      { id: 'human_review', label: t(lang, 'navHumanReview'), badgeCount: humanReviewCount },
      { id: 'analytics', label: t(lang, 'navAnalyticsShort') },
      { id: 'templates', label: t(lang, 'navTemplates') },
    ];
    secondaryItems = [
      { id: 'notifications', label: t(lang, 'sidebarNotifications'), badgeCount: unreadNotifications },
    ];
  } else {
    navItems = [
      { id: 'requests', label: t(lang, 'navIncomingRequests') },
      { id: 'messages', label: t(lang, 'navMessages'), badgeCount: unreadMessagesCount },
      { id: 'human_review', label: t(lang, 'navHumanReview'), badgeCount: humanReviewCount },
      { id: 'analytics', label: t(lang, 'navAnalyticsShort') },
      { id: 'reports', label: t(lang, 'navReports') },
    ];
    secondaryItems = [
      { id: 'users', label: t(lang, 'sidebarUsers') },
      { id: 'departments', label: t(lang, 'sidebarDepartments') },
      { id: 'categories', label: t(lang, 'sidebarCategories') },
      { id: 'sla', label: t(lang, 'sidebarSlaPolicies') },
      { id: 'faq_admin', label: t(lang, 'sidebarFaqAdmin') },
      { id: 'audit_logs', label: t(lang, 'sidebarAuditLogs') },
      { id: 'settings', label: t(lang, 'sidebarSettings') },
      { id: 'notifications', label: t(lang, 'sidebarNotifications'), badgeCount: unreadNotifications },
    ];
  }

  const showStudentDesktopRightAi =
    currentUser.role === 'student' &&
    safeSection !== 'messages' &&
    safeSection !== 'overview' &&
    safeSection !== 'ai_assistant';
  const showAdminDesktopRightAi = currentUser.role === 'admin' && safeSection === 'analytics';
  const hasDesktopRightPanel = showStudentDesktopRightAi || showAdminDesktopRightAi;
  const isStudentMobileChatPage =
    isMobileViewport && currentUser.role === 'student' && safeSection === 'ai_assistant';

  const handlePrefillFromChat = (text: string, catId?: string) => {
    setPrefilledRequestText(text);
    if (catId) setPreselectedCategoryId(catId);
    setTabletRightPanelOpen(false);
    setActiveSection('new_request');
  };

  const bgClass = currentUser.themePref === 'crisp' ? 'bg-[#F8FAFC]' : 'bg-[#F4F7FA]';

  return (
    <div className={`min-h-screen flex ${bgClass} text-[#0F172A]`}>
      {/* Left Navy Sidebar (PDF Page 1, 2, 3) */}
      <NavySidebar
        user={currentUser}
        departments={departments}
        lang={lang}
        onChangeLang={setLang}
        navItems={navItems}
        secondaryItems={secondaryItems}
        roleBadgeLabel={currentUser.role === 'admin' ? 'Admin Panel' : undefined}
        secondarySectionLabel={currentUser.role === 'admin' ? 'Admin Panel' : undefined}
        activeId={safeSection}
        onSelect={(id) => {
          setAdminOverdueOnly(false);
          setActiveSection(id as WorkspaceSection);
        }}
        onOpenProfile={() => setActiveSection('profile')}
        onLogout={() => void handleLogout()}
        mobileOpen={mobileNavOpen}
        onCloseMobile={() => setMobileNavOpen(false)}
      />

      {/* Main Column + Mobile Top Bar */}
      <div className="flex-1 min-w-0 flex flex-col min-h-screen">
        {/* Compact Mobile Top Header (hidden on Student Page 4 AI chat so navy AI header is flush at top) */}
        {!isStudentMobileChatPage && (
          <header className="md:hidden h-14 px-4 bg-[#0B1F3A] text-white border-b border-white/10 flex items-center justify-between gap-3 shrink-0 sticky top-0 z-30">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open menu"
              className="p-1.5 rounded-lg text-white/90 hover:text-white hover:bg-white/10"
            >
              <Menu className="w-5 h-5" />
            </button>
            <BrandLogo lightText size="sm" />
            <LanguageSwitcher lang={lang} onChangeLang={setLang} variant="navy" />
          </header>
        )}

        {/* Tablet Right Panel Toggle Bar (shown between md and lg when a right AI panel applies) */}
        {hasDesktopRightPanel && (
          <div className="hidden md:flex lg:hidden items-center justify-end px-5 pt-3">
            <button
              type="button"
              onClick={() => setTabletRightPanelOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-[#E2E8F0] text-xs font-semibold text-[#0B1F3A]"
            >
              <Bot className="w-3.5 h-3.5 text-[#0E7490]" />
              <span>{currentUser.role === 'admin' ? t(lang, 'aiSummaryTitle') : t(lang, 'bduHelperTitle')}</span>
            </button>
          </div>
        )}

        {/* Mobile Page 4 Full-Height Assistant Above Bottom Navigation */}
        {isStudentMobileChatPage ? (
          <div className="md:hidden h-[calc(100dvh-56px)] flex flex-col">
            <AIChatPanel
              lang={lang}
              currentUser={currentUser}
              faqs={faqs}
              categories={categories}
              departments={departments}
              slaPolicies={slaPolicies}
              userTickets={tickets}
              variant="mobile_page"
              onPrefillRequest={handlePrefillFromChat}
              onTicketCreated={(created) => {
                setSubmitConfirmation({
                  ticketNumber: created.ticketNumber,
                  departmentName: created.departmentName || created.departmentId,
                });
                void handleRefreshWorkspace();
              }}
              onOpenTicket={openTicket}
            />
          </div>
        ) : (
          <main
            className={`flex-1 px-4 sm:px-6 lg:px-8 py-6 pb-20 md:pb-8 w-full ${
              currentUser.role === 'student' && safeSection === 'overview'
                ? 'max-w-6xl'
                : 'max-w-5xl'
            }`}
          >
            {/* Subtle Active Announcements */}
            {announcements.length > 0 &&
              (safeSection === 'overview' || safeSection === 'requests' || safeSection === 'analytics') && (
                <div className="mb-5 px-4 py-2.5 rounded-xl bg-white border border-[#E2E8F0] text-xs text-[#0F172A] flex flex-wrap items-center gap-2">
                  <span className="px-2 py-0.5 rounded-full bg-[#ECFEFF] text-[#0E7490] font-semibold">
                    {lang === 'az' ? 'Elan' : lang === 'ru' ? 'Объявление' : 'Notice'}
                  </span>
                  <span className="font-semibold">
                    {lang === 'en'
                      ? announcements[0].titleEn
                      : lang === 'ru'
                      ? announcements[0].titleRu
                      : announcements[0].titleAz}
                  </span>
                  <span className="text-[#64748B]">
                    {lang === 'en'
                      ? announcements[0].bodyEn
                      : lang === 'ru'
                      ? announcements[0].bodyRu
                      : announcements[0].bodyAz}
                  </span>
                </div>
              )}

            {submitConfirmation && (
              <div className="mb-5 px-4 py-3 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] text-xs text-[#0F766E] flex items-start justify-between gap-3">
                <div className="space-y-0.5">
                  <p className="font-bold">
                    {t(lang, 'requestSubmitSuccessTitle')} —{' '}
                    <span className="font-mono-tabular">{submitConfirmation.ticketNumber}</span>
                  </p>
                  <p className="text-[11px]">
                    {t(lang, 'requestSubmitSuccessDesc')} ({submitConfirmation.departmentName})
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Close notification"
                  onClick={() => setSubmitConfirmation(null)}
                  className="p-1 text-[#0F766E]/80 hover:text-[#0F766E] shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {safeSection === 'ticket_detail' && selectedTicketId ? (
              <TicketDetailPage
                ticketId={selectedTicketId}
                currentUser={currentUser}
                departments={departments}
                categories={categories}
                employees={employees}
                faqs={faqs}
                recentTickets={tickets}
                templates={responseTemplates}
                enableAiDrafts={platformSettings.enableAiDrafts}
                lang={lang}
                onBack={() => setActiveSection(currentUser.role === 'student' ? 'overview' : 'requests')}
                onOpenChat={openTicketChat}
                onSelectTicket={openTicket}
                onUpdated={() => void handleRefreshWorkspace()}
              />
            ) : safeSection === 'messages' ? (
              <MessagesPanel
                currentUser={currentUser}
                conversations={conversations}
                tickets={tickets}
                departments={departments}
                templates={responseTemplates}
                selectedTicketId={selectedChatTicketId}
                onSelectTicketId={setSelectedChatTicketId}
                onOpenTicket={openTicket}
                lang={lang}
              />
            ) : safeSection === 'notifications' ? (
              <NotificationsPanel
                notifications={notifications}
                lang={lang}
                onSelectTicket={openTicket}
                onOpenChat={openTicketChat}
                onRefresh={handleRefreshWorkspace}
              />
            ) : safeSection === 'profile' ? (
              <ProfileSettingsPanel
                user={currentUser}
                lang={lang}
                onChangeLang={setLang}
                onSaved={async () => {
                  const updated = await ensureAuthenticatedUserProfile({ preferredLang: lang });
                  if (updated) setCurrentUser(updated);
                }}
              />
            ) : currentUser.role === 'student' ? (
              safeSection === 'new_request' ? (
                <div className="space-y-6">
                  <StudentHeader fullName={currentUser.fullName} lang={lang} />
                  <RequestCreationCard
                    student={currentUser}
                    categories={categories}
                    departments={departments}
                    slaPolicies={slaPolicies}
                    faqs={faqs}
                    existingTickets={tickets}
                    confidenceThreshold={platformSettings.autoRouteConfidenceThreshold}
                    enableDuplicateDetection={platformSettings.enableDuplicateDetection}
                    lang={lang}
                    prefilledText={prefilledRequestText}
                    initialCategoryId={preselectedCategoryId}
                    onCreated={async (created) => {
                      setPreselectedCategoryId('');
                      setPrefilledRequestText('');
                      setTickets((prev) => (prev.some((tkt) => tkt.id === created.id) ? prev : [created, ...prev]));
                      setSubmitConfirmation({
                        ticketNumber: created.ticketNumber,
                        departmentName: created.departmentName || created.departmentId,
                      });
                      openTicket(created.id);
                      void handleRefreshWorkspace();
                    }}
                    onOpenExistingTicket={openTicket}
                    onOpenFaqArticle={() => setActiveSection('knowledge_base')}
                    onRefreshCatalogs={handleRefreshCatalogsOnly}
                  />
                </div>
              ) : safeSection === 'requests' ? (
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-3">
                    <h1 className="text-[22px] font-bold text-[#0F172A]">{t(lang, 'sidebarMyRequests')}</h1>
                    <button
                      type="button"
                      onClick={() => setActiveSection('new_request')}
                      className="px-4 py-2 rounded-lg bg-[#0B1F3A] hover:bg-[#102A4C] text-white text-xs font-semibold"
                    >
                      {t(lang, 'sidebarNewRequest')}
                    </button>
                  </div>
                  <TicketListPanel
                    tickets={tickets}
                    categories={categories}
                    departments={departments}
                    employees={employees}
                    conversations={conversations}
                    cardView={true}
                    lang={lang}
                    loading={dataLoading}
                    onSelectTicket={openTicket}
                    onOpenChat={openTicketChat}
                    onCreateNew={() => setActiveSection('new_request')}
                  />
                </div>
              ) : safeSection === 'knowledge_base' ? (
                <KnowledgeBasePanel
                  faqs={faqs}
                  categories={categories}
                  departments={departments}
                  lang={lang}
                  onUseCategory={(catId) => {
                    setPreselectedCategoryId(catId);
                    setActiveSection('new_request');
                  }}
                />
              ) : safeSection === 'ai_assistant' ? (
                /* Full-height BDU Assistant page on tablet/desktop (>= 768px) */
                <div className="h-[calc(100dvh-48px)] max-h-[820px] min-h-[540px] max-w-4xl mx-auto border border-[#E2E8F0] rounded-xl overflow-hidden bg-white shadow-sm">
                  <AIChatPanel
                    lang={lang}
                    currentUser={currentUser}
                    faqs={faqs}
                    categories={categories}
                    departments={departments}
                    slaPolicies={slaPolicies}
                    userTickets={tickets}
                    variant="desktop_panel"
                    onPrefillRequest={handlePrefillFromChat}
                    onTicketCreated={(created) => {
                      setTickets((prev) => (prev.some((tkt) => tkt.id === created.ticketNumber || tkt.id === created.id) ? prev : [created, ...prev]));
                      setSubmitConfirmation({
                        ticketNumber: created.ticketNumber,
                        departmentName: created.departmentName || created.departmentId,
                      });
                      void handleRefreshWorkspace();
                    }}
                    onOpenTicket={openTicket}
                  />
                </div>
              ) : (
                /* Student Dashboard Overview (Informative only — request creation lives exclusively in "New Request") */
                <StudentOverviewDashboard
                  student={currentUser}
                  tickets={tickets}
                  notifications={notifications}
                  conversations={conversations}
                  departments={departments}
                  lang={lang}
                  loading={dataLoading}
                  onSelectTicket={openTicket}
                  onOpenChat={openTicketChat}
                  onViewAllRequests={() => setActiveSection('requests')}
                  onViewAllNotifications={() => setActiveSection('notifications')}
                  onOpenAiAssistant={() => setActiveSection('ai_assistant')}
                  onRefresh={handleRefreshWorkspace}
                />
              )
            ) : currentUser.role === 'employee' ? (
              <EmployeeOverview
                employee={currentUser}
                tickets={tickets}
                categories={categories}
                departments={departments}
                templates={responseTemplates}
                confidenceThreshold={platformSettings.autoRouteConfidenceThreshold}
                lang={lang}
                section={
                  (safeSection === 'human_review' ||
                  safeSection === 'analytics' ||
                  safeSection === 'templates'
                    ? safeSection
                    : 'requests') as EmployeeSection
                }
                loading={dataLoading}
                onSelectTicket={openTicket}
                onOpenChat={openTicketChat}
                onRefresh={handleRefreshWorkspace}
              />
            ) : (
              <AdminDashboard
                section={
                  (safeSection === 'requests' ||
                  safeSection === 'human_review' ||
                  safeSection === 'reports' ||
                  safeSection === 'users' ||
                  safeSection === 'departments' ||
                  safeSection === 'categories' ||
                  safeSection === 'sla' ||
                  safeSection === 'faq_admin' ||
                  safeSection === 'audit_logs' ||
                  safeSection === 'settings'
                    ? safeSection
                    : 'analytics') as AdminSection
                }
                admin={currentUser}
                tickets={tickets}
                users={allUsers}
                employees={employees}
                invites={invites}
                departments={departments}
                categories={categories}
                slaPolicies={slaPolicies}
                ratings={ratings}
                faqs={faqs}
                announcements={announcements}
                auditLogs={auditLogs}
                platformSettings={platformSettings}
                lang={lang}
                loading={dataLoading}
                overdueFilterActive={adminOverdueOnly}
                workspaceLoadWarnings={adminLoadWarnings}
                onClearOverdueFilter={() => setAdminOverdueOnly(false)}
                onSelectTicket={openTicket}
                onOpenChat={openTicketChat}
                onRefreshAll={handleRefreshWorkspace}
              />
            )}
          </main>
        )}
      </div>

      {/* Desktop Fixed Right AI Column (PDF Page 1 Student / PDF Page 3 Admin) */}
      {hasDesktopRightPanel && (
        <aside className="hidden lg:block w-[330px] xl:w-[350px] shrink-0 h-screen sticky top-0">
          {showStudentDesktopRightAi ? (
            <AIChatPanel
              lang={lang}
              currentUser={currentUser}
              faqs={faqs}
              categories={categories}
              departments={departments}
              slaPolicies={slaPolicies}
              userTickets={tickets}
              variant="desktop_panel"
              onPrefillRequest={handlePrefillFromChat}
              onTicketCreated={(created) => {
                setSubmitConfirmation({
                  ticketNumber: created.ticketNumber,
                  departmentName: created.departmentName || created.departmentId,
                });
                void handleRefreshWorkspace();
              }}
              onOpenTicket={openTicket}
            />
          ) : (
            <AISummaryCard
              lang={lang}
              metrics={leadershipMetrics}
              onShowOverdue={() => {
                setAdminOverdueOnly(true);
                setActiveSection('requests');
              }}
              onOpenReports={() => {
                setAdminOverdueOnly(false);
                setActiveSection('reports');
              }}
            />
          )}
        </aside>
      )}

      {/* Tablet Slide-over Right Panel (md to lg) */}
      {hasDesktopRightPanel && tabletRightPanelOpen && (
        <div className="hidden md:flex lg:hidden fixed inset-0 z-50 justify-end bg-[#0B1F3A]/35">
          <div className="relative w-[340px] h-full bg-white shadow-xl flex flex-col">
            <button
              type="button"
              onClick={() => setTabletRightPanelOpen(false)}
              aria-label="Close panel"
              className="absolute top-3 right-3 z-10 p-1 text-[#64748B] hover:text-[#0F172A]"
            >
              <X className="w-4 h-4" />
            </button>
            {showStudentDesktopRightAi ? (
              <AIChatPanel
                lang={lang}
                currentUser={currentUser}
                faqs={faqs}
                categories={categories}
                departments={departments}
                slaPolicies={slaPolicies}
                userTickets={tickets}
                variant="desktop_panel"
                onPrefillRequest={handlePrefillFromChat}
                onTicketCreated={(created) => {
                  setSubmitConfirmation({
                    ticketNumber: created.ticketNumber,
                    departmentName: created.departmentName || created.departmentId,
                  });
                  void handleRefreshWorkspace();
                }}
                onOpenTicket={openTicket}
              />
            ) : (
              <AISummaryCard
                lang={lang}
                metrics={leadershipMetrics}
                onShowOverdue={() => {
                  setTabletRightPanelOpen(false);
                  setAdminOverdueOnly(true);
                  setActiveSection('requests');
                }}
                onOpenReports={() => {
                  setTabletRightPanelOpen(false);
                  setAdminOverdueOnly(false);
                  setActiveSection('reports');
                }}
              />
            )}
          </div>
        </div>
      )}

      {/* Mobile Bottom Navigation (PDF Page 4 + Mesajlar) */}
      {currentUser.role === 'student' ? (
        <MobileBottomNavigation
          items={[
            { id: 'overview', label: t(lang, 'mobileNavHome') },
            { id: 'requests', label: t(lang, 'mobileNavRequests') },
            { id: 'messages', label: t(lang, 'navMessages'), badgeCount: unreadMessagesCount },
            { id: 'ai_assistant', label: t(lang, 'mobileNavHelper') },
          ]}
          activeId={
            safeSection === 'ai_assistant'
              ? 'ai_assistant'
              : safeSection === 'messages'
              ? 'messages'
              : safeSection === 'requests' || safeSection === 'ticket_detail'
              ? 'requests'
              : 'overview'
          }
          onSelect={(id) => setActiveSection(id as WorkspaceSection)}
        />
      ) : (
        <MobileBottomNavigation
          items={[
            { id: 'requests', label: t(lang, 'mobileNavRequests') },
            { id: 'messages', label: t(lang, 'navMessages'), badgeCount: unreadMessagesCount },
            { id: 'human_review', label: t(lang, 'navHumanReview') },
            { id: 'analytics', label: t(lang, 'navAnalyticsShort') },
          ]}
          activeId={safeSection}
          onSelect={(id) => setActiveSection(id as WorkspaceSection)}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MainApp />
    </ErrorBoundary>
  );
}
