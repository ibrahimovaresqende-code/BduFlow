import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Database,
  Download,
  Edit2,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { auth } from '../firebase';
import {
  getKbArticleContent,
  getKbArticleStatus,
  getKbCategoryLabel,
  isKbArticleVerified,
  KB_CATEGORIES,
  normalizeKeywords,
  resolveKbCategoryKey,
} from '../constants/knowledgeBase';
import { getCatName, getDeptName, STATUS_LABELS, t } from '../i18n/translations';
import {
  addTicketMessage,
  createEmployeeInviteAdmin,
  DEFAULT_PLATFORM_SETTINGS,
  deleteAnnouncementAdmin,
  deleteFaqAdmin,
  formatDateTime,
  isTicketOverdue,
  makeId,
  saveAnnouncementAdmin,
  saveCategoryAdmin,
  saveDepartmentAdmin,
  saveFaqAdmin,
  savePlatformSettingsAdmin,
  saveSlaPolicyAdmin,
  seedInitialCatalogAdmin,
  seedInitialKnowledgeBaseAdmin,
  seedUniversityDemoDataset,
  setFaqStatusAdmin,
  setFaqVerificationAdmin,
  syncCategoryAssigneesAdmin,
  toMillis,
  updateUserRoleAndStatusAdmin,
} from '../services/firestoreService';
import type {
  AiUsageStatsSnapshot,
  Announcement,
  AuditLog,
  Category,
  Department,
  EmployeeInvite,
  EmployeeRecord,
  FaqArticle,
  KnowledgeArticleStatus,
  KnowledgeEntryType,
  Language,
  PlatformSettings,
  PriorityLevel,
  RatingRecord,
  SlaPolicy,
  Ticket,
  TicketStatus,
  UserProfile,
} from '../types';
import {
  AnalyticsMetricCard,
  DepartmentComparisonChart,
  LeadershipTicketAssistCard,
  MonthlyRequestChart,
  PriorityBreakdownWidget,
  WeeklyRequestChart,
} from './design-system/AnalyticsWidgets';
import { HumanReviewCard } from './design-system/EmployeeWidgets';
import { ConfirmModal } from './StatusUi';
import { TicketListPanel } from './TicketListPanel';

export type AdminSection =
  | 'analytics'
  | 'requests'
  | 'human_review'
  | 'reports'
  | 'users'
  | 'departments'
  | 'categories'
  | 'sla'
  | 'faq_admin'
  | 'audit_logs'
  | 'settings';

export interface LeadershipMetrics {
  totalTickets: number;
  slaCompliancePct: number;
  avgResolutionHours: number;
  autoRoutedPct: number;
  escalatedCount: number;
  overdueCount: number;
  topDepartments: Array<{ name: string; count: number }>;
  weeklyCounts: Array<{ label: string; count: number }>;
  monthlyCounts: Array<{ label: string; count: number }>;
}

export function computeLeadershipMetrics(tickets: Ticket[], departments: Department[], lang: Language): LeadershipMetrics {
  const totalTickets = tickets.length;
  const breached = tickets.filter(
    (tkt) =>
      isTicketOverdue(tkt) ||
      (tkt.status === 'resolved' && toMillis(tkt.resolvedAt) > toMillis(tkt.slaDeadlineAt))
  ).length;
  const slaCompliancePct = totalTickets ? Math.round(((totalTickets - breached) / totalTickets) * 100) : 0;

  const resolvedWithTime = tickets.filter((tkt) => tkt.status === 'resolved' && toMillis(tkt.resolvedAt) > 0);
  const avgResolutionHours = resolvedWithTime.length
    ? Number(
        (
          resolvedWithTime.reduce(
            (acc, cur) => acc + Math.max(0.5, (toMillis(cur.resolvedAt) - toMillis(cur.createdAt)) / 3600000),
            0
          ) / resolvedWithTime.length
        ).toFixed(1)
      )
    : 0;

  const autoRoutedCount = tickets.filter((tkt) => tkt.autoRouted === true).length;
  const autoRoutedPct = totalTickets ? Math.round((autoRoutedCount / totalTickets) * 100) : 0;

  const overdueCount = tickets.filter((tkt) => isTicketOverdue(tkt)).length;
  const escalatedCount = tickets.filter(
    (tkt) =>
      tkt.status !== 'resolved' &&
      tkt.status !== 'rejected' &&
      (isTicketOverdue(tkt) || tkt.priority === 'urgent')
  ).length;

  const deptCounts = new Map<string, number>();
  for (const tkt of tickets) {
    const deptObj = departments.find((d) => d.id === tkt.departmentId);
    const name = deptObj ? getDeptName(deptObj, lang) : tkt.departmentName || tkt.departmentId;
    deptCounts.set(name, (deptCounts.get(name) || 0) + 1);
  }
  const topDepartments = Array.from(deptCounts.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count);

  const now = Date.now();
  const weekMs = 7 * 86400 * 1000;
  const weeklyCounts = Array.from({ length: 8 }, (_, idx) => ({
    label: `H${idx + 1}`,
    count: 0,
  }));
  for (const tkt of tickets) {
    const ms = toMillis(tkt.createdAt);
    if (!ms) continue;
    const weeksAgo = Math.floor(Math.max(0, now - ms) / weekMs);
    if (weeksAgo < 8) {
      weeklyCounts[7 - weeksAgo].count += 1;
    }
  }

  // Last 6 calendar months
  const nowDate = new Date();
  const monthBuckets: Array<{ key: string; label: string; count: number }> = [];
  for (let i = 5; i >= 0; i -= 1) {
    const d = new Date(nowDate.getFullYear(), nowDate.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const label = `${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getFullYear()).slice(-2)}`;
    monthBuckets.push({ key, label, count: 0 });
  }
  for (const tkt of tickets) {
    const ms = toMillis(tkt.createdAt);
    if (!ms) continue;
    const d = new Date(ms);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const found = monthBuckets.find((b) => b.key === key);
    if (found) found.count += 1;
  }

  return {
    totalTickets,
    slaCompliancePct,
    avgResolutionHours,
    autoRoutedPct,
    escalatedCount,
    overdueCount,
    topDepartments,
    weeklyCounts,
    monthlyCounts: monthBuckets.map(({ label, count }) => ({ label, count })),
  };
}

interface AdminDashboardProps {
  section: AdminSection;
  admin: UserProfile;
  tickets: Ticket[];
  users: UserProfile[];
  employees: EmployeeRecord[];
  invites: EmployeeInvite[];
  departments: Department[];
  categories: Category[];
  slaPolicies: SlaPolicy[];
  ratings: RatingRecord[];
  faqs: FaqArticle[];
  announcements: Announcement[];
  auditLogs: AuditLog[];
  platformSettings?: PlatformSettings;
  lang: Language;
  loading: boolean;
  overdueFilterActive?: boolean;
  workspaceLoadWarnings?: string[];
  onClearOverdueFilter?: () => void;
  onSelectTicket: (ticketId: string) => void;
  onOpenChat?: (ticketId: string) => void;
  onRefreshAll: () => Promise<void>;
}

export function AdminDashboard({
  section,
  admin,
  tickets,
  users,
  employees,
  invites,
  departments,
  categories,
  slaPolicies,
  ratings,
  faqs,
  announcements,
  auditLogs,
  platformSettings = DEFAULT_PLATFORM_SETTINGS,
  lang,
  loading,
  overdueFilterActive = false,
  workspaceLoadWarnings = [],
  onClearOverdueFilter,
  onSelectTicket,
  onOpenChat,
  onRefreshAll,
}: AdminDashboardProps) {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [selectedAssistTicketId, setSelectedAssistTicketId] = useState('');
  const [similarQuery, setSimilarQuery] = useState('');
  const [aiUsageStats, setAiUsageStats] = useState<AiUsageStatsSnapshot | null>(null);
  const [aiUsageLoading, setAiUsageLoading] = useState(false);
  const [aiUsageError, setAiUsageError] = useState('');

  // Analytics & Reports filters
  const [analyticsRange, setAnalyticsRange] = useState<'7d' | '30d' | '90d' | 'all'>('all');
  const [analyticsDept, setAnalyticsDept] = useState('all');
  const [analyticsDays, setAnalyticsDays] = useState<'all' | '7' | '30' | '90'>('all');

  // Users / Students Directory filter
  const [userRoleTab, setUserRoleTab] = useState<'all' | 'student' | 'employee' | 'admin'>('all');
  const [userSearch, setUserSearch] = useState('');

  // Employee invite form
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [inviteDeptId, setInviteDeptId] = useState(departments[0]?.id || '');
  const [inviteTitle, setInviteTitle] = useState('');
  const [inviteAssignedCats, setInviteAssignedCats] = useState<string[]>([]);
  const [editingEmpCatsUid, setEditingEmpCatsUid] = useState<string | null>(null);
  const [editingEmpCats, setEditingEmpCats] = useState<string[]>([]);

  // Department create / edit form
  const [editingDeptId, setEditingDeptId] = useState<string | null>(null);
  const [deptCode, setDeptCode] = useState('');
  const [deptAz, setDeptAz] = useState('');
  const [deptEn, setDeptEn] = useState('');
  const [deptRu, setDeptRu] = useState('');
  const [deptEmail, setDeptEmail] = useState('');
  const [deptPhone, setDeptPhone] = useState('');
  const [deptOffice, setDeptOffice] = useState('');
  const [deptHours, setDeptHours] = useState('');

  // Category create / edit form & filters
  const [editingCatId, setEditingCatId] = useState<string | null>(null);
  const [catAz, setCatAz] = useState('');
  const [catEn, setCatEn] = useState('');
  const [catRu, setCatRu] = useState('');
  const [catDescAz, setCatDescAz] = useState('');
  const [catDescEn, setCatDescEn] = useState('');
  const [catKeywords, setCatKeywords] = useState('');
  const [catDeptId, setCatDeptId] = useState('');
  const [catPriority, setCatPriority] = useState<PriorityLevel>('normal');
  const [catSla, setCatSla] = useState(48);
  const [catSearch, setCatSearch] = useState('');
  const [catStatusFilter, setCatStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [catDeptFilter, setCatDeptFilter] = useState('all');

  // Knowledge Base create / edit form & filters
  const [editingFaqId, setEditingFaqId] = useState<string | null>(null);
  const [faqTitle, setFaqTitle] = useState('');
  const [faqQ, setFaqQ] = useState('');
  const [faqA, setFaqA] = useState('');
  const [faqKeywords, setFaqKeywords] = useState('');
  const [faqLang, setFaqLang] = useState<Language>('az');
  const [faqKbCategory, setFaqKbCategory] = useState<string>('kb_faq');
  const [faqCatId, setFaqCatId] = useState(categories[0]?.id || 'cat_general');
  const [faqEntryType, setFaqEntryType] = useState<KnowledgeEntryType>('faq');
  const [faqStatus, setFaqStatus] = useState<KnowledgeArticleStatus>('draft');
  const [faqMarkVerified, setFaqMarkVerified] = useState(true);
  const [faqRequiredDocs, setFaqRequiredDocs] = useState('');
  const [faqDeadlineNote, setFaqDeadlineNote] = useState('');
  const [faqDeptId, setFaqDeptId] = useState('');
  const [faqOfficialSource, setFaqOfficialSource] = useState('');
  const [faqSearch, setFaqSearch] = useState('');
  const [faqCatFilter, setFaqCatFilter] = useState('all');
  const [faqStatusFilter, setFaqStatusFilter] = useState<'all' | KnowledgeArticleStatus>('all');
  const [faqLangFilter, setFaqLangFilter] = useState<'all' | Language>('all');
  const [faqVerifyFilter, setFaqVerifyFilter] = useState<'all' | 'verified' | 'unverified'>('all');
  const [confirmDeleteFaq, setConfirmDeleteFaq] = useState<FaqArticle | null>(null);

  // Announcements
  const [annTitleAz, setAnnTitleAz] = useState('');
  const [annTitleEn, setAnnTitleEn] = useState('');
  const [annBodyAz, setAnnBodyAz] = useState('');
  const [annBodyEn, setAnnBodyEn] = useState('');

  // Platform settings form
  const [cfgThreshold, setCfgThreshold] = useState(platformSettings.autoRouteConfidenceThreshold);
  const [cfgDefaultSla, setCfgDefaultSla] = useState(platformSettings.defaultSlaHours);
  const [cfgDupDetect, setCfgDupDetect] = useState(platformSettings.enableDuplicateDetection);
  const [cfgAiDrafts, setCfgAiDrafts] = useState(platformSettings.enableAiDrafts);

  useEffect(() => {
    setCfgThreshold(platformSettings.autoRouteConfidenceThreshold);
    setCfgDefaultSla(platformSettings.defaultSlaHours);
    setCfgDupDetect(platformSettings.enableDuplicateDetection);
    setCfgAiDrafts(platformSettings.enableAiDrafts);
  }, [
    platformSettings.autoRouteConfidenceThreshold,
    platformSettings.defaultSlaHours,
    platformSettings.enableDuplicateDetection,
    platformSettings.enableAiDrafts,
  ]);

  useEffect(() => {
    if (!inviteDeptId && departments.length > 0) {
      setInviteDeptId(departments[0].id);
    }
  }, [departments, inviteDeptId]);

  useEffect(() => {
    if ((!faqCatId || faqCatId === 'cat_general') && categories.length > 0) {
      setFaqCatId(categories[0].id);
    }
  }, [categories, faqCatId]);

  const loadAiUsageStats = useCallback(async () => {
    setAiUsageLoading(true);
    setAiUsageError('');
    try {
      const idToken = await auth.currentUser?.getIdToken();
      if (!idToken) {
        setAiUsageLoading(false);
        return;
      }
      const res = await fetch('/api/ai/usage-stats', {
        headers: {
          Authorization: `Bearer ${idToken}`,
        },
      });
      const data = (await res.json()) as AiUsageStatsSnapshot & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Failed to load AI usage statistics');
      }
      setAiUsageStats(data);
    } catch (err) {
      setAiUsageError(err instanceof Error ? err.message : 'Failed to load AI usage statistics');
    } finally {
      setAiUsageLoading(false);
    }
  }, []);

  useEffect(() => {
    if (section === 'analytics' || section === 'settings') {
      void loadAiUsageStats();
    }
  }, [section, loadAiUsageStats]);

  const runAction = async (fn: () => Promise<void>, successMsg: string) => {
    setBusy(true);
    setNotice('');
    try {
      await fn();
      await onRefreshAll();
      if (successMsg) setNotice(successMsg);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Action failed');
    } finally {
      setBusy(false);
    }
  };

  const validDeptIds = useMemo(() => new Set(departments.map((d) => d.id)), [departments]);
  const activeCategoriesCount = useMemo(
    () => categories.filter((c) => c.isActive === true).length,
    [categories]
  );

  const handleSeedInitialCatalog = () =>
    runAction(async () => {
      const res = await seedInitialCatalogAdmin(admin);
      const totalAdded = res.departmentsCreated + res.categoriesCreated + res.slaPoliciesCreated;
      const statsNote = res.publicStatsCreated
        ? lang === 'az'
          ? ' · platform_meta/public_stats yaradıldı.'
          : lang === 'ru'
          ? ' · Создан platform_meta/public_stats.'
          : ' · Created platform_meta/public_stats.'
        : '';
      if (totalAdded === 0) {
        const inactiveNote =
          res.inactiveExistingCategories > 0
            ? lang === 'az'
              ? ` (${res.inactiveExistingCategories} mövcud kateqoriya deaktivdir.)`
              : lang === 'ru'
              ? ` (${res.inactiveExistingCategories} существующих категорий деактивировано.)`
              : ` (${res.inactiveExistingCategories} existing categories are inactive.)`
            : '';
        setNotice(
          (lang === 'az'
            ? 'Bütün ilkin şöbə, kateqoriya və SLA siyasətləri artıq mövcuddur — dublikat yaradılmadı.'
            : lang === 'ru'
            ? 'Все стандартные отделы, категории и политики SLA уже существуют — дубликаты не созданы.'
            : 'All default departments, categories, and SLA policies already exist — no duplicates created.') +
            inactiveNote +
            statsNote
        );
      } else {
        setNotice(
          (lang === 'az'
            ? `Yükləndi: ${res.departmentsCreated} şöbə, ${res.categoriesCreated} kateqoriya, ${res.slaPoliciesCreated} SLA siyasəti.`
            : lang === 'ru'
            ? `Добавлено: ${res.departmentsCreated} отделов, ${res.categoriesCreated} категорий, ${res.slaPoliciesCreated} политик SLA.`
            : `Initialized ${res.departmentsCreated} departments, ${res.categoriesCreated} categories, and ${res.slaPoliciesCreated} SLA policies.`) +
            statsNote
        );
      }
    }, '');

  const rangeFilteredAnalyticsTickets = useMemo(() => {
    if (analyticsRange === 'all') return tickets;
    const days = analyticsRange === '7d' ? 7 : analyticsRange === '30d' ? 30 : 90;
    const cutoff = days * 86400 * 1000;
    const now = Date.now();
    return tickets.filter((tkt) => {
      const ms = toMillis(tkt.createdAt);
      return !ms || now - ms <= cutoff;
    });
  }, [tickets, analyticsRange]);

  const leadershipMetrics = useMemo(
    () => computeLeadershipMetrics(rangeFilteredAnalyticsTickets, departments, lang),
    [rangeFilteredAnalyticsTickets, departments, lang]
  );

  const assistTicket = useMemo(() => {
    if (!tickets.length) return null;
    if (selectedAssistTicketId) {
      const found = tickets.find((tk) => tk.id === selectedAssistTicketId);
      if (found) return found;
    }
    return tickets.find((tk) => tk.status !== 'resolved' && tk.status !== 'rejected') || tickets[0];
  }, [tickets, selectedAssistTicketId]);

  const similarMatches = useMemo(() => {
    const q = similarQuery.trim().toLowerCase();
    if (!q) return [];
    const tokens = q.split(/\s+/).filter((w) => w.length >= 3);
    return tickets
      .filter((tkt) => {
        const hay = `${tkt.ticketNumber} ${tkt.title} ${tkt.description} ${tkt.categoryName}`.toLowerCase();
        return tokens.some((tok) => hay.includes(tok));
      })
      .slice(0, 5);
  }, [tickets, similarQuery]);

  const humanReviewTickets = useMemo(
    () =>
      tickets.filter(
        (tkt) =>
          tkt.status !== 'resolved' &&
          tkt.status !== 'rejected' &&
          (tkt.needsHumanReview === true ||
            tkt.departmentId === 'ADMIN_REVIEW_QUEUE' ||
            (typeof tkt.aiConfidence === 'number' &&
              tkt.aiConfidence < platformSettings.autoRouteConfidenceThreshold))
      ),
    [tickets, platformSettings.autoRouteConfidenceThreshold]
  );

  // Filtered Reports Data
  const analyticsTickets = useMemo(() => {
    const now = Date.now();
    return tickets.filter((tkt) => {
      if (analyticsDept !== 'all' && tkt.departmentId !== analyticsDept) return false;
      if (analyticsDays !== 'all') {
        const ms = toMillis(tkt.createdAt);
        const days = Number(analyticsDays);
        if (ms && now - ms > days * 86400 * 1000) return false;
      }
      return true;
    });
  }, [tickets, analyticsDept, analyticsDays]);

  const byDeptCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const tkt of analyticsTickets) {
      const dept = departments.find((d) => d.id === tkt.departmentId);
      const key = dept ? getDeptName(dept, lang) : tkt.departmentName || tkt.departmentId;
      map.set(key, (map.get(key) || 0) + 1);
    }
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [analyticsTickets, departments, lang]);

  const byCategoryCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const tkt of analyticsTickets) {
      const cat = categories.find((c) => c.id === tkt.categoryId);
      const key = cat ? getCatName(cat, lang) : tkt.categoryName || tkt.categoryId;
      map.set(key, (map.get(key) || 0) + 1);
    }
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [analyticsTickets, categories, lang]);

  const byStatusCounts = useMemo(() => {
    const statuses: TicketStatus[] = [
      'submitted',
      'received',
      'in_progress',
      'additional_info_required',
      'forwarded',
      'answered',
      'resolved',
      'rejected',
    ];
    return statuses.map((st) => ({
      status: st,
      label: STATUS_LABELS[lang][st],
      count: analyticsTickets.filter((tkt) => tkt.status === st).length,
    }));
  }, [analyticsTickets, lang]);

  const priorityCounts = useMemo(() => {
    const out: Record<PriorityLevel, number> = { low: 0, normal: 0, high: 0, urgent: 0 };
    for (const tkt of analyticsTickets) {
      if (out[tkt.priority] !== undefined) out[tkt.priority] += 1;
    }
    return out;
  }, [analyticsTickets]);

  const employeeWorkload = useMemo(() => {
    return employees
      .filter((e) => e.isActive)
      .map((emp) => {
        const assigned = analyticsTickets.filter((tk) => tk.assignedEmployeeUid === emp.uid);
        const open = assigned.filter((tk) => !['resolved', 'rejected'].includes(tk.status)).length;
        const overdue = assigned.filter((tk) => isTicketOverdue(tk)).length;
        const resolved = assigned.filter((tk) => tk.status === 'resolved').length;
        return {
          uid: emp.uid,
          name: emp.fullName,
          department: emp.departmentName || emp.departmentId,
          total: assigned.length,
          open,
          overdue,
          resolved,
        };
      })
      .sort((a, b) => b.total - a.total);
  }, [employees, analyticsTickets]);

  const ratingsByDepartment = useMemo(() => {
    const map = new Map<string, { name: string; total: number; sum: number }>();
    for (const r of ratings) {
      const dept = departments.find((d) => d.id === r.departmentId);
      const name = dept ? getDeptName(dept, lang) : r.departmentName || r.departmentId;
      const prev = map.get(r.departmentId) || { name, total: 0, sum: 0 };
      prev.total += 1;
      prev.sum += r.score;
      map.set(r.departmentId, prev);
    }
    return Array.from(map.values())
      .map((x) => ({ name: x.name, count: x.total, avg: Number((x.sum / x.total).toFixed(2)) }))
      .sort((a, b) => b.avg - a.avg);
  }, [ratings, departments, lang]);

  const avgRating = useMemo(() => {
    if (!ratings.length) return 0;
    return Number((ratings.reduce((a, r) => a + r.score, 0) / ratings.length).toFixed(2));
  }, [ratings]);

  const visibleRequestTickets = useMemo(
    () => (overdueFilterActive ? tickets.filter((tkt) => isTicketOverdue(tkt)) : tickets),
    [tickets, overdueFilterActive]
  );

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return users.filter((u) => {
      if (userRoleTab !== 'all' && u.role !== userRoleTab) return false;
      if (q) {
        const hay = `${u.fullName} ${u.email} ${u.studentId || ''} ${u.faculty || ''} ${u.departmentId || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [users, userRoleTab, userSearch]);

  const exportUsersCsv = () => {
    const headers = ['Name', 'Email', 'Role', 'StudentID', 'Faculty', 'StudyYear', 'Department', 'Active'];
    const rows = filteredUsers.map((u) => [
      `"${(u.fullName || '').replace(/"/g, '""')}"`,
      u.email,
      u.role,
      u.studentId || '',
      `"${(u.faculty || '').replace(/"/g, '""')}"`,
      u.studyYear || '',
      u.departmentId || '',
      u.isActive ? 'active' : 'disabled',
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bduflow-users-${userRoleTab}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const resetDeptForm = () => {
    setEditingDeptId(null);
    setDeptCode('');
    setDeptAz('');
    setDeptEn('');
    setDeptRu('');
    setDeptEmail('');
    setDeptPhone('');
    setDeptOffice('');
    setDeptHours('');
  };

  const resetCatForm = () => {
    setEditingCatId(null);
    setCatAz('');
    setCatEn('');
    setCatRu('');
    setCatDescAz('');
    setCatDescEn('');
    setCatKeywords('');
    setCatDeptId('');
    setCatPriority('normal');
    setCatSla(48);
  };

  const resetFaqForm = () => {
    setEditingFaqId(null);
    setFaqTitle('');
    setFaqQ('');
    setFaqA('');
    setFaqKeywords('');
    setFaqLang('az');
    setFaqKbCategory('kb_faq');
    setFaqCatId(categories[0]?.id || 'cat_general');
    setFaqEntryType('faq');
    setFaqStatus('draft');
    setFaqMarkVerified(true);
    setFaqRequiredDocs('');
    setFaqDeadlineNote('');
    setFaqDeptId('');
    setFaqOfficialSource('');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#E2E8F0]">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#0B1F3A] text-[#22D3EE] text-[10px] font-bold uppercase tracking-wider shrink-0">
            <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Admin Panel</span>
          </span>
          <span className="text-xs text-[#64748B] truncate">{admin.email}</span>
        </div>
        {loading && (
          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#64748B]">
            <RefreshCw className="w-3 h-3 animate-spin" aria-hidden="true" />
            <span>{t(lang, 'loadingText')}</span>
          </span>
        )}
      </div>

      {workspaceLoadWarnings.length > 0 && (
        <div className="px-4 py-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B] space-y-1">
          <p className="font-semibold">
            {lang === 'az'
              ? 'Bəzi admin bölmə məlumatları yüklənə bilmədi:'
              : lang === 'ru'
              ? 'Не удалось загрузить часть данных админ-панели:'
              : 'Some admin datasets could not be loaded:'}
          </p>
          <ul className="list-disc list-inside text-[11px] opacity-90 space-y-0.5">
            {workspaceLoadWarnings.map((msg) => (
              <li key={msg}>{msg}</li>
            ))}
          </ul>
        </div>
      )}

      {notice && (
        <div className="px-4 py-3 rounded-xl bg-[#ECFEFF] border border-[#A5F3FC] text-xs text-[#0E7490] font-medium">
          {notice}
        </div>
      )}

      {!loading && activeCategoriesCount === 0 && (
        <div className="px-4 py-3.5 rounded-xl bg-[#FEF3C7]/80 border border-[#FDE68A] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-[#92400E]">
            <p className="font-semibold">{t(lang, 'noActiveCategoriesAdminWarning')}</p>
            <p className="text-[11px] opacity-90 mt-0.5">{t(lang, 'seedCatalogDesc')}</p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleSeedInitialCatalog()}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-white bg-[#0B1F3A] hover:bg-[#102A4C] rounded-lg whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <Database className="w-3.5 h-3.5" />
            <span>{t(lang, 'seedCatalogBtn')}</span>
          </button>
        </div>
      )}

      {/* PDF PAGE 3: Leadership Analytics (Default Admin View) */}
      {section === 'analytics' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-[26px] font-bold tracking-tight text-[#0F172A]">
              {t(lang, 'leadershipAnalyticsTitle')}
            </h1>
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Analytics range"
                value={analyticsRange}
                onChange={(e) => setAnalyticsRange(e.target.value as '7d' | '30d' | '90d' | 'all')}
                className="px-3 py-1.5 text-xs border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A]"
              >
                <option value="7d">{t(lang, 'dateRange7d')}</option>
                <option value="30d">{t(lang, 'dateRange30d')}</option>
                <option value="90d">{t(lang, 'dateRange90d')}</option>
                <option value="all">{t(lang, 'dateRangeAll')}</option>
              </select>

              {tickets.length === 0 && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    runAction(
                      () => seedUniversityDemoDataset(admin),
                      'University departments, categories, SLA policies, FAQs, and DEMO requests initialized.'
                    )
                  }
                  className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-white bg-[#0B1F3A] hover:bg-[#102A4C] rounded-lg disabled:opacity-50"
                >
                  <Database className="w-3.5 h-3.5" />
                  <span>{t(lang, 'seedDemoBtn')}</span>
                </button>
              )}
            </div>
          </div>

          {/* 4 KPI Summary Cards */}
          <div className="grid grid-cols-2 xl:grid-cols-4 gap-3.5">
            <AnalyticsMetricCard
              value={`${leadershipMetrics.slaCompliancePct}%`}
              label={t(lang, 'kpiSlaCompliance')}
            />
            <AnalyticsMetricCard
              value={`${leadershipMetrics.avgResolutionHours} ${t(lang, 'hoursUnit')}`}
              label={t(lang, 'kpiAvgResponse')}
            />
            <AnalyticsMetricCard
              value={`${leadershipMetrics.autoRoutedPct}%`}
              label={t(lang, 'kpiAutoRouted')}
            />
            <AnalyticsMetricCard
              value={leadershipMetrics.escalatedCount}
              label={t(lang, 'kpiEscalated')}
              tone={leadershipMetrics.escalatedCount > 0 ? 'danger' : 'default'}
            />
          </div>

          {/* Leadership AI Ticket Assist Card */}
          <div className="space-y-3">
            <LeadershipTicketAssistCard
              tickets={tickets}
              selectedTicket={assistTicket}
              onSelectTicketId={(id) => setSelectedAssistTicketId(id)}
              lang={lang}
              onSendSuggestedReply={async (tkt, body) => {
                await addTicketMessage({
                  ticket: tkt,
                  sender: admin,
                  body,
                  messageType: 'employee_response',
                  isInternal: false,
                });
                await onRefreshAll();
              }}
              onFindSimilar={(q) => setSimilarQuery(q)}
            />

            {similarQuery && (
              <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#0F172A]">
                    {t(lang, 'showSimilarPlaceholder')}: &quot;{similarQuery}&quot;
                  </span>
                  <button
                    type="button"
                    onClick={() => setSimilarQuery('')}
                    className="text-xs text-[#64748B] hover:text-[#0F172A]"
                  >
                    ✕
                  </button>
                </div>
                {similarMatches.length === 0 ? (
                  <p className="text-xs text-[#64748B]">{t(lang, 'emptyRequests')}</p>
                ) : (
                  <div className="space-y-1.5">
                    {similarMatches.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => onSelectTicket(m.id)}
                        className="w-full text-left px-3 py-2 rounded-lg bg-[#F8FAFC] hover:bg-[#ECFEFF]/50 flex items-center justify-between gap-3 text-xs"
                      >
                        <span className="truncate font-medium text-[#0F172A]">
                          <strong className="font-mono-tabular mr-2">{m.ticketNumber}</strong>
                          {m.title}
                        </span>
                        <span className="text-[#0E7490] font-semibold shrink-0">{t(lang, 'viewDetails')}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Weekly Request Trend Chart (H1..H8) */}
          <WeeklyRequestChart
            title={t(lang, 'weeklyRequestsTitle')}
            weeks={leadershipMetrics.weeklyCounts}
          />

          {/* Monthly Requests & Department Comparison */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <MonthlyRequestChart
              title={t(lang, 'monthlyRequestsTitle')}
              months={leadershipMetrics.monthlyCounts}
            />
            <DepartmentComparisonChart
              title={t(lang, 'deptComparisonTitle')}
              items={leadershipMetrics.topDepartments}
              emptyLabel={t(lang, 'emptyRequests')}
            />
          </div>

          {/* AI API Usage & Quota Monitoring Card */}
          <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-[#ECFEFF] text-[#0B1F3A] flex items-center justify-center">
                  <Activity className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-[#0F172A]">{t(lang, 'aiUsagePanelTitle')}</h2>
                  <p className="text-xs text-[#64748B]">{t(lang, 'aiUsagePanelSub')}</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {aiUsageStats && (
                  <span
                    className={`px-2.5 py-1 rounded-full text-[11px] font-semibold ${
                      aiUsageStats.cooldownActive
                        ? 'bg-[#FEF3C7] text-[#B45309]'
                        : 'bg-[#DFF1E6] text-[#2F6F4E]'
                    }`}
                  >
                    {aiUsageStats.cooldownActive
                      ? `${t(lang, 'aiUsageCooldownActive')} (${aiUsageStats.cooldownRemainingSeconds}s)`
                      : t(lang, 'aiUsageCooldownReady')}
                  </span>
                )}
                <button
                  type="button"
                  disabled={aiUsageLoading}
                  onClick={() => void loadAiUsageStats()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] hover:bg-[#F4F7FA] text-xs font-semibold text-[#0B1F3A] disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${aiUsageLoading ? 'animate-spin' : ''}`} />
                  <span>{t(lang, 'refreshBtn')}</span>
                </button>
              </div>
            </div>

            {aiUsageError && (
              <div className="px-3 py-2 rounded-lg bg-[#FEF2F2] text-[#B91C1C] text-xs">
                {aiUsageError}
              </div>
            )}

            {aiUsageStats ? (
              <>
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="p-3 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0]">
                    <div className="text-[11px] text-[#64748B]">{t(lang, 'aiUsageTotalRequests')}</div>
                    <div className="text-lg font-bold font-mono-tabular text-[#0F172A] mt-0.5">
                      {aiUsageStats.totalRequests}
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0]">
                    <div className="text-[11px] text-[#64748B]">{t(lang, 'aiUsageLiveCalls')}</div>
                    <div className="text-lg font-bold font-mono-tabular text-[#0B1F3A] mt-0.5">
                      {aiUsageStats.liveGeminiCalls} / {aiUsageStats.dailyQuotaLimitEstimate}
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0]">
                    <div className="text-[11px] text-[#64748B]">{t(lang, 'aiUsageCacheHits')}</div>
                    <div className="text-lg font-bold font-mono-tabular text-[#2F6F4E] mt-0.5">
                      {aiUsageStats.cacheHits}
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0]">
                    <div className="text-[11px] text-[#64748B]">{t(lang, 'aiUsageRateLimits')}</div>
                    <div
                      className={`text-lg font-bold font-mono-tabular mt-0.5 ${
                        aiUsageStats.rateLimitErrors > 0 ? 'text-[#B91C1C]' : 'text-[#0F172A]'
                      }`}
                    >
                      {aiUsageStats.rateLimitErrors}
                    </div>
                  </div>
                </div>

                {/* Daily quota bar */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-[#64748B]">
                    <span>
                      {t(lang, 'aiUsageDailyQuotaLabel')} ({aiUsageStats.model} · {aiUsageStats.date})
                    </span>
                    <span className="font-mono-tabular font-semibold text-[#0F172A]">
                      {Math.min(
                        100,
                        Math.round(
                          (aiUsageStats.liveGeminiCalls / Math.max(1, aiUsageStats.dailyQuotaLimitEstimate)) * 100
                        )
                      )}
                      %
                    </span>
                  </div>
                  <div className="h-2 bg-[#F4F7FA] rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        aiUsageStats.liveGeminiCalls >= aiUsageStats.dailyQuotaLimitEstimate
                          ? 'bg-[#C53030]'
                          : 'bg-[#0E7490]'
                      }`}
                      style={{
                        width: `${Math.min(
                          100,
                          Math.round(
                            (aiUsageStats.liveGeminiCalls / Math.max(1, aiUsageStats.dailyQuotaLimitEstimate)) * 100
                          )
                        )}%`,
                      }}
                    />
                  </div>
                </div>

                {/* Endpoint breakdown & recent events */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-1">
                  <div className="border border-[#E2E8F0] rounded-lg overflow-hidden">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#64748B]">
                          <th className="py-2 px-3">{t(lang, 'aiUsageEndpointCol')}</th>
                          <th className="py-2 px-2 text-right">{t(lang, 'aiUsageCallsCol')}</th>
                          <th className="py-2 px-2 text-right">{t(lang, 'aiUsageCacheCol')}</th>
                          <th className="py-2 px-3 text-right">{t(lang, 'aiUsageErrorsCol')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2E8F0]">
                        {aiUsageStats.byEndpoint.length === 0 ? (
                          <tr>
                            <td colSpan={4} className="py-4 px-3 text-center text-[#64748B]">
                              {t(lang, 'aiUsageNoEvents')}
                            </td>
                          </tr>
                        ) : (
                          aiUsageStats.byEndpoint.map((ep) => (
                            <tr key={ep.endpoint}>
                              <td className="py-2 px-3 font-mono-tabular text-[#0F172A]">{ep.endpoint}</td>
                              <td className="py-2 px-2 text-right font-mono-tabular text-[#0B1F3A]">
                                {ep.liveGeminiCalls}
                              </td>
                              <td className="py-2 px-2 text-right font-mono-tabular text-[#2F6F4E]">
                                {ep.cacheHits}
                              </td>
                              <td className="py-2 px-3 text-right font-mono-tabular text-[#B91C1C]">
                                {ep.rateLimitErrors + ep.otherErrors}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>

                  <div className="border border-[#E2E8F0] rounded-lg p-3 space-y-2">
                    <div className="text-xs font-bold text-[#0F172A]">{t(lang, 'aiUsageRecentEvents')}</div>
                    {aiUsageStats.recentEvents.length === 0 ? (
                      <p className="text-xs text-[#64748B] py-2">{t(lang, 'aiUsageNoEvents')}</p>
                    ) : (
                      <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                        {aiUsageStats.recentEvents.slice(0, 8).map((ev, idx) => (
                          <div
                            key={`${ev.timestamp}-${idx}`}
                            className="flex items-center justify-between gap-2 text-[11px] py-1 border-b border-[#E2E8F0]/60 last:border-none"
                          >
                            <div className="min-w-0">
                              <span className="font-mono-tabular text-[#0F172A] truncate block">
                                {ev.endpoint}
                              </span>
                              {ev.note && <span className="text-[10px] text-[#64748B] truncate block">{ev.note}</span>}
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span
                                className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                                  ev.outcome === 'success'
                                    ? 'bg-[#DFF1E6] text-[#2F6F4E]'
                                    : ev.outcome === 'cache_hit'
                                    ? 'bg-[#ECFEFF] text-[#0B1F3A]'
                                    : 'bg-[#FEF2F2] text-[#B91C1C]'
                                }`}
                              >
                                {ev.outcome}
                              </span>
                              <span className="font-mono-tabular text-[#64748B]">{ev.durationMs}ms</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </>
            ) : (
              <div className="text-xs text-[#64748B] py-3">
                {aiUsageLoading ? t(lang, 'loadingText') : t(lang, 'aiUsageNoEvents')}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Incoming / All Requests */}
      {section === 'requests' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-[24px] font-bold tracking-tight text-[#0F172A]">
              {overdueFilterActive ? t(lang, 'showOverdueBtn') : t(lang, 'navIncomingRequests')}
            </h1>
            {overdueFilterActive && onClearOverdueFilter && (
              <button
                type="button"
                onClick={onClearOverdueFilter}
                className="px-3 py-1.5 rounded-lg bg-white border border-[#E2E8F0] text-xs font-semibold text-[#0F172A] hover:bg-[#F8FAFC]"
              >
                {t(lang, 'allStatuses')}
              </button>
            )}
          </div>
          <TicketListPanel
            tickets={visibleRequestTickets}
            categories={categories}
            departments={departments}
            employees={employees}
            lang={lang}
            showStudentCol
            showAssigneeCol
            loading={loading}
            onSelectTicket={onSelectTicket}
            onOpenChat={onOpenChat}
          />
        </div>
      )}

      {/* Human Review Queue */}
      {section === 'human_review' && (
        <div className="space-y-4">
          <header>
            <h1 className="text-[24px] font-bold tracking-tight text-[#0F172A]">{t(lang, 'navHumanReview')}</h1>
            <p className="text-[13px] text-[#64748B] mt-0.5">{t(lang, 'humanReviewSubtitle')}</p>
          </header>
          {humanReviewTickets.length === 0 ? (
            <div className="bg-white border border-[#E2E8F0] rounded-xl p-10 text-center text-sm text-[#64748B]">
              {t(lang, 'emptyRequests')}
            </div>
          ) : (
            <div className="space-y-3">
              {humanReviewTickets.map((tkt) => (
                <HumanReviewCard
                  key={tkt.id}
                  ticket={tkt}
                  actor={admin}
                  departments={departments}
                  lang={lang}
                  onSelectTicket={onSelectTicket}
                  onUpdated={onRefreshAll}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {/* Detailed Reports & Demo Dataset Seed */}
      {section === 'reports' && (
        <div className="space-y-5">
          <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-[20px] font-bold text-[#0F172A]">{t(lang, 'navReports')}</h1>
            <div className="flex flex-wrap items-center gap-2.5">
              <select
                value={analyticsDept}
                onChange={(e) => setAnalyticsDept(e.target.value)}
                className="px-3 py-1.5 text-xs border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A]"
              >
                <option value="all">{t(lang, 'allDepartments')}</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>{getDeptName(d, lang)}</option>
                ))}
              </select>
              <select
                value={analyticsDays}
                onChange={(e) => setAnalyticsDays(e.target.value as 'all' | '7' | '30' | '90')}
                className="px-3 py-1.5 text-xs border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A]"
              >
                <option value="all">{t(lang, 'dateRangeAll')}</option>
                <option value="7">{t(lang, 'dateRange7d')}</option>
                <option value="30">{t(lang, 'dateRange30d')}</option>
                <option value="90">{t(lang, 'dateRange90d')}</option>
              </select>
            </div>
          </div>

          <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-sm font-bold text-[#0F172A]">{t(lang, 'seedDemoBtn')}</h2>
              <p className="text-xs text-[#64748B] mt-1">{t(lang, 'seedDemoDesc')}</p>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                runAction(
                  () => seedUniversityDemoDataset(admin),
                  'University departments, categories, SLA policies, FAQs, templates, and DEMO requests initialized.'
                )
              }
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0B1F3A] hover:bg-[#102A4C] rounded-lg whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <Database className="w-4 h-4" />
              <span>{t(lang, 'seedDemoBtn')}</span>
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
            <AnalyticsMetricCard value={analyticsTickets.length} label={t(lang, 'kpiTotal')} />
            <AnalyticsMetricCard
              value={analyticsTickets.filter((tk) => !['resolved', 'rejected'].includes(tk.status)).length}
              label={t(lang, 'kpiOpen')}
            />
            <AnalyticsMetricCard
              value={users.filter((u) => u.role === 'student').length}
              label={t(lang, 'kpiStudents')}
            />
            <AnalyticsMetricCard
              value={avgRating ? `${avgRating} / 5` : '—'}
              label={`Ratings (${ratings.length})`}
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <DepartmentComparisonChart
              title={t(lang, 'deptComparisonTitle')}
              items={byDeptCounts.map(([name, count]) => ({ name, count }))}
              emptyLabel={t(lang, 'emptyRequests')}
            />

            <div className="bg-white border border-[#E2E8F0] rounded-xl p-5">
              <h3 className="text-sm font-bold text-[#0F172A] mb-4">{t(lang, 'statusBreakdownTitle')}</h3>
              <div className="space-y-3">
                {byStatusCounts.map((row) => {
                  const max = Math.max(1, ...byStatusCounts.map((r) => r.count));
                  return (
                    <div key={row.status} className="text-xs">
                      <div className="flex justify-between mb-1 text-[#0F172A]">
                        <span>{row.label}</span>
                        <span className="font-mono-tabular font-semibold">{row.count}</span>
                      </div>
                      <div className="h-2 bg-[#F4F7FA] rounded-full overflow-hidden">
                        <div className="h-full bg-[#0B1F3A] rounded-full" style={{ width: `${(row.count / max) * 100}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <PriorityBreakdownWidget
              title={t(lang, 'priorityBreakdownTitle')}
              counts={priorityCounts}
              lang={lang}
            />

            <div className="bg-white border border-[#E2E8F0] rounded-xl p-5">
              <h3 className="text-sm font-bold text-[#0F172A] mb-4">Requests by Category</h3>
              <div className="space-y-2 text-xs">
                {byCategoryCounts.map(([name, count]) => (
                  <div key={name} className="flex justify-between py-1.5 border-b border-[#E2E8F0] last:border-none">
                    <span className="truncate text-[#0F172A]">{name}</span>
                    <span className="font-mono-tabular font-semibold text-[#0F172A]">{count}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Employee Workload Table */}
            <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 overflow-x-auto">
              <h3 className="text-sm font-bold text-[#0F172A] mb-4">{t(lang, 'employeeWorkloadTitle')}</h3>
              {employeeWorkload.length === 0 ? (
                <p className="text-xs text-[#64748B]">No active employees registered yet.</p>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#E2E8F0] text-[#64748B]">
                      <th className="py-2 pr-3">{t(lang, 'fullNameLabel')}</th>
                      <th className="py-2 pr-3">{t(lang, 'department')}</th>
                      <th className="py-2 pr-3 text-right">{t(lang, 'kpiOpen')}</th>
                      <th className="py-2 pr-3 text-right">{t(lang, 'kpiOverdue')}</th>
                      <th className="py-2 text-right">{t(lang, 'kpiResolved')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0]">
                    {employeeWorkload.map((row) => (
                      <tr key={row.uid}>
                        <td className="py-2 pr-3 font-medium text-[#0F172A]">{row.name}</td>
                        <td className="py-2 pr-3 text-[#64748B]">{row.department}</td>
                        <td className="py-2 pr-3 text-right font-mono-tabular">{row.open}</td>
                        <td className={`py-2 pr-3 text-right font-mono-tabular ${row.overdue > 0 ? 'text-[#B91C1C] font-semibold' : ''}`}>
                          {row.overdue}
                        </td>
                        <td className="py-2 text-right font-mono-tabular text-[#0F766E]">{row.resolved}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            {/* Ratings by Department */}
            <div className="bg-white border border-[#E2E8F0] rounded-xl p-5">
              <h3 className="text-sm font-bold text-[#0F172A] mb-4">{t(lang, 'ratingsByDeptTitle')}</h3>
              <div className="space-y-3 text-xs">
                {ratingsByDepartment.length === 0 ? (
                  <p className="text-[#64748B]">No ratings submitted yet.</p>
                ) : (
                  ratingsByDepartment.map((r) => (
                    <div key={r.name} className="pb-2.5 border-b border-[#E2E8F0] last:border-none flex items-center justify-between gap-2">
                      <div>
                        <div className="font-semibold text-[#0F172A]">{r.name}</div>
                        <div className="text-[11px] text-[#64748B]">{r.count} ratings</div>
                      </div>
                      <span className="font-mono-tabular font-bold text-[#B45309]">{r.avg} / 5</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {section === 'users' && (
        <div className="space-y-5">
          {/* Temporary 4-Person Project Team Setup Helper */}
          <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl p-5 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-[#0F172A]">
                  {lang === 'az'
                    ? 'İlkin 4 nəfərlik müvəqqəti layihə komandası quraşdırıcısı'
                    : lang === 'ru'
                    ? 'Настройка временной проектной команды (4 человека)'
                    : 'Initial 4-Person Temporary Project Team Setup'}
                </h3>
                <p className="text-[11px] text-[#64748B] mt-0.5">
                  {lang === 'az'
                    ? 'Qeyd: Bu rollar universitetin rəsmi şöbə siyahısı deyil — ilkin mərhələdə layihə komandası üzvləri arasında müraciətləri bölmək üçün müvəqqəti bölgüdür. Gələcəkdə real universitet əməkdaşları əlavə edildikdə köhnə müraciət məlumatları itmədən yenidən təyin edilə bilər.'
                    : 'Temporary project team roles for initial launch (not official university departments). Real staff can replace them later without losing ticket history.'}
                </p>
              </div>
              <button
                type="button"
                disabled={busy || employees.length === 0 || categories.length === 0}
                onClick={() =>
                  void runAction(async () => {
                    const res = await syncCategoryAssigneesAdmin(admin, employees, categories);
                    setNotice(
                      lang === 'az'
                        ? `${res.updated} kateqoriya üzrə məsul şəxs sinxronlaşdırıldı.`
                        : `Synced responsible assignee for ${res.updated} categories.`
                    );
                  }, '')
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-[#E2E8F0] text-xs font-semibold text-[#0B1F3A] hover:bg-[#ECFEFF]/50 disabled:opacity-50 shrink-0"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>
                  {lang === 'az' ? 'Kateqoriya marşrutlarını sinxronlaşdır' : 'Sync Category Assignees'}
                </span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
              {[
                {
                  key: 'admin_team',
                  title: lang === 'az' ? '1. Admin (Layihə komandası)' : '1. Admin (Project Team)',
                  desc: lang === 'az' ? 'Ümumi idarəetmə, kateqoriya və yönləndirmə nəzarəti' : 'Overall management & routing oversight',
                  isAdminNote: true,
                  deptMatch: '',
                  cats: [] as string[],
                },
                {
                  key: 'exam_team',
                  title: lang === 'az' ? '2. İmtahan və apelyasiya məsulu' : '2. Exam & Appeal Lead',
                  desc: lang === 'az' ? 'İmtahan və qiymətləndirmə müraciətləri' : 'Exams & grade appeal requests',
                  isAdminNote: false,
                  deptMatch: 'dept_exam',
                  cats: ['cat_exam'],
                },
                {
                  key: 'finance_team',
                  title: lang === 'az' ? '3. Təqaüd və maliyyə məsulu' : '3. Scholarship & Finance Lead',
                  desc: lang === 'az' ? 'Təqaüd, maliyyə və təhsil haqqı müraciətləri' : 'Scholarship, finance & tuition requests',
                  isAdminNote: false,
                  deptMatch: 'dept_finance',
                  cats: ['cat_scholarship', 'cat_tuition'],
                },
                {
                  key: 'academic_team',
                  title: lang === 'az' ? '4. Akademik və sənədlər məsulu' : '4. Academic & Documents Lead',
                  desc: lang === 'az' ? 'Akademik, arayış, bilet, yataqxana, texniki və digər' : 'Academic, documents, card, dorm, IT & other',
                  isAdminNote: false,
                  deptMatch: 'dept_academic',
                  cats: ['cat_academic', 'cat_documents', 'cat_student_card', 'cat_dormitory', 'cat_technical', 'cat_other'],
                },
              ].map((preset) => (
                <div key={preset.key} className="bg-white border border-[#E2E8F0] rounded-lg p-3 flex flex-col justify-between gap-2">
                  <div>
                    <div className="font-bold text-[#0F172A]">{preset.title}</div>
                    <p className="text-[11px] text-[#64748B] mt-0.5">{preset.desc}</p>
                  </div>
                  {preset.isAdminNote ? (
                    <span className="text-[10px] font-semibold text-[#0F766E]">
                      {lang === 'az' ? 'Hazırkı admin hesabınız' : 'Your current admin account'}
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setInviteTitle(preset.title);
                        const dept = departments.find((d) => d.id === preset.deptMatch) || departments[0];
                        if (dept) setInviteDeptId(dept.id);
                        setInviteAssignedCats(
                          preset.cats.filter((cid) => categories.some((c) => c.id === cid))
                        );
                      }}
                      className="text-left text-[11px] font-semibold text-[#0E7490] hover:underline"
                    >
                      {lang === 'az' ? 'Forma şablonunu tətbiq et →' : 'Apply template to form →'}
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-4">
            <h3 className="text-sm font-bold text-[#0F172A]">Authorize University Employee Account</h3>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const dept = departments.find((d) => d.id === (inviteDeptId || departments[0]?.id));
                if (!dept) return;
                void runAction(
                  () =>
                    createEmployeeInviteAdmin({
                      actor: admin,
                      email: inviteEmail,
                      fullName: inviteName,
                      departmentId: dept.id,
                      departmentName: dept.nameEn,
                      assignedCategories: inviteAssignedCats,
                      jobTitle: inviteTitle,
                    }),
                  `Authorized employee invitation created for ${inviteEmail}.`
                );
                setInviteEmail('');
                setInviteName('');
                setInviteTitle('');
                setInviteAssignedCats([]);
              }}
              className="space-y-3"
            >
              <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
                <input
                  type="email"
                  required
                  maxLength={200}
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="Employee Google Email"
                  className="px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A]"
                />
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={inviteName}
                  onChange={(e) => setInviteName(e.target.value)}
                  placeholder="Full Name"
                  className="px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A]"
                />
                <input
                  type="text"
                  maxLength={120}
                  value={inviteTitle}
                  onChange={(e) => setInviteTitle(e.target.value)}
                  placeholder={t(lang, 'jobTitleLabel')}
                  className="px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A]"
                />
                <select
                  value={inviteDeptId || departments[0]?.id || ''}
                  onChange={(e) => setInviteDeptId(e.target.value)}
                  className="px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A]"
                >
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>{getDeptName(d, lang)}</option>
                  ))}
                </select>
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0E7490] rounded-lg hover:bg-[#0891B2]"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Authorize Employee</span>
                </button>
              </div>

              {categories.length > 0 && (
                <div className="pt-2 border-t border-[#E2E8F0]/70">
                  <p className="text-[11px] font-semibold text-[#64748B] mb-2">
                    {lang === 'az'
                      ? 'Məsul olduğu kateqoriyalar (bir neçəsini seçə bilərsiniz):'
                      : 'Assigned categories (multi-select):'}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {categories.map((c) => {
                      const checked = inviteAssignedCats.includes(c.id);
                      return (
                        <label
                          key={c.id}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] cursor-pointer ${
                            checked
                              ? 'bg-[#ECFEFF] border-[#0E7490] text-[#0B1F3A] font-medium'
                              : 'bg-white border-[#E2E8F0] text-[#0F172A]'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) =>
                              setInviteAssignedCats((prev) =>
                                e.target.checked ? [...prev, c.id] : prev.filter((id) => id !== c.id)
                              )
                            }
                          />
                          <span>{getCatName(c, lang)}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}
            </form>

            {invites.length > 0 && (
              <div className="mt-4 pt-4 border-t border-[#E2E8F0] text-xs space-y-1.5">
                <p className="font-semibold text-[#64748B]">Pre-Authorized Employee Emails:</p>
                {invites.map((inv) => (
                  <div key={inv.email} className="flex flex-wrap justify-between gap-2 text-[#0F172A]">
                    <span>
                      <strong>{inv.fullName}</strong> ({inv.email})
                      {inv.jobTitle ? ` · ${inv.jobTitle}` : ''}
                    </span>
                    <span className="text-[#64748B]">
                      {inv.departmentName || inv.departmentId}
                      {inv.assignedCategories && inv.assignedCategories.length > 0
                        ? ` · ${inv.assignedCategories.length} kateqoriya`
                        : ''}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Role Directory Tabs + Search + CSV Export */}
          <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
            <div className="p-4 border-b border-[#E2E8F0] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                {(
                  [
                    { id: 'all', label: `${t(lang, 'allRolesFilter')} (${users.length})` },
                    { id: 'student', label: `${t(lang, 'studentsDirectoryTab')} (${users.filter((u) => u.role === 'student').length})` },
                    { id: 'employee', label: `${t(lang, 'kpiEmployees')} (${users.filter((u) => u.role === 'employee').length})` },
                    { id: 'admin', label: `Admins (${users.filter((u) => u.role === 'admin').length})` },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setUserRoleTab(tab.id)}
                    className={`px-3 py-1.5 rounded-lg font-medium border transition-colors ${
                      userRoleTab === tab.id
                        ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                        : 'bg-white text-[#0F172A] border-[#E2E8F0] hover:bg-[#F8FAFC]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder={t(lang, 'searchPlaceholder')}
                    className="pl-8 pr-3 py-1.5 text-xs border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A]"
                  />
                </div>
                <button
                  type="button"
                  onClick={exportUsersCsv}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs border border-[#E2E8F0] rounded-lg text-[#0F172A] hover:bg-[#F8FAFC]"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{t(lang, 'exportCsv')}</span>
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[#64748B]">
                    <th className="py-3 px-4">Name</th>
                    <th className="py-3 px-4">Email</th>
                    <th className="py-3 px-4">{t(lang, 'facultyLabel')} / ID</th>
                    <th className="py-3 px-4">Role</th>
                    <th className="py-3 px-4">Department</th>
                    <th className="py-3 px-4">Active</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {filteredUsers.map((u) => (
                    <tr key={u.uid}>
                      <td className="py-3 px-4 font-semibold text-[#0F172A]">{u.fullName}</td>
                      <td className="py-3 px-4 text-[#64748B]">{u.email}</td>
                      <td className="py-3 px-4 text-[#64748B]">
                        {u.role === 'student'
                          ? [u.faculty, u.studyYear ? `${u.studyYear} kurs` : '', u.studentId].filter(Boolean).join(' · ') || '—'
                          : u.jobTitle || '—'}
                      </td>
                      <td className="py-3 px-4">
                        <select
                          value={u.role}
                          onChange={(e) => {
                            const newRole = e.target.value as 'student' | 'employee' | 'admin';
                            const fallbackDept = departments[0];
                            void runAction(
                              () =>
                                updateUserRoleAndStatusAdmin({
                                  actor: admin,
                                  targetUser: u,
                                  role: newRole,
                                  isActive: u.isActive,
                                  departmentId: u.departmentId || fallbackDept?.id || 'dept_general',
                                  departmentName: fallbackDept?.nameEn || 'General Requests Department',
                                }),
                              `Updated role for ${u.email} to ${newRole}.`
                            );
                          }}
                          className="px-2 py-1 border border-[#E2E8F0] rounded bg-white text-[#0F172A]"
                        >
                          <option value="student">student</option>
                          <option value="employee">employee</option>
                          <option value="admin">admin</option>
                        </select>
                      </td>
                      <td className="py-3 px-4">
                        {u.role === 'employee' ? (
                          <div className="space-y-1.5">
                            <select
                              value={u.departmentId || ''}
                              onChange={(e) => {
                                const dept = departments.find((d) => d.id === e.target.value);
                                if (!dept) return;
                                void runAction(
                                  () =>
                                    updateUserRoleAndStatusAdmin({
                                      actor: admin,
                                      targetUser: u,
                                      role: 'employee',
                                      isActive: u.isActive,
                                      departmentId: dept.id,
                                      departmentName: dept.nameEn,
                                    }),
                                  `Assigned ${u.email} to ${dept.nameEn}.`
                                );
                              }}
                              className="px-2 py-1 border border-[#E2E8F0] rounded bg-white text-[#0F172A]"
                            >
                              {departments.map((d) => (
                                <option key={d.id} value={d.id}>{d.nameEn}</option>
                              ))}
                            </select>
                            {editingEmpCatsUid === u.uid ? (
                              <div className="p-2 rounded border border-[#E2E8F0] bg-[#F8FAFC] space-y-1.5 min-w-[220px]">
                                <div className="flex flex-wrap gap-1">
                                  {categories.map((c) => {
                                    const checked = editingEmpCats.includes(c.id);
                                    return (
                                      <label key={c.id} className="inline-flex items-center gap-1 text-[10px] bg-white px-1.5 py-0.5 rounded border border-[#E2E8F0] cursor-pointer">
                                        <input
                                          type="checkbox"
                                          checked={checked}
                                          onChange={(e) =>
                                            setEditingEmpCats((prev) =>
                                              e.target.checked ? [...prev, c.id] : prev.filter((id) => id !== c.id)
                                            )
                                          }
                                        />
                                        <span>{getCatName(c, lang)}</span>
                                      </label>
                                    );
                                  })}
                                </div>
                                <div className="flex items-center gap-2 pt-1">
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => {
                                      const dept = departments.find((d) => d.id === u.departmentId);
                                      void runAction(async () => {
                                        await updateUserRoleAndStatusAdmin({
                                          actor: admin,
                                          targetUser: u,
                                          role: 'employee',
                                          isActive: u.isActive,
                                          departmentId: u.departmentId || dept?.id || 'dept_general',
                                          departmentName: dept?.nameEn || '',
                                          assignedCategories: editingEmpCats,
                                        });
                                        const updatedEmps = employees.map((emp) =>
                                          emp.uid === u.uid ? { ...emp, assignedCategories: editingEmpCats } : emp
                                        );
                                        await syncCategoryAssigneesAdmin(admin, updatedEmps, categories);
                                        setEditingEmpCatsUid(null);
                                      }, `Updated assigned categories for ${u.email}.`);
                                    }}
                                    className="px-2 py-0.5 rounded bg-[#0B1F3A] text-white text-[10px] font-semibold"
                                  >
                                    {t(lang, 'saveChanges')}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingEmpCatsUid(null)}
                                    className="text-[10px] text-[#64748B] hover:text-[#0F172A]"
                                  >
                                    {t(lang, 'cancel')}
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  const empRec = employees.find((e) => e.uid === u.uid);
                                  setEditingEmpCatsUid(u.uid);
                                  setEditingEmpCats(empRec?.assignedCategories || u.assignedCategories || []);
                                }}
                                className="block text-[10px] font-semibold text-[#0E7490] hover:underline"
                              >
                                {lang === 'az'
                                  ? `Kateqoriyalar (${(employees.find((e) => e.uid === u.uid)?.assignedCategories || u.assignedCategories || []).length})`
                                  : `Categories (${(employees.find((e) => e.uid === u.uid)?.assignedCategories || u.assignedCategories || []).length})`}
                              </button>
                            )}
                          </div>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="py-3 px-4 text-[#0F172A]">{u.isActive ? 'Active' : 'Disabled'}</td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() =>
                            runAction(
                              () =>
                                updateUserRoleAndStatusAdmin({
                                  actor: admin,
                                  targetUser: u,
                                  role: u.role,
                                  isActive: !u.isActive,
                                  departmentId: u.departmentId,
                                }),
                              `Account ${u.isActive ? 'deactivated' : 'activated'}.`
                            )
                          }
                          className="text-[#0E7490] font-semibold hover:underline"
                        >
                          {u.isActive ? 'Deactivate' : 'Activate'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {section === 'departments' && (
        <div className="space-y-5">
          <div className="bg-white border border-[#E2E8F0] rounded-xl p-5">
            <div className="flex items-center justify-between gap-2 mb-4">
              <h3 className="text-sm font-bold text-[#0F172A]">
                {editingDeptId ? 'Edit Department & Contacts' : 'Create Department'}
              </h3>
              {editingDeptId && (
                <button
                  type="button"
                  onClick={resetDeptForm}
                  className="inline-flex items-center gap-1 text-xs text-[#64748B] hover:text-[#0F172A]"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>{t(lang, 'cancel')}</span>
                </button>
              )}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const existing = editingDeptId ? departments.find((d) => d.id === editingDeptId) : undefined;
                const id =
                  editingDeptId ||
                  `dept_${deptCode.toLowerCase().replace(/[^a-z0-9]/g, '')}_${Date.now().toString(36).slice(-3)}`;
                void runAction(
                  () =>
                    saveDepartmentAdmin(
                      admin,
                      {
                        id,
                        code: deptCode.toUpperCase(),
                        nameAz: deptAz,
                        nameEn: deptEn,
                        nameRu: deptRu || deptEn,
                        contactEmail: deptEmail.trim() || undefined,
                        contactPhone: deptPhone.trim() || undefined,
                        officeLocation: deptOffice.trim() || undefined,
                        workingHours: deptHours.trim() || undefined,
                        isActive: existing ? existing.isActive : true,
                      },
                      !editingDeptId
                    ),
                  editingDeptId ? 'Department updated.' : 'Department created.'
                );
                resetDeptForm();
              }}
              className="grid grid-cols-1 sm:grid-cols-4 gap-3"
            >
              <input required maxLength={24} value={deptCode} onChange={(e) => setDeptCode(e.target.value)} placeholder="Code (e.g. LIB)" className="px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A]" />
              <input required maxLength={120} value={deptAz} onChange={(e) => setDeptAz(e.target.value)} placeholder="Name (AZ)" className="px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A]" />
              <input required maxLength={120} value={deptEn} onChange={(e) => setDeptEn(e.target.value)} placeholder="Name (EN)" className="px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A]" />
              <input maxLength={120} value={deptRu} onChange={(e) => setDeptRu(e.target.value)} placeholder="Name (RU)" className="px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A]" />

              <input type="email" maxLength={200} value={deptEmail} onChange={(e) => setDeptEmail(e.target.value)} placeholder={t(lang, 'deptContactEmailLabel')} className="px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A]" />
              <input maxLength={40} value={deptPhone} onChange={(e) => setDeptPhone(e.target.value)} placeholder={t(lang, 'deptContactPhoneLabel')} className="px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A]" />
              <input maxLength={160} value={deptOffice} onChange={(e) => setDeptOffice(e.target.value)} placeholder={t(lang, 'deptOfficeLabel')} className="px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A]" />
              <div className="flex gap-2">
                <input maxLength={120} value={deptHours} onChange={(e) => setDeptHours(e.target.value)} placeholder={t(lang, 'deptHoursLabel')} className="flex-1 px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A]" />
                <button type="submit" disabled={busy} className="px-4 py-2 text-xs font-semibold text-white bg-[#0E7490] rounded-lg hover:bg-[#0891B2] shrink-0">
                  {editingDeptId ? t(lang, 'saveChanges') : 'Add'}
                </button>
              </div>
            </form>
          </div>

          <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[#64748B]">
                  <th className="py-3 px-4">Code</th>
                  <th className="py-3 px-4">AZ / EN / RU</th>
                  <th className="py-3 px-4">Contacts & Office</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {departments.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-6 px-4 text-center text-[#64748B]">
                      No departments configured yet. Use "{t(lang, 'seedCatalogBtn')}" above or add one manually.
                    </td>
                  </tr>
                )}
                {departments.map((d) => (
                  <tr key={d.id}>
                    <td className="py-3 px-4 font-mono-tabular font-semibold text-[#0F172A]">{d.code}</td>
                    <td className="py-3 px-4 text-[#0F172A]">{d.nameAz} / {d.nameEn} / {d.nameRu}</td>
                    <td className="py-3 px-4 text-[#64748B]">
                      {[d.contactEmail, d.contactPhone, d.officeLocation].filter(Boolean).join(' · ') || '—'}
                    </td>
                    <td className="py-3 px-4 text-[#64748B]">{d.isActive ? 'Active' : 'Inactive'}</td>
                    <td className="py-3 px-4 text-right whitespace-nowrap space-x-3">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingDeptId(d.id);
                          setDeptCode(d.code);
                          setDeptAz(d.nameAz);
                          setDeptEn(d.nameEn);
                          setDeptRu(d.nameRu);
                          setDeptEmail(d.contactEmail || '');
                          setDeptPhone(d.contactPhone || '');
                          setDeptOffice(d.officeLocation || '');
                          setDeptHours(d.workingHours || '');
                        }}
                        className="inline-flex items-center gap-1 text-[#0B1F3A] font-semibold hover:underline"
                      >
                        <Edit2 className="w-3 h-3" />
                        <span>{t(lang, 'editBtn')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          runAction(
                            () => saveDepartmentAdmin(admin, { ...d, isActive: !d.isActive }, false),
                            'Department status updated.'
                          )
                        }
                        className="text-[#0E7490] font-semibold hover:underline"
                      >
                        {d.isActive ? 'Deactivate' : 'Activate'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {section === 'categories' && (
        <div className="space-y-5">
          <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h3 className="text-sm font-bold text-[#0F172A]">{t(lang, 'seedCatalogBtn')}</h3>
              <p className="text-xs text-[#64748B] mt-1">{t(lang, 'seedCatalogDesc')}</p>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleSeedInitialCatalog()}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0B1F3A] hover:bg-[#102A4C] rounded-lg whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <Database className="w-3.5 h-3.5" />
              <span>{t(lang, 'seedCatalogBtn')}</span>
            </button>
          </div>

          <div className="bg-white border border-[#E2E8F0] rounded-xl p-5">
            <div className="flex items-center justify-between gap-2 mb-4">
              <h3 className="text-sm font-bold text-[#0F172A]">
                {editingCatId ? 'Edit Category & Routing' : 'Create Category & Department Routing'}
              </h3>
              {editingCatId && (
                <button
                  type="button"
                  onClick={resetCatForm}
                  className="inline-flex items-center gap-1 text-xs text-[#64748B] hover:text-[#0F172A]"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>{t(lang, 'cancel')}</span>
                </button>
              )}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const existing = editingCatId ? categories.find((c) => c.id === editingCatId) : undefined;
                const id = editingCatId || makeId('cat');
                void runAction(
                  () =>
                    saveCategoryAdmin(
                      admin,
                      {
                        id,
                        nameAz: catAz,
                        nameEn: catEn,
                        nameRu: catRu || catEn,
                        descriptionAz: catDescAz || existing?.descriptionAz || '',
                        descriptionEn: catDescEn || existing?.descriptionEn || '',
                        descriptionRu: existing?.descriptionRu || '',
                        keywords: normalizeKeywords(catKeywords),
                        departmentId: catDeptId,
                        defaultPriority: catPriority,
                        slaHours: catSla,
                        isActive: existing ? existing.isActive : true,
                      },
                      !editingCatId,
                      validDeptIds
                    ),
                  editingCatId ? 'Category updated.' : 'Category created.'
                );
                resetCatForm();
              }}
              className="grid grid-cols-1 sm:grid-cols-3 gap-3"
            >
              <input required maxLength={120} value={catAz} onChange={(e) => setCatAz(e.target.value)} placeholder="Category (AZ)" className="px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A]" />
              <input required maxLength={120} value={catEn} onChange={(e) => setCatEn(e.target.value)} placeholder="Category (EN)" className="px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A]" />
              <input maxLength={120} value={catRu} onChange={(e) => setCatRu(e.target.value)} placeholder="Category (RU)" className="px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A]" />
              <input maxLength={500} value={catDescAz} onChange={(e) => setCatDescAz(e.target.value)} placeholder="Description (AZ)" className="px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A]" />
              <input maxLength={500} value={catDescEn} onChange={(e) => setCatDescEn(e.target.value)} placeholder="Description (EN)" className="px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A]" />
              <input maxLength={400} value={catKeywords} onChange={(e) => setCatKeywords(e.target.value)} placeholder="Keywords (comma-separated: təqaüd, scholarship...)" className="px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A]" />
              <select value={catDeptId} onChange={(e) => setCatDeptId(e.target.value)} className="px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A]">
                <option value="">Unmapped (Admin Review Queue)</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>{d.nameEn}</option>
                ))}
              </select>
              <select value={catPriority} onChange={(e) => setCatPriority(e.target.value as PriorityLevel)} className="px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A]">
                <option value="low">low</option>
                <option value="normal">normal</option>
                <option value="high">high</option>
                <option value="urgent">urgent</option>
              </select>
              <div className="flex gap-2">
                <input type="number" min={1} max={720} value={catSla} onChange={(e) => setCatSla(Number(e.target.value))} className="w-24 px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A]" />
                <button type="submit" disabled={busy} className="flex-1 px-4 py-2 text-xs font-semibold text-white bg-[#0E7490] rounded-lg hover:bg-[#0891B2]">
                  {editingCatId ? t(lang, 'saveChanges') : 'Add Category'}
                </button>
              </div>
            </form>
            <p className="text-[11px] text-[#64748B] mt-3">
              {lang === 'az'
                ? 'Qeyd: Müraciətlərdə istifadə olunmuş kateqoriyaları silmək əvəzinə deaktiv edin.'
                : lang === 'ru'
                ? 'Примечание: вместо удаления используемых категорий деактивируйте их.'
                : 'Note: Deactivate categories used by tickets instead of deleting them to preserve history.'}
            </p>
          </div>

          <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
            <div className="p-4 border-b border-[#E2E8F0] bg-[#F8FAFC] flex flex-wrap items-center gap-2.5">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={catSearch}
                  onChange={(e) => setCatSearch(e.target.value)}
                  placeholder={lang === 'az' ? 'Kateqoriya və ya açar söz axtar...' : lang === 'ru' ? 'Поиск категории или ключевого слова...' : 'Search category or keyword...'}
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-[#E2E8F0] rounded-lg text-[#0F172A]"
                />
              </div>
              <select
                value={catStatusFilter}
                onChange={(e) => setCatStatusFilter(e.target.value as 'all' | 'active' | 'inactive')}
                className="px-2.5 py-1.5 text-xs bg-white border border-[#E2E8F0] rounded-lg text-[#0F172A]"
              >
                <option value="all">{lang === 'az' ? 'Bütün statuslar' : lang === 'ru' ? 'Все статусы' : 'All statuses'}</option>
                <option value="active">{lang === 'az' ? 'Aktiv' : lang === 'ru' ? 'Активные' : 'Active'}</option>
                <option value="inactive">{lang === 'az' ? 'Deaktiv' : lang === 'ru' ? 'Неактивные' : 'Inactive'}</option>
              </select>
              <select
                value={catDeptFilter}
                onChange={(e) => setCatDeptFilter(e.target.value)}
                className="px-2.5 py-1.5 text-xs bg-white border border-[#E2E8F0] rounded-lg text-[#0F172A]"
              >
                <option value="all">{t(lang, 'allDepartments')}</option>
                <option value="">Unmapped (Admin Review Queue)</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>{d.nameEn}</option>
                ))}
              </select>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[#64748B]">
                    <th className="py-3 px-4">Category</th>
                    <th className="py-3 px-4">Mapped Department</th>
                    <th className="py-3 px-4">Priority / SLA</th>
                    <th className="py-3 px-4">Tickets</th>
                    <th className="py-3 px-4 text-right">Status / Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {(() => {
                    const q = catSearch.trim().toLowerCase();
                    const visibleCats = categories.filter((c) => {
                      if (catStatusFilter === 'active' && !c.isActive) return false;
                      if (catStatusFilter === 'inactive' && c.isActive) return false;
                      if (catDeptFilter !== 'all' && c.departmentId !== catDeptFilter) return false;
                      if (!q) return true;
                      const hay = [
                        c.id,
                        c.nameAz,
                        c.nameEn,
                        c.nameRu,
                        c.descriptionAz || '',
                        c.descriptionEn || '',
                        ...(c.keywords || []),
                      ]
                        .join(' ')
                        .toLowerCase();
                      return hay.includes(q);
                    });
                    if (visibleCats.length === 0) {
                      return (
                        <tr>
                          <td colSpan={5} className="py-6 px-4 text-center text-[#64748B]">
                            {categories.length === 0
                              ? `No categories configured yet. Click "${t(lang, 'seedCatalogBtn')}" above to add the 9 default categories safely.`
                              : 'No categories match the current search/filter.'}
                          </td>
                        </tr>
                      );
                    }
                    return visibleCats.map((c) => {
                      const hasDanglingDept = Boolean(c.departmentId) && !validDeptIds.has(c.departmentId);
                      const usageCount = tickets.filter((tk) => tk.categoryId === c.id).length;
                      return (
                        <tr key={c.id} className={!c.isActive ? 'bg-[#F8FAFC]/70' : ''}>
                          <td className="py-3 px-4 font-medium text-[#0F172A]">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span>{c.nameAz} / {c.nameEn}</span>
                              {!c.isActive && (
                                <span className="px-1.5 py-0.5 rounded bg-[#FEF2F2] text-[#B91C1C] text-[10px] font-semibold">
                                  Inactive
                                </span>
                              )}
                            </div>
                            {(c.descriptionAz || c.descriptionEn || c.descriptionRu) && (
                              <div className="text-[11px] font-normal text-[#64748B] mt-0.5 max-w-sm">
                                {lang === 'en'
                                  ? c.descriptionEn || c.descriptionAz
                                  : lang === 'ru'
                                  ? c.descriptionRu || c.descriptionEn || c.descriptionAz
                                  : c.descriptionAz || c.descriptionEn}
                              </div>
                            )}
                            {c.keywords && c.keywords.length > 0 && (
                              <div className="flex flex-wrap gap-1 mt-1.5">
                                {c.keywords.slice(0, 6).map((kw) => (
                                  <span
                                    key={kw}
                                    className="px-1.5 py-0.5 rounded bg-[#F4F7FA] text-[#475569] text-[10px] font-normal"
                                  >
                                    {kw}
                                  </span>
                                ))}
                                {c.keywords.length > 6 && (
                                  <span className="text-[10px] text-[#64748B]">+{c.keywords.length - 6}</span>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            <select
                              value={hasDanglingDept ? '' : c.departmentId}
                              onChange={(e) =>
                                runAction(
                                  () => saveCategoryAdmin(admin, { ...c, departmentId: e.target.value }, false, validDeptIds),
                                  `Updated routing mapping for ${c.nameEn}.`
                                )
                              }
                              className={`px-2 py-1 border rounded bg-white text-[#0F172A] ${hasDanglingDept ? 'border-[#B91C1C]' : 'border-[#E2E8F0]'}`}
                            >
                              <option value="">Unmapped (Admin Review Queue)</option>
                              {departments.map((d) => (
                                <option key={d.id} value={d.id}>{d.nameEn}</option>
                              ))}
                            </select>
                            <div className="mt-1.5">
                              <select
                                value={c.defaultAssigneeUid || ''}
                                onChange={(e) => {
                                  const emp = employees.find((x) => x.uid === e.target.value);
                                  void runAction(
                                    () =>
                                      saveCategoryAdmin(
                                        admin,
                                        {
                                          ...c,
                                          defaultAssigneeUid: emp ? emp.uid : '',
                                          defaultAssigneeName: emp ? emp.fullName : '',
                                        },
                                        false,
                                        validDeptIds
                                      ),
                                    emp
                                      ? `Assigned ${emp.fullName} as default responsible person for ${c.nameEn}.`
                                      : `Cleared default responsible person for ${c.nameEn}.`
                                  );
                                }}
                                className="px-2 py-1 border border-[#E2E8F0] rounded bg-[#F8FAFC] text-[11px] text-[#0F172A]"
                              >
                                <option value="">
                                  {lang === 'az' ? 'Məsul şəxs təyin edilməyib' : 'No default assignee'}
                                </option>
                                {employees
                                  .filter((e) => e.isActive)
                                  .map((e) => (
                                    <option key={e.uid} value={e.uid}>
                                      {e.fullName} ({e.jobTitle || e.departmentName || e.departmentId})
                                    </option>
                                  ))}
                              </select>
                            </div>
                            {hasDanglingDept && (
                              <p className="text-[10px] text-[#B91C1C] mt-1">
                                {t(lang, 'danglingDeptWarning')} ({c.departmentId})
                              </p>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            <div className="uppercase text-[#64748B]">{c.defaultPriority}</div>
                            <div className="font-mono-tabular text-[#0F172A]">{c.slaHours}h</div>
                          </td>
                          <td className="py-3 px-4 font-mono-tabular text-[#0F172A]">{usageCount}</td>
                          <td className="py-3 px-4 text-right whitespace-nowrap space-x-3">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingCatId(c.id);
                                setCatAz(c.nameAz);
                                setCatEn(c.nameEn);
                                setCatRu(c.nameRu);
                                setCatDescAz(c.descriptionAz || '');
                                setCatDescEn(c.descriptionEn || '');
                                setCatKeywords((c.keywords || []).join(', '));
                                setCatDeptId(c.departmentId);
                                setCatPriority(c.defaultPriority);
                                setCatSla(c.slaHours);
                              }}
                              className="inline-flex items-center gap-1 text-[#0B1F3A] font-semibold hover:underline"
                            >
                              <Edit2 className="w-3 h-3" />
                              <span>{t(lang, 'editBtn')}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                runAction(
                                  () => saveCategoryAdmin(admin, { ...c, isActive: !c.isActive }, false, validDeptIds),
                                  c.isActive ? 'Category deactivated.' : 'Category activated.'
                                )
                              }
                              className={`${c.isActive ? 'text-[#B91C1C]' : 'text-[#0F766E]'} font-semibold hover:underline`}
                            >
                              {c.isActive ? 'Deactivate' : 'Activate'}
                            </button>
                          </td>
                        </tr>
                      );
                    });
                  })()}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {section === 'sla' && (
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-4">
          <h3 className="text-sm font-bold text-[#0F172A]">Configurable SLA Policies</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {slaPolicies.map((pol) => (
              <div key={pol.id} className="p-4 border border-[#E2E8F0] rounded-xl space-y-2 text-xs bg-[#F8FAFC]/50">
                <p className="font-bold uppercase text-[#0F172A]">{pol.priority}</p>
                <p className="text-[#64748B]">{pol.description}</p>
                <div className="flex items-center gap-2 pt-2">
                  <input
                    type="number"
                    min={1}
                    max={720}
                    defaultValue={pol.targetHours}
                    onBlur={(e) => {
                      const val = Number(e.target.value);
                      if (val >= 1 && val !== pol.targetHours) {
                        void runAction(() => saveSlaPolicyAdmin(admin, { ...pol, targetHours: val }), `Updated ${pol.priority} SLA to ${val}h.`);
                      }
                    }}
                    className="w-20 px-2 py-1 border border-[#E2E8F0] rounded bg-white text-[#0F172A] font-mono-tabular"
                  />
                  <span className="text-[#64748B]">hours target</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {section === 'faq_admin' && (() => {
        const kbTotal = faqs.length;
        const kbPublishedCount = faqs.filter((f) => getKbArticleStatus(f) === 'published' && f.isPublished).length;
        const kbVerifiedCount = faqs.filter((f) => isKbArticleVerified(f)).length;
        const kbDraftArchivedCount = faqs.filter((f) => getKbArticleStatus(f) !== 'published').length;
        const previewKeywords = normalizeKeywords(faqKeywords);

        const filteredFaqs = faqs.filter((f) => {
          const kbCat = resolveKbCategoryKey(f);
          const kbStatus = getKbArticleStatus(f);
          const verified = isKbArticleVerified(f);
          if (faqCatFilter !== 'all' && kbCat !== faqCatFilter && f.categoryId !== faqCatFilter) return false;
          if (faqStatusFilter !== 'all' && kbStatus !== faqStatusFilter) return false;
          if (faqLangFilter !== 'all' && f.language !== faqLangFilter) return false;
          if (faqVerifyFilter === 'verified' && !verified) return false;
          if (faqVerifyFilter === 'unverified' && verified) return false;
          const q = faqSearch.trim().toLowerCase();
          if (!q) return true;
          const content = getKbArticleContent(f).toLowerCase();
          const kwText = (f.keywords || []).join(' ').toLowerCase();
          return (
            f.title.toLowerCase().includes(q) ||
            f.question.toLowerCase().includes(q) ||
            content.includes(q) ||
            kwText.includes(q) ||
            getKbCategoryLabel(kbCat, lang).toLowerCase().includes(q)
          );
        });

        const statusLabel = (st: KnowledgeArticleStatus) =>
          st === 'published'
            ? t(lang, 'kbStatusPublished')
            : st === 'archived'
            ? t(lang, 'kbStatusArchived')
            : t(lang, 'kbStatusDraft');

        const statusBadgeClass = (st: KnowledgeArticleStatus) =>
          st === 'published'
            ? 'bg-[#ECFDF5] text-[#0F766E]'
            : st === 'archived'
            ? 'bg-[#EFECE6] text-[#64748B]'
            : 'bg-[#FEF3C7] text-[#92400E]';

        return (
          <div className="space-y-5">
            {/* KPI Summary Strip + 10-Category Seed Action */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 flex-1">
                <div className="bg-white border border-[#E2E8F0] rounded-xl p-3.5">
                  <div className="text-[11px] font-medium text-[#64748B]">{t(lang, 'kbStatsTotal')}</div>
                  <div className="text-xl font-bold font-mono-tabular text-[#0F172A] mt-0.5">{kbTotal}</div>
                </div>
                <div className="bg-white border border-[#E2E8F0] rounded-xl p-3.5">
                  <div className="text-[11px] font-medium text-[#64748B]">{t(lang, 'kbStatsPublished')}</div>
                  <div className="text-xl font-bold font-mono-tabular text-[#0F766E] mt-0.5">{kbPublishedCount}</div>
                </div>
                <div className="bg-white border border-[#E2E8F0] rounded-xl p-3.5">
                  <div className="text-[11px] font-medium text-[#64748B]">{t(lang, 'kbStatsVerified')}</div>
                  <div className="text-xl font-bold font-mono-tabular text-[#0B1F3A] mt-0.5">{kbVerifiedCount}</div>
                </div>
                <div className="bg-white border border-[#E2E8F0] rounded-xl p-3.5">
                  <div className="text-[11px] font-medium text-[#64748B]">{t(lang, 'kbStatsDraft')}</div>
                  <div className="text-xl font-bold font-mono-tabular text-[#92400E] mt-0.5">{kbDraftArchivedCount}</div>
                </div>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  void runAction(
                    async () => {
                      const added = await seedInitialKnowledgeBaseAdmin(admin, faqs);
                      if (added === 0) {
                        setNotice(
                          lang === 'az'
                            ? 'İlkin 10 kateqoriya üzrə bütün KB məlumatları artıq bazadadır.'
                            : lang === 'ru'
                            ? 'Все стартовые записи по 10 категориям уже присутствуют в базе.'
                            : 'All starter entries across the 10 categories are already present.'
                        );
                      } else {
                        setNotice(
                          lang === 'az'
                            ? `${added} təsdiqlənmiş Bilik Bazası məlumatı əlavə edildi.`
                            : lang === 'ru'
                            ? `Добавлено ${added} подтвержденных записей базы знаний.`
                            : `Added ${added} verified Knowledge Base entries.`
                        );
                      }
                    },
                    ''
                  );
                }}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-[#0B1F3A] text-[#0B1F3A] text-xs font-semibold hover:bg-[#F8FAFC] disabled:opacity-50 shrink-0"
              >
                <Database className="w-3.5 h-3.5" />
                <span>{t(lang, 'kbSeedBtn')}</span>
              </button>
            </div>

            {/* Create / Edit Knowledge Base Entry Form */}
            <div className="bg-white border border-[#E2E8F0] rounded-xl p-5">
              <div className="flex items-center justify-between gap-2 mb-4">
                <h3 className="text-sm font-bold text-[#0F172A]">
                  {editingFaqId
                    ? lang === 'az'
                      ? 'Bilik Bazası məlumatını redaktə et'
                      : lang === 'ru'
                      ? 'Редактировать запись базы знаний'
                      : 'Edit Knowledge Base Article'
                    : lang === 'az'
                    ? 'Yeni Bilik Bazası məlumatı əlavə et'
                    : lang === 'ru'
                    ? 'Добавить новую запись в базу знаний'
                    : 'Add Knowledge Base Article'}
                </h3>
                {editingFaqId && (
                  <button
                    type="button"
                    onClick={resetFaqForm}
                    className="inline-flex items-center gap-1 text-xs text-[#64748B] hover:text-[#0F172A]"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>{t(lang, 'cancel')}</span>
                  </button>
                )}
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const existing = editingFaqId ? faqs.find((f) => f.id === editingFaqId) : undefined;
                  const id = editingFaqId || makeId('kb');
                  const trimmedContent = faqA.trim();
                  const trimmedTitle = faqTitle.trim();
                  const trimmedQuestion = faqQ.trim() || trimmedTitle;
                  const kbCatDef = KB_CATEGORIES.find((c) => c.id === faqKbCategory);
                  void runAction(
                    () =>
                      saveFaqAdmin(
                        admin,
                        {
                          id,
                          title: trimmedTitle,
                          question: trimmedQuestion,
                          answer: trimmedContent.slice(0, 4000),
                          content: trimmedContent.slice(0, 8000),
                          category: faqKbCategory,
                          categoryId: faqCatId || kbCatDef?.linkedCategoryId || 'cat_other',
                          keywords: normalizeKeywords(faqKeywords),
                          language: faqLang,
                          status: faqStatus,
                          entryType: faqEntryType,
                          requiredDocuments: faqRequiredDocs.trim() || undefined,
                          deadlineNote: faqDeadlineNote.trim() || undefined,
                          departmentId: faqDeptId || kbCatDef?.defaultDepartmentId || undefined,
                          officialSource: faqOfficialSource.trim() || undefined,
                          isPublished: faqStatus === 'published',
                          verifiedBy: faqMarkVerified ? (existing?.verifiedBy || admin.uid) : null,
                          verifiedAt: faqMarkVerified ? existing?.verifiedAt || null : null,
                          markVerified: faqMarkVerified,
                        },
                        !editingFaqId
                      ),
                    editingFaqId
                      ? lang === 'az'
                        ? 'Bilik Bazası məlumatı yeniləndi.'
                        : 'Knowledge Base article updated.'
                      : lang === 'az'
                      ? 'Yeni Bilik Bazası məlumatı saxlanıldı.'
                      : 'Knowledge Base article saved.'
                  );
                  resetFaqForm();
                }}
                className="space-y-3"
              >
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="lg:col-span-2">
                    <label className="block text-[11px] font-medium text-[#64748B] mb-1">
                      {t(lang, 'kbTitleLabel')}
                    </label>
                    <input
                      required
                      minLength={3}
                      maxLength={200}
                      value={faqTitle}
                      onChange={(e) => setFaqTitle(e.target.value)}
                      placeholder={t(lang, 'kbTitleLabel')}
                      className="w-full px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A] focus:outline-none focus:border-[#0E7490]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#64748B] mb-1">
                      {t(lang, 'kbCategoryLabel')}
                    </label>
                    <select
                      value={faqKbCategory}
                      onChange={(e) => {
                        const nextKbCat = e.target.value;
                        setFaqKbCategory(nextKbCat);
                        const def = KB_CATEGORIES.find((c) => c.id === nextKbCat);
                        if (def && !editingFaqId) {
                          setFaqCatId(def.linkedCategoryId);
                          setFaqDeptId(def.defaultDepartmentId);
                        }
                      }}
                      className="w-full px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A]"
                    >
                      {KB_CATEGORIES.map((c) => (
                        <option key={c.id} value={c.id}>
                          {lang === 'en' ? c.nameEn : lang === 'ru' ? c.nameRu : c.nameAz}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-medium text-[#64748B] mb-1">Dil</label>
                      <select
                        value={faqLang}
                        onChange={(e) => setFaqLang(e.target.value as Language)}
                        className="w-full px-2.5 py-2 text-xs border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A]"
                      >
                        <option value="az">AZ</option>
                        <option value="en">EN</option>
                        <option value="ru">RU</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-[#64748B] mb-1">Status</label>
                      <select
                        value={faqStatus}
                        onChange={(e) => setFaqStatus(e.target.value as KnowledgeArticleStatus)}
                        className="w-full px-2.5 py-2 text-xs border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A]"
                      >
                        <option value="draft">{t(lang, 'kbStatusDraft')}</option>
                        <option value="published">{t(lang, 'kbStatusPublished')}</option>
                        <option value="archived">{t(lang, 'kbStatusArchived')}</option>
                      </select>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div className="md:col-span-2">
                    <input
                      maxLength={400}
                      value={faqQ}
                      onChange={(e) => setFaqQ(e.target.value)}
                      placeholder={
                        lang === 'az'
                          ? 'Sual forması (boş qalsarsa başlıq istifadə olunacaq)'
                          : lang === 'ru'
                          ? 'Формулировка вопроса (по умолчанию заголовок)'
                          : 'Question prompt (defaults to title if empty)'
                      }
                      className="w-full px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A]"
                    />
                  </div>
                  <select
                    value={faqEntryType}
                    onChange={(e) => setFaqEntryType(e.target.value as KnowledgeEntryType)}
                    className="px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A]"
                  >
                    <option value="faq">{t(lang, 'kbTypeFaq')}</option>
                    <option value="procedure">{t(lang, 'kbTypeProcedure')}</option>
                    <option value="document_guide">{t(lang, 'kbTypeDocumentGuide')}</option>
                    <option value="deadline">{t(lang, 'kbTypeDeadline')}</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[#64748B] mb-1">
                    {t(lang, 'kbContentLabel')}
                  </label>
                  <textarea
                    required
                    minLength={10}
                    rows={4}
                    maxLength={8000}
                    value={faqA}
                    onChange={(e) => setFaqA(e.target.value)}
                    placeholder={t(lang, 'kbContentLabel')}
                    className="w-full px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A] focus:outline-none focus:border-[#0E7490]"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[#64748B] mb-1">
                    {t(lang, 'kbKeywordsLabel')}
                  </label>
                  <input
                    maxLength={600}
                    value={faqKeywords}
                    onChange={(e) => setFaqKeywords(e.target.value)}
                    placeholder={t(lang, 'kbKeywordsPlaceholder')}
                    className="w-full px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A]"
                  />
                  {previewKeywords.length > 0 && (
                    <div className="flex flex-wrap gap-1 mt-1.5">
                      {previewKeywords.map((kw) => (
                        <span
                          key={kw}
                          className="px-2 py-0.5 rounded bg-[#F8FAFC] border border-[#E2E8F0] text-[10px] text-[#0F172A]"
                        >
                          #{kw}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <input
                    maxLength={1000}
                    value={faqRequiredDocs}
                    onChange={(e) => setFaqRequiredDocs(e.target.value)}
                    placeholder={t(lang, 'requiredDocsLabel')}
                    className="px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A]"
                  />
                  <input
                    maxLength={500}
                    value={faqDeadlineNote}
                    onChange={(e) => setFaqDeadlineNote(e.target.value)}
                    placeholder={t(lang, 'deadlineNoteLabel')}
                    className="px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A]"
                  />
                  <select
                    value={faqDeptId}
                    onChange={(e) => setFaqDeptId(e.target.value)}
                    className="px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A]"
                  >
                    <option value="">{t(lang, 'allDepartments')}</option>
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {getDeptName(d, lang)}
                      </option>
                    ))}
                  </select>
                  <input
                    maxLength={200}
                    value={faqOfficialSource}
                    onChange={(e) => setFaqOfficialSource(e.target.value)}
                    placeholder={t(lang, 'officialSourceLabel')}
                    className="px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A]"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <label className="inline-flex items-center gap-2 text-xs text-[#0F172A] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={faqMarkVerified}
                      onChange={(e) => setFaqMarkVerified(e.target.checked)}
                      className="rounded border-[#E2E8F0] text-[#0B1F3A] focus:ring-[#0E7490]"
                    />
                    <ShieldCheck className="w-3.5 h-3.5 text-[#0F766E]" />
                    <span>{t(lang, 'kbVerifyCheckbox')}</span>
                  </label>
                  <button
                    type="submit"
                    disabled={busy}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0B1F3A] rounded-lg hover:bg-[#102A4C] disabled:opacity-50"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>
                      {editingFaqId
                        ? t(lang, 'saveChanges')
                        : faqStatus === 'published'
                        ? t(lang, 'kbStatusPublished')
                        : t(lang, 'kbStatusDraft')}
                    </span>
                  </button>
                </div>
              </form>
            </div>

            {/* Search, Filter Bar & Responsive KB Card Grid */}
            <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-4">
              <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
                <h3 className="text-sm font-bold text-[#0F172A]">
                  {lang === 'az'
                    ? `Bilik Bazası (${filteredFaqs.length} / ${faqs.length})`
                    : lang === 'ru'
                    ? `База знаний (${filteredFaqs.length} / ${faqs.length})`
                    : `Knowledge Base (${filteredFaqs.length} / ${faqs.length})`}
                </h3>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="search"
                      value={faqSearch}
                      onChange={(e) => setFaqSearch(e.target.value)}
                      placeholder={t(lang, 'faqSearchPlaceholder')}
                      className="pl-8 pr-3 py-1.5 text-xs border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A] w-48"
                    />
                  </div>
                  <select
                    aria-label="Filter KB category"
                    value={faqCatFilter}
                    onChange={(e) => setFaqCatFilter(e.target.value)}
                    className="px-2.5 py-1.5 text-xs border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A]"
                  >
                    <option value="all">{t(lang, 'allCategories')}</option>
                    {KB_CATEGORIES.map((c) => (
                      <option key={c.id} value={c.id}>
                        {lang === 'en' ? c.nameEn : lang === 'ru' ? c.nameRu : c.nameAz}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Filter KB status"
                    value={faqStatusFilter}
                    onChange={(e) => setFaqStatusFilter(e.target.value as 'all' | KnowledgeArticleStatus)}
                    className="px-2.5 py-1.5 text-xs border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A]"
                  >
                    <option value="all">{t(lang, 'allStatuses')}</option>
                    <option value="published">{t(lang, 'kbStatusPublished')}</option>
                    <option value="draft">{t(lang, 'kbStatusDraft')}</option>
                    <option value="archived">{t(lang, 'kbStatusArchived')}</option>
                  </select>
                  <select
                    aria-label="Filter KB language"
                    value={faqLangFilter}
                    onChange={(e) => setFaqLangFilter(e.target.value as 'all' | Language)}
                    className="px-2.5 py-1.5 text-xs border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A]"
                  >
                    <option value="all">{t(lang, 'kbAllLanguages')}</option>
                    <option value="az">AZ</option>
                    <option value="en">EN</option>
                    <option value="ru">RU</option>
                  </select>
                  <select
                    aria-label="Filter KB verification"
                    value={faqVerifyFilter}
                    onChange={(e) => setFaqVerifyFilter(e.target.value as 'all' | 'verified' | 'unverified')}
                    className="px-2.5 py-1.5 text-xs border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A]"
                  >
                    <option value="all">{t(lang, 'kbAllVerification')}</option>
                    <option value="verified">{t(lang, 'kbVerifiedBadge')}</option>
                    <option value="unverified">{t(lang, 'kbUnverifiedBadge')}</option>
                  </select>
                </div>
              </div>

              {filteredFaqs.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#64748B] bg-[#F8FAFC] border border-dashed border-[#E2E8F0] rounded-xl">
                  {t(lang, 'emptyRequests')}
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
                  {filteredFaqs.map((f) => {
                    const kbCat = resolveKbCategoryKey(f);
                    const kbStatus = getKbArticleStatus(f);
                    const verified = isKbArticleVerified(f);
                    const body = getKbArticleContent(f);
                    return (
                      <div
                        key={f.id}
                        className="p-4 border border-[#E2E8F0] rounded-xl bg-white hover:border-[#0E7490]/50 transition-colors flex flex-col justify-between gap-3 text-xs"
                      >
                        <div className="space-y-2 min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${statusBadgeClass(kbStatus)}`}>
                              {statusLabel(kbStatus)}
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold ${
                                verified ? 'bg-[#ECFEFF] text-[#0B1F3A]' : 'bg-[#FEF3C7] text-[#B45309]'
                              }`}
                            >
                              {verified ? (
                                <CheckCircle2 className="w-3 h-3" />
                              ) : (
                                <ShieldAlert className="w-3 h-3" />
                              )}
                              <span>{verified ? t(lang, 'kbVerifiedBadge') : t(lang, 'kbUnverifiedBadge')}</span>
                            </span>
                            <span className="px-2 py-0.5 rounded bg-[#F8FAFC] border border-[#E2E8F0] text-[#64748B] text-[10px] font-semibold">
                              {getKbCategoryLabel(kbCat, lang)}
                            </span>
                            <span className="px-1.5 py-0.5 rounded bg-[#F4F7FA] text-[#0F172A] text-[10px] font-mono-tabular uppercase">
                              {f.language}
                            </span>
                          </div>

                          <div>
                            <h4 className="font-bold text-[13px] text-[#0F172A]">{f.title}</h4>
                            {f.question && f.question !== f.title && (
                              <p className="text-[11px] text-[#0B1F3A] font-medium mt-0.5">{f.question}</p>
                            )}
                          </div>

                          <p className="text-[#64748B] leading-relaxed line-clamp-4">{body}</p>

                          {f.keywords && f.keywords.length > 0 && (
                            <div className="flex flex-wrap gap-1 pt-0.5">
                              {f.keywords.slice(0, 8).map((kw) => (
                                <span
                                  key={kw}
                                  className="px-1.5 py-0.5 rounded bg-[#F8FAFC] border border-[#E2E8F0] text-[10px] text-[#64748B]"
                                >
                                  #{kw}
                                </span>
                              ))}
                            </div>
                          )}

                          <div className="space-y-0.5 text-[11px] text-[#64748B]">
                            {f.requiredDocuments && (
                              <p className="text-[#0F172A]">
                                <strong>{t(lang, 'requiredDocsLabel')}:</strong> {f.requiredDocuments}
                              </p>
                            )}
                            {f.deadlineNote && (
                              <p className="text-[#B45309]">
                                <strong>{t(lang, 'deadlineNoteLabel')}:</strong> {f.deadlineNote}
                              </p>
                            )}
                            {f.officialSource && (
                              <p>
                                {t(lang, 'officialSourceLabel')}: {f.officialSource}
                              </p>
                            )}
                            {verified && f.verifiedAt && (
                              <p className="text-[10px] font-mono-tabular text-[#0B1F3A]">
                                {t(lang, 'kbVerifiedBadge')}: {formatDateTime(f.verifiedAt, lang)}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-[#E2E8F0]/70">
                          <div className="flex items-center gap-2">
                            <select
                              aria-label="Change KB article status"
                              value={kbStatus}
                              disabled={busy}
                              onChange={(e) => {
                                const nextSt = e.target.value as KnowledgeArticleStatus;
                                void runAction(
                                  () => setFaqStatusAdmin(admin, f, nextSt),
                                  `${f.title} → ${statusLabel(nextSt)}`
                                );
                              }}
                              className="px-2 py-1 text-[11px] border border-[#E2E8F0] rounded-lg bg-[#F8FAFC] text-[#0F172A]"
                            >
                              <option value="draft">{t(lang, 'kbStatusDraft')}</option>
                              <option value="published">{t(lang, 'kbStatusPublished')}</option>
                              <option value="archived">{t(lang, 'kbStatusArchived')}</option>
                            </select>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void runAction(
                                  () => setFaqVerificationAdmin(admin, f, !verified),
                                  !verified ? t(lang, 'kbVerifiedBadge') : t(lang, 'kbUnverifiedBadge')
                                )
                              }
                              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold border transition-colors ${
                                verified
                                  ? 'bg-white border-[#E2E8F0] text-[#64748B] hover:text-[#0F172A]'
                                  : 'bg-[#ECFEFF] border-[#A5F3FC] text-[#0B1F3A] hover:bg-[#CFFAFE]'
                              }`}
                            >
                              <ShieldCheck className="w-3 h-3" />
                              <span>{verified ? t(lang, 'kbUnverifyBtn') : t(lang, 'kbVerifyBtn')}</span>
                            </button>
                          </div>

                          <div className="flex items-center gap-3">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingFaqId(f.id);
                                setFaqTitle(f.title);
                                setFaqQ(f.question);
                                setFaqA(getKbArticleContent(f));
                                setFaqKeywords((f.keywords || []).join(', '));
                                setFaqLang(f.language);
                                setFaqKbCategory(kbCat);
                                setFaqCatId(f.categoryId);
                                setFaqEntryType(f.entryType || 'faq');
                                setFaqStatus(kbStatus);
                                setFaqMarkVerified(verified);
                                setFaqRequiredDocs(f.requiredDocuments || '');
                                setFaqDeadlineNote(f.deadlineNote || '');
                                setFaqDeptId(f.departmentId || '');
                                setFaqOfficialSource(f.officialSource || '');
                              }}
                              className="inline-flex items-center gap-1 text-[#0B1F3A] font-semibold hover:underline"
                            >
                              <Edit2 className="w-3 h-3" />
                              <span>{t(lang, 'editBtn')}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteFaq(f)}
                              className="inline-flex items-center gap-1 text-[#B91C1C] font-semibold hover:underline"
                              aria-label="Delete knowledge base article"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>{t(lang, 'deleteBtn')}</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-4">
              <h3 className="text-sm font-bold text-[#0F172A]">System Announcements</h3>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void runAction(
                  () =>
                    saveAnnouncementAdmin(admin, {
                      id: makeId('ann'),
                      titleAz: annTitleAz,
                      titleEn: annTitleEn || annTitleAz,
                      titleRu: annTitleEn || annTitleAz,
                      bodyAz: annBodyAz,
                      bodyEn: annBodyEn || annBodyAz,
                      bodyRu: annBodyEn || annBodyAz,
                      targetRole: 'all',
                      severity: 'info',
                      isActive: true,
                    }),
                  'Announcement published.'
                );
                setAnnTitleAz('');
                setAnnTitleEn('');
                setAnnBodyAz('');
                setAnnBodyEn('');
              }}
              className="grid grid-cols-1 sm:grid-cols-2 gap-3"
            >
              <input required maxLength={200} value={annTitleAz} onChange={(e) => setAnnTitleAz(e.target.value)} placeholder="Title (AZ)" className="px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A]" />
              <input maxLength={200} value={annTitleEn} onChange={(e) => setAnnTitleEn(e.target.value)} placeholder="Title (EN)" className="px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A]" />
              <input required maxLength={800} value={annBodyAz} onChange={(e) => setAnnBodyAz(e.target.value)} placeholder="Message (AZ)" className="px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A]" />
              <div className="flex gap-2">
                <input maxLength={800} value={annBodyEn} onChange={(e) => setAnnBodyEn(e.target.value)} placeholder="Message (EN)" className="flex-1 px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A]" />
                <button type="submit" disabled={busy} className="px-4 py-2 text-xs font-semibold text-white bg-[#0E7490] rounded-lg hover:bg-[#0891B2]">Publish</button>
              </div>
            </form>

            <div className="space-y-2 text-xs">
              {announcements.map((a) => (
                <div key={a.id} className="flex items-center justify-between p-3 rounded-lg border border-[#E2E8F0]">
                  <span className="text-[#0F172A]">{a.titleAz} — {a.bodyAz}</span>
                  <button
                    type="button"
                    onClick={() => runAction(() => deleteAnnouncementAdmin(a.id), 'Announcement removed.')}
                    className="text-[#B91C1C] hover:opacity-80"
                    aria-label="Delete announcement"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
        );
      })()}

      {section === 'audit_logs' && (
        <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[#64748B]">
                <th className="py-3 px-4">Timestamp</th>
                <th className="py-3 px-4">Actor</th>
                <th className="py-3 px-4">Action</th>
                <th className="py-3 px-4">Target</th>
                <th className="py-3 px-4">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {auditLogs.map((log) => (
                <tr key={log.id}>
                  <td className="py-3 px-4 font-mono-tabular whitespace-nowrap text-[#64748B]">{formatDateTime(log.createdAt, lang)}</td>
                  <td className="py-3 px-4 text-[#0F172A]">{log.actorName} ({log.actorRole})</td>
                  <td className="py-3 px-4 font-mono-tabular font-semibold text-[#0B1F3A]">{log.action}</td>
                  <td className="py-3 px-4 font-mono-tabular text-[#64748B]">{log.targetType}:{log.targetId}</td>
                  <td className="py-3 px-4 text-[#0F172A]">{log.details}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {section === 'settings' && (
        <div className="max-w-2xl bg-white border border-[#E2E8F0] rounded-xl p-6 space-y-5">
          <div>
            <h2 className="text-[18px] font-bold text-[#0F172A]">{t(lang, 'sidebarSettings')}</h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              AI auto-routing threshold, default SLA target, and intelligent workflow toggles.
            </p>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void runAction(
                () =>
                  savePlatformSettingsAdmin(admin, {
                    autoRouteConfidenceThreshold: cfgThreshold,
                    defaultSlaHours: cfgDefaultSla,
                    enableDuplicateDetection: cfgDupDetect,
                    enableAiDrafts: cfgAiDrafts,
                  }),
                'Platform settings saved.'
              );
            }}
            className="space-y-4 text-xs"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[#64748B] mb-1">{t(lang, 'settingsConfidenceLabel')}</label>
                <input
                  type="number"
                  min={30}
                  max={95}
                  value={cfgThreshold}
                  onChange={(e) => setCfgThreshold(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A] font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-[#64748B] mb-1">{t(lang, 'settingsDefaultSlaLabel')}</label>
                <input
                  type="number"
                  min={1}
                  max={720}
                  value={cfgDefaultSla}
                  onChange={(e) => setCfgDefaultSla(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A] font-mono-tabular"
                />
              </div>
            </div>

            <div className="space-y-2.5 pt-2">
              <label className="flex items-center gap-2.5 p-3 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC]/50">
                <input
                  type="checkbox"
                  checked={cfgDupDetect}
                  onChange={(e) => setCfgDupDetect(e.target.checked)}
                />
                <span className="text-[#0F172A] font-medium">{t(lang, 'settingsDupDetectLabel')}</span>
              </label>
              <label className="flex items-center gap-2.5 p-3 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC]/50">
                <input
                  type="checkbox"
                  checked={cfgAiDrafts}
                  onChange={(e) => setCfgAiDrafts(e.target.checked)}
                />
                <span className="text-[#0F172A] font-medium">{t(lang, 'settingsAiDraftsLabel')}</span>
              </label>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="px-5 py-2.5 text-xs font-semibold text-white bg-[#0B1F3A] rounded-lg hover:bg-[#102A4C] disabled:opacity-50"
            >
              {t(lang, 'saveChanges')}
            </button>
          </form>
        </div>
      )}

      <ConfirmModal
        open={Boolean(confirmDeleteFaq)}
        title={t(lang, 'confirmAction')}
        message={
          confirmDeleteFaq
            ? lang === 'az'
              ? `"${confirmDeleteFaq.title}" məqaləsini bilik bazasından silmək istədiyinizə əminsiniz?`
              : lang === 'ru'
              ? `Удалить статью "${confirmDeleteFaq.title}" из базы знаний?`
              : `Are you sure you want to delete "${confirmDeleteFaq.title}" from the Knowledge Base?`
            : ''
        }
        confirmLabel={t(lang, 'deleteBtn')}
        cancelLabel={t(lang, 'cancel')}
        danger
        onCancel={() => setConfirmDeleteFaq(null)}
        onConfirm={() => {
          const target = confirmDeleteFaq;
          setConfirmDeleteFaq(null);
          if (target) {
            if (editingFaqId === target.id) resetFaqForm();
            void runAction(() => deleteFaqAdmin(admin, target.id, target.title), 'Knowledge Base article deleted.');
          }
        }}
      />
    </div>
  );
}
