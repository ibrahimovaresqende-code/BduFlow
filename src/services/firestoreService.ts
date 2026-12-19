import {
  collection,
  doc,
  getCountFromServer,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  deleteDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import { auth, BOOTSTRAPPED_ADMIN_EMAIL, db, handleFirestoreError, OperationType } from '../firebase';
import {
  getKbArticleStatus,
  INITIAL_KB_ARTICLES,
  normalizeKeywords,
  resolveKbCategoryKey,
} from '../constants/knowledgeBase';
import { planInitialCatalogSeed, type CatalogSeedResult } from '../constants/initialCatalog';
import type {
  AiChatFeedback,
  AiChatIntent,
  AiChatMessageRecord,
  AiChatRequestDraft,
  AiChatSession,
  AiChatTopic,
  AiSuggestion,
  Announcement,
  AuditLog,
  Category,
  Conversation,
  Department,
  EmployeeInvite,
  EmployeeRecord,
  FaqArticle,
  KnowledgeArticleStatus,
  Language,
  NotificationItem,
  NotificationPrefs,
  PlatformSettings,
  PriorityLevel,
  PublicStats,
  RatingRecord,
  ResponseTemplate,
  SlaPolicy,
  Ticket,
  TicketAttachment,
  TicketHistory,
  TicketMessage,
  TicketStatus,
  UserProfile,
} from '../types';

export function makeId(prefix = 'id'): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export function generateTicketNumber(): string {
  const year = new Date().getFullYear();
  let randNum: number;
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    const arr = new Uint32Array(1);
    globalThis.crypto.getRandomValues(arr);
    randNum = 10000000 + (arr[0] % 90000000);
  } else {
    randNum = Math.floor(10000000 + Math.random() * 89999999);
  }
  return `BDU-${year}-${String(randNum)}`;
}

const inFlightTicketSubmissions = new Set<string>();

export function formatTicketSubmitError(error: unknown, lang: Language): string {
  const raw = error instanceof Error ? error.message : String(error || '');
  let inner = raw;
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.error === 'string') {
      inner = parsed.error;
    }
  } catch {
    // Plain error message
  }
  const lower = inner.toLowerCase();

  if (lower.includes('no_active_category') || lower.includes('category_inactive')) {
    return lang === 'en'
      ? 'The selected category is no longer active or does not exist in Firestore. Please refresh categories or contact an administrator.'
      : lang === 'ru'
      ? 'Выбранная категория неактивна или отсутствует в Firestore. Обновите список или свяжитесь с администратором.'
      : 'Seçilmiş kateqoriya aktiv deyil və ya Firestore-da tapılmadı. Siyahını yeniləyin və ya administratorla əlaqə saxlayın.';
  }
  if (lower.includes('duplicate_in_flight')) {
    return lang === 'en'
      ? 'This request is already being submitted. Please wait a moment.'
      : lang === 'ru'
      ? 'Это обращение уже отправляется. Пожалуйста, подождите.'
      : 'Bu müraciət artıq göndərilir. Zəhmət olmasa bir neçə saniyə gözləyin.';
  }
  if (lower.includes('email_not_verified')) {
    return lang === 'en'
      ? 'Please verify your email address before submitting a request.'
      : lang === 'ru'
      ? 'Пожалуйста, подтвердите свой email перед отправкой обращения.'
      : 'Müraciət göndərməzdən əvvəl e-poçt ünvanınızı təsdiqləyin.';
  }
  if (lower.includes('not_authenticated') || lower.includes('unauthenticated')) {
    return lang === 'en'
      ? 'Your session has expired. Please sign in again.'
      : lang === 'ru'
      ? 'Сессия истекла. Пожалуйста, войдите снова.'
      : 'Sessiyanız bitib. Zəhmət olmasa yenidən daxil olun.';
  }
  if (lower.includes('missing or insufficient permissions') || lower.includes('permission-denied')) {
    return lang === 'en'
      ? 'Permission denied while saving the request. Ensure an active category exists, your email is verified, and try refreshing the page.'
      : lang === 'ru'
      ? 'Недостаточно прав для сохранения обращения. Убедитесь, что выбрана активная категория и email подтвержден.'
      : 'Müraciəti saxlayarkən icazə xətası yarandı. Aktiv kateqoriyanın mövcud olduğunu və e-poçtunuzun təsdiqləndiyini yoxlayın, sonra səhifəni yeniləyin.';
  }
  if (lower.includes('offline') || lower.includes('unavailable') || lower.includes('network')) {
    return lang === 'en'
      ? 'Network or database connection error. Check your connection and try again.'
      : lang === 'ru'
      ? 'Ошибка подключения к сети или базе данных. Проверьте соединение и повторите попытку.'
      : 'Şəbəkə və ya verilənlər bazası bağlantı xətası. İnterneti yoxlayıb yenidən cəhd edin.';
  }
  if (lower.includes('title_too_short')) {
    return lang === 'en'
      ? 'Request title must be at least 4 characters.'
      : lang === 'ru'
      ? 'Заголовок обращения должен содержать не менее 4 символов.'
      : 'Müraciət başlığı ən azı 4 simvoldan ibarət olmalıdır.';
  }
  if (lower.includes('description_too_short')) {
    return lang === 'en'
      ? 'Request description must be at least 10 characters.'
      : lang === 'ru'
      ? 'Описание обращения должно содержать не менее 10 символов.'
      : 'Müraciət mətni ən azı 10 simvoldan ibarət olmalıdır.';
  }
  return inner || (
    lang === 'en'
      ? 'Failed to submit request.'
      : lang === 'ru'
      ? 'Не удалось отправить обращение.'
      : 'Müraciəti göndərmək mümkün olmadı.'
  );
}

export function toMillis(ts: any): number {
  if (!ts) return 0;
  if (typeof ts?.toMillis === 'function') return ts.toMillis();
  if (typeof ts?.seconds === 'number') return ts.seconds * 1000;
  const parsed = Date.parse(String(ts));
  return Number.isNaN(parsed) ? 0 : parsed;
}

export function formatDateTime(ts: any, lang: Language): string {
  const ms = toMillis(ts);
  if (!ms) return '—';
  const locale = lang === 'az' ? 'az-AZ' : lang === 'ru' ? 'ru-RU' : 'en-US';
  return new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(ms));
}

export function isTicketOverdue(ticket: Ticket): boolean {
  if (ticket.status === 'resolved' || ticket.status === 'rejected') return false;
  const deadlineMs = toMillis(ticket.slaDeadlineAt);
  return deadlineMs > 0 && Date.now() > deadlineMs;
}

export function getSlaHealth(ticket: Ticket): 'resolved' | 'overdue' | 'warning' | 'on_track' {
  if (ticket.status === 'resolved' || ticket.status === 'rejected') return 'resolved';
  const createdMs = toMillis(ticket.createdAt) || Date.now();
  const deadlineMs = toMillis(ticket.slaDeadlineAt);
  if (!deadlineMs) return 'on_track';
  const now = Date.now();
  if (now > deadlineMs) return 'overdue';
  const total = Math.max(1, deadlineMs - createdMs);
  const elapsed = Math.max(0, now - createdMs);
  if (elapsed / total >= 0.75) return 'warning';
  return 'on_track';
}

export function formatDurationShort(ms: number, lang: Language): string {
  const absMins = Math.max(1, Math.round(Math.abs(ms) / 60000));
  const days = Math.floor(absMins / (60 * 24));
  const hours = Math.floor((absMins % (60 * 24)) / 60);
  const mins = absMins % 60;
  const dUnit = lang === 'az' ? 'g' : lang === 'ru' ? 'д' : 'd';
  const hUnit = lang === 'az' ? 's' : lang === 'ru' ? 'ч' : 'h';
  const mUnit = lang === 'az' ? 'dəq' : lang === 'ru' ? 'м' : 'm';
  if (days > 0) return `${days}${dUnit} ${hours}${hUnit}`;
  if (hours > 0) return `${hours}${hUnit} ${mins}${mUnit}`;
  return `${mins}${mUnit}`;
}

export function getRemainingSlaInfo(
  ticket: Ticket,
  lang: Language
): {
  remainingMs: number;
  label: string;
  isOverdue: boolean;
  isWarning: boolean;
  isResolved: boolean;
  resolutionDurationLabel: string;
} {
  const createdMs = toMillis(ticket.createdAt);
  const resolvedMs = toMillis(ticket.resolvedAt);
  const resolutionDurationLabel =
    createdMs && resolvedMs && resolvedMs >= createdMs ? formatDurationShort(resolvedMs - createdMs, lang) : '';

  if (ticket.status === 'resolved' || ticket.status === 'rejected') {
    return {
      remainingMs: 0,
      label: resolutionDurationLabel || '—',
      isOverdue: false,
      isWarning: false,
      isResolved: true,
      resolutionDurationLabel,
    };
  }

  const deadlineMs = toMillis(ticket.slaDeadlineAt);
  if (!deadlineMs) {
    return {
      remainingMs: 0,
      label: '—',
      isOverdue: false,
      isWarning: false,
      isResolved: false,
      resolutionDurationLabel: '',
    };
  }

  const remainingMs = deadlineMs - Date.now();
  const health = getSlaHealth(ticket);
  const dur = formatDurationShort(remainingMs, lang);
  const label =
    remainingMs < 0
      ? lang === 'az'
        ? `${dur} gecikir`
        : lang === 'ru'
        ? `просрочено на ${dur}`
        : `${dur} overdue`
      : lang === 'az'
      ? `${dur} qalıb`
      : lang === 'ru'
      ? `осталось ${dur}`
      : `${dur} left`;

  return {
    remainingMs,
    label,
    isOverdue: health === 'overdue',
    isWarning: health === 'warning',
    isResolved: false,
    resolutionDurationLabel: '',
  };
}

function stripUndefined<T extends Record<string, any>>(obj: T): Record<string, any> {
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) out[k] = v;
  }
  return out;
}

// -----------------------------------------------------------------------------
// User & Role Resolution
// -----------------------------------------------------------------------------

// Per-UID in-flight serialization lock to prevent concurrent Auth + UI login profile races
const profileEnsureQueue = new Map<string, Promise<UserProfile | null>>();

function sanitizeOptionalField(value: string | undefined, maxLength: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, maxLength) : undefined;
}

export async function ensureAuthenticatedUserProfile(
  defaults?: Partial<UserProfile>
): Promise<UserProfile | null> {
  const user = auth.currentUser;
  if (!user) return null;
  const uid = user.uid;

  const previous = profileEnsureQueue.get(uid) ?? Promise.resolve(null);
  const current = previous
    .catch(() => null)
    .then(() => ensureAuthenticatedUserProfileInternal(defaults));

  profileEnsureQueue.set(uid, current);
  try {
    return await current;
  } finally {
    if (profileEnsureQueue.get(uid) === current) {
      profileEnsureQueue.delete(uid);
    }
  }
}

async function ensureAuthenticatedUserProfileInternal(
  defaults?: Partial<UserProfile>
): Promise<UserProfile | null> {
  const user = auth.currentUser;
  if (!user) return null;
  const uid = user.uid;
  const email = (user.email || '').trim().toLowerCase().slice(0, 200);

  const rawFullName = (
    defaults?.fullName?.trim() ||
    user.displayName?.trim() ||
    email.split('@')[0] ||
    'University User'
  )
    .replace(/\s+/g, ' ')
    .slice(0, 120);
  const safeFullName = rawFullName.length >= 2 ? rawFullName : 'University User';
  const safePreferredLang: Language =
    defaults?.preferredLang === 'en' || defaults?.preferredLang === 'ru' ? defaults.preferredLang : 'az';

  const userRef = doc(db, 'users', uid);

  let snap;
  try {
    snap = await getDoc(userRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `users/${uid}`);
  }

  // Check if bootstrapped admin or listed in admins/{uid}
  const isBootAdmin = email === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase() && user.emailVerified;
  let adminDocExists = false;
  let isListedAdmin = isBootAdmin;

  if (user.emailVerified) {
    try {
      const adminSnap = await getDoc(doc(db, 'admins', uid));
      adminDocExists = adminSnap.exists();
      if (adminSnap.exists() && adminSnap.data()?.isActive === true) {
        isListedAdmin = true;
      }
    } catch {
      adminDocExists = false;
    }
  }

  // Ensure admins/{uid} exists for bootstrapped admin without overwriting existing createdAt
  if (isBootAdmin && user.emailVerified && !adminDocExists) {
    try {
      await setDoc(doc(db, 'admins', uid), {
        uid,
        email,
        fullName: safeFullName,
        isActive: true,
        createdAt: serverTimestamp(),
      });
    } catch (error) {
      // Firestore rules still authorize the verified bootstrapped admin independently;
      // log clearly instead of locking the admin out of the panel on a transient write failure.
      console.warn(`Could not auto-create admins/${uid} record:`, error);
    }
  }

  // Check if employee record or pending invite exists
  let employeeData: EmployeeRecord | null = null;
  if (user.emailVerified) {
    try {
      const empSnap = await getDoc(doc(db, 'employees', uid));
      if (empSnap.exists() && empSnap.data()?.isActive === true) {
        employeeData = empSnap.data() as EmployeeRecord;
      } else if (email) {
        const inviteSnap = await getDoc(doc(db, 'employee_invites', email));
        if (inviteSnap.exists() && inviteSnap.data()?.isActive === true) {
          const inv = inviteSnap.data() as EmployeeInvite;
          const empNameRaw = (inv.fullName || safeFullName).trim().slice(0, 120);
          const empFullName = empNameRaw.length >= 2 ? empNameRaw : 'University Staff';
          const invAssignedCats = Array.isArray(inv.assignedCategories)
            ? Array.from(new Set(inv.assignedCategories.map((c) => String(c || '').trim().slice(0, 128)).filter(Boolean))).slice(0, 25)
            : [];
          await setDoc(doc(db, 'employees', uid), {
            uid,
            email,
            fullName: empFullName,
            departmentId: inv.departmentId,
            departmentName: (inv.departmentName || '').slice(0, 120),
            assignedCategories: invAssignedCats,
            jobTitle: (inv.jobTitle || '').slice(0, 120),
            isActive: true,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          employeeData = {
            uid,
            email,
            fullName: empFullName,
            departmentId: inv.departmentId,
            departmentName: inv.departmentName,
            assignedCategories: invAssignedCats,
            jobTitle: inv.jobTitle,
            isActive: true,
            createdAt: Timestamp.now(),
            updatedAt: Timestamp.now(),
          };
        }
      }
    } catch {
      employeeData = null;
    }
  }

  if (snap.exists()) {
    const existing = snap.data() as UserProfile;
    const patch: Record<string, unknown> = {};

    // Sync admin/employee promotion if role record exists
    let isEmployeePromotion = false;
    if (isListedAdmin && existing.role !== 'admin') {
      patch.role = 'admin';
      // Repair any missing required fields on legacy records when admin updates
      if (!existing.email || existing.email.length < 3) patch.email = email;
      if (!existing.fullName || existing.fullName.trim().length < 2) patch.fullName = safeFullName;
      if (typeof existing.isActive !== 'boolean') patch.isActive = true;
      if (!['az', 'en', 'ru'].includes(existing.preferredLang)) patch.preferredLang = safePreferredLang;
      existing.role = 'admin';
    } else if (employeeData && existing.role !== 'employee' && existing.role !== 'admin') {
      patch.role = 'employee';
      patch.departmentId = employeeData.departmentId;
      patch.assignedCategories = Array.isArray(employeeData.assignedCategories) ? employeeData.assignedCategories.slice(0, 25) : [];
      patch.jobTitle = (employeeData.jobTitle || '').slice(0, 120);
      existing.role = 'employee';
      existing.departmentId = employeeData.departmentId;
      existing.assignedCategories = Array.isArray(employeeData.assignedCategories) ? employeeData.assignedCategories.slice(0, 25) : [];
      existing.jobTitle = (employeeData.jobTitle || '').slice(0, 120);
      isEmployeePromotion = true;
    }

    // Backfill optional registration defaults only when not performing an invite-based employee role promotion
    if (!isEmployeePromotion) {
      const optStudentId = sanitizeOptionalField(defaults?.studentId, 40);
      const optFaculty = sanitizeOptionalField(defaults?.faculty, 120);
      const optSpec = sanitizeOptionalField(defaults?.specialization, 120);
      const optYear = sanitizeOptionalField(defaults?.studyYear, 20);
      const optPhone = sanitizeOptionalField(defaults?.phone, 40);
      if (optStudentId && !existing.studentId) {
        patch.studentId = optStudentId;
        existing.studentId = optStudentId;
      }
      if (optFaculty && !existing.faculty) {
        patch.faculty = optFaculty;
        existing.faculty = optFaculty;
      }
      if (optSpec && !existing.specialization) {
        patch.specialization = optSpec;
        existing.specialization = optSpec;
      }
      if (optYear && !existing.studyYear) {
        patch.studyYear = optYear;
        existing.studyYear = optYear;
      }
      if (optPhone && !existing.phone) {
        patch.phone = optPhone;
        existing.phone = optPhone;
      }
    }

    if (Object.keys(patch).length > 0) {
      patch.updatedAt = serverTimestamp();
      try {
        await updateDoc(userRef, patch);
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
      }
    }
    return existing;
  }

  // First time creating user profile
  const role = isListedAdmin ? 'admin' : employeeData ? 'employee' : 'student';
  const profile: Record<string, any> = {
    uid,
    email,
    fullName: safeFullName,
    role,
    isActive: true,
    preferredLang: safePreferredLang,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  const optStudentId = sanitizeOptionalField(defaults?.studentId, 40);
  const optFaculty = sanitizeOptionalField(defaults?.faculty, 120);
  const optSpec = sanitizeOptionalField(defaults?.specialization, 120);
  const optYear = sanitizeOptionalField(defaults?.studyYear, 20);
  const optPhone = sanitizeOptionalField(defaults?.phone, 40);
  if (optStudentId) profile.studentId = optStudentId;
  if (optFaculty) profile.faculty = optFaculty;
  if (optSpec) profile.specialization = optSpec;
  if (optYear) profile.studyYear = optYear;
  if (optPhone) profile.phone = optPhone;
  if (employeeData) {
    profile.departmentId = employeeData.departmentId;
    if (Array.isArray(employeeData.assignedCategories)) {
      profile.assignedCategories = employeeData.assignedCategories.slice(0, 25);
    }
    profile.jobTitle = (employeeData.jobTitle || '').slice(0, 120);
  }

  if (user.emailVerified) {
    try {
      await setDoc(userRef, profile);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `users/${uid}`);
    }
  }
  return {
    ...profile,
    createdAt: Timestamp.now(),
    updatedAt: Timestamp.now(),
  } as UserProfile;
}

export async function updateOwnUserProfile(
  uid: string,
  updates: Partial<
    Pick<
      UserProfile,
      | 'fullName'
      | 'studentId'
      | 'faculty'
      | 'specialization'
      | 'studyYear'
      | 'jobTitle'
      | 'phone'
      | 'preferredLang'
      | 'notificationPrefs'
      | 'themePref'
    >
  >
): Promise<void> {
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (typeof updates.fullName === 'string') {
    const cleaned = updates.fullName.trim().slice(0, 120);
    if (cleaned.length >= 2) payload.fullName = cleaned;
  }
  if (typeof updates.studentId === 'string') payload.studentId = updates.studentId.trim().slice(0, 40);
  if (typeof updates.faculty === 'string') payload.faculty = updates.faculty.trim().slice(0, 120);
  if (typeof updates.specialization === 'string') payload.specialization = updates.specialization.trim().slice(0, 120);
  if (typeof updates.studyYear === 'string') payload.studyYear = updates.studyYear.trim().slice(0, 20);
  if (typeof updates.jobTitle === 'string') payload.jobTitle = updates.jobTitle.trim().slice(0, 120);
  if (typeof updates.phone === 'string') payload.phone = updates.phone.trim().slice(0, 40);
  if (updates.preferredLang === 'az' || updates.preferredLang === 'en' || updates.preferredLang === 'ru') {
    payload.preferredLang = updates.preferredLang;
  }
  if (updates.notificationPrefs && typeof updates.notificationPrefs === 'object') {
    const np: NotificationPrefs = {
      inAppMessages: Boolean(updates.notificationPrefs.inAppMessages),
      statusUpdates: Boolean(updates.notificationPrefs.statusUpdates),
      slaWarnings: Boolean(updates.notificationPrefs.slaWarnings),
      emailAlerts: Boolean(updates.notificationPrefs.emailAlerts),
    };
    payload.notificationPrefs = np;
  }
  if (updates.themePref === 'warm' || updates.themePref === 'crisp') {
    payload.themePref = updates.themePref;
  }

  try {
    await updateDoc(doc(db, 'users', uid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }
}

// -----------------------------------------------------------------------------
// Public Catalogs & Stats
// -----------------------------------------------------------------------------

export async function fetchDepartments(): Promise<Department[]> {
  try {
    const snap = await getDocs(query(collection(db, 'departments'), limit(100)));
    return snap.docs.map((d) => d.data() as Department);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'departments');
  }
}

export async function fetchCategories(): Promise<Category[]> {
  try {
    const snap = await getDocs(query(collection(db, 'categories'), limit(150)));
    return snap.docs.map((d) => d.data() as Category);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'categories');
  }
}

export async function fetchFaqs(includeUnpublished = false): Promise<FaqArticle[]> {
  try {
    const q = includeUnpublished
      ? query(collection(db, 'faq_articles'), limit(200))
      : query(collection(db, 'faq_articles'), where('isPublished', '==', true), limit(200));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as FaqArticle);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'faq_articles');
  }
}

export async function fetchAnnouncements(onlyActive = true): Promise<Announcement[]> {
  try {
    const q = onlyActive
      ? query(collection(db, 'announcements'), where('isActive', '==', true), limit(30))
      : query(collection(db, 'announcements'), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Announcement);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'announcements');
  }
}

export async function fetchPublicStats(): Promise<PublicStats | null> {
  try {
    const snap = await getDoc(doc(db, 'platform_meta', 'public_stats'));
    if (!snap.exists()) return null;
    return snap.data() as PublicStats;
  } catch {
    return null;
  }
}

export const DEFAULT_PLATFORM_SETTINGS: PlatformSettings = {
  id: 'settings',
  autoRouteConfidenceThreshold: 65,
  defaultSlaHours: 48,
  enableDuplicateDetection: true,
  enableAiDrafts: true,
};

export async function fetchPlatformSettings(): Promise<PlatformSettings> {
  try {
    const snap = await getDoc(doc(db, 'platform_meta', 'settings'));
    if (!snap.exists()) return DEFAULT_PLATFORM_SETTINGS;
    return { ...DEFAULT_PLATFORM_SETTINGS, ...(snap.data() as PlatformSettings) };
  } catch {
    return DEFAULT_PLATFORM_SETTINGS;
  }
}

export async function savePlatformSettingsAdmin(
  actor: UserProfile,
  settings: Omit<PlatformSettings, 'id' | 'updatedAt'>
): Promise<void> {
  try {
    await setDoc(doc(db, 'platform_meta', 'settings'), {
      id: 'settings',
      autoRouteConfidenceThreshold: Math.max(30, Math.min(95, Number(settings.autoRouteConfidenceThreshold) || 65)),
      defaultSlaHours: Math.max(1, Math.min(720, Number(settings.defaultSlaHours) || 48)),
      enableDuplicateDetection: Boolean(settings.enableDuplicateDetection),
      enableAiDrafts: Boolean(settings.enableAiDrafts),
      updatedAt: serverTimestamp(),
    });
    await logAdminAudit(
      actor,
      'UPDATE_PLATFORM_SETTINGS',
      'platform_meta',
      'settings',
      `threshold=${settings.autoRouteConfidenceThreshold}%, defaultSLA=${settings.defaultSlaHours}h`
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'platform_meta/settings');
  }
}

export async function linkUploadedAttachments(ticketId: string, fileIds: string[]): Promise<void> {
  if (!ticketId || !fileIds.length) return;
  try {
    const token = await auth.currentUser?.getIdToken();
    if (!token) return;
    await fetch('/api/attachments/link', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ ticketId, fileIds }),
    });
  } catch {
    // Non-blocking attachment metadata link
  }
}

// -----------------------------------------------------------------------------
// Tickets & Workflow Operations
// -----------------------------------------------------------------------------

export async function fetchStudentTickets(studentUid: string): Promise<Ticket[]> {
  try {
    const q = query(
      collection(db, 'tickets'),
      where('studentUid', '==', studentUid),
      limit(150)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as Ticket)
      .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'tickets');
  }
}

export async function fetchEmployeeTickets(
  departmentId: string,
  employeeUid: string,
  assignedCategories: string[] = []
): Promise<Ticket[]> {
  try {
    const cleanCats = Array.from(
      new Set(assignedCategories.map((c) => String(c || '').trim()).filter(Boolean))
    ).slice(0, 10);

    const queries = [
      getDocs(
        query(
          collection(db, 'tickets'),
          where('departmentId', '==', departmentId),
          where('isConfidential', '==', false),
          limit(150)
        )
      ),
      getDocs(
        query(
          collection(db, 'tickets'),
          where('departmentId', '==', departmentId),
          where('assignedEmployeeUid', '==', ''),
          limit(100)
        )
      ),
      getDocs(
        query(collection(db, 'tickets'), where('assignedEmployeeUid', '==', employeeUid), limit(100))
      ),
    ];

    if (cleanCats.length > 0) {
      queries.push(
        getDocs(
          query(
            collection(db, 'tickets'),
            where('categoryId', 'in', cleanCats),
            where('isConfidential', '==', false),
            limit(100)
          )
        ).catch(() => ({ docs: [] } as any))
      );
      queries.push(
        getDocs(
          query(
            collection(db, 'tickets'),
            where('categoryId', 'in', cleanCats),
            where('assignedEmployeeUid', '==', ''),
            limit(100)
          )
        ).catch(() => ({ docs: [] } as any))
      );
    }

    const snaps = await Promise.all(queries);
    const merged = new Map<string, Ticket>();
    for (const snap of snaps) {
      for (const d of snap.docs) merged.set(d.id, d.data() as Ticket);
    }
    return Array.from(merged.values()).sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'tickets');
  }
}

export async function fetchAllTicketsAdmin(): Promise<Ticket[]> {
  try {
    const snap = await getDocs(query(collection(db, 'tickets'), orderBy('createdAt', 'desc'), limit(250)));
    return snap.docs.map((d) => d.data() as Ticket);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'tickets');
  }
}

export async function fetchTicketDetail(
  ticketId: string,
  includeInternal = true
): Promise<{
  ticket: Ticket | null;
  messages: TicketMessage[];
  attachments: TicketAttachment[];
  history: TicketHistory[];
}> {
  try {
    const ticketSnap = await getDoc(doc(db, 'tickets', ticketId));
    if (!ticketSnap.exists()) {
      return { ticket: null, messages: [], attachments: [], history: [] };
    }
    const ticket = ticketSnap.data() as Ticket;

    const msgQ = includeInternal
      ? query(collection(db, 'tickets', ticketId, 'messages'), orderBy('createdAt', 'asc'), limit(200))
      : query(
          collection(db, 'tickets', ticketId, 'messages'),
          where('isInternal', '==', false),
          limit(200)
        );
    const attQ = query(collection(db, 'tickets', ticketId, 'attachments'), orderBy('createdAt', 'asc'), limit(50));
    const histQ = query(collection(db, 'tickets', ticketId, 'history'), orderBy('createdAt', 'asc'), limit(100));

    const [msgSnap, attSnap, histSnap] = await Promise.all([getDocs(msgQ), getDocs(attQ), getDocs(histQ)]);

    const msgs = msgSnap.docs
      .map((d) => d.data() as TicketMessage)
      .sort((a, b) => toMillis(a.createdAt) - toMillis(b.createdAt));

    return {
      ticket,
      messages: msgs,
      attachments: attSnap.docs.map((d) => d.data() as TicketAttachment),
      history: histSnap.docs.map((d) => d.data() as TicketHistory),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `tickets/${ticketId}`);
  }
}

export function resolveRoutingForCategory(
  category: Category,
  departments: Department[],
  slaPolicies: SlaPolicy[],
  urgency: PriorityLevel
): {
  departmentId: string;
  departmentName: string;
  slaTargetHours: number;
  priority: PriorityLevel;
} {
  const mappedDept = departments.find((d) => d.id === category.departmentId && d.isActive);
  const departmentId = mappedDept ? mappedDept.id : 'ADMIN_REVIEW_QUEUE';
  const departmentName = mappedDept ? mappedDept.nameEn : 'Admin Review Queue';

  const matchingPolicy =
    slaPolicies.find((p) => p.isActive && p.categoryId === category.id && p.priority === urgency) ||
    slaPolicies.find((p) => p.isActive && p.categoryId === 'all' && p.priority === urgency);

  const slaTargetHours = matchingPolicy?.targetHours || category.slaHours || 48;
  return {
    departmentId,
    departmentName,
    slaTargetHours,
    priority: urgency || category.defaultPriority || 'normal',
  };
}

export function normalizeAssignedCategories(raw?: string[]): string[] {
  if (!Array.isArray(raw)) return [];
  return Array.from(
    new Set(
      raw
        .map((c) => String(c || '').trim().slice(0, 128))
        .filter((c) => /^[a-zA-Z0-9_-]+$/.test(c))
    )
  ).slice(0, 25);
}

export function sanitizeAdditionalFields(fields?: Record<string, string>): Record<string, string> {
  if (!fields || typeof fields !== 'object') return {};
  const result: Record<string, string> = {};
  const entries = Object.entries(fields);
  for (const [k, v] of entries) {
    if (Object.keys(result).length >= 15) break;
    const cleanKey = String(k || '').trim().slice(0, 40);
    const cleanVal = String(v || '').trim().slice(0, 300);
    if (cleanKey && cleanVal && /^[a-zA-Z0-9_]+$/.test(cleanKey)) {
      result[cleanKey] = cleanVal;
    }
  }
  return result;
}

export function resolveResponsibleAssigneeForCategory(
  category: Category,
  employees?: EmployeeRecord[]
): { uid: string; name: string } {
  const configuredUid = (category.defaultAssigneeUid || '').trim().slice(0, 128);
  const configuredName = (category.defaultAssigneeName || '').trim().slice(0, 120);

  if (configuredUid) {
    if (employees && employees.length > 0) {
      const matched = employees.find((e) => e.uid === configuredUid && e.isActive);
      if (matched) return { uid: matched.uid, name: matched.fullName.slice(0, 120) };
      // Still fall through to active category/dept match if configured employee was deactivated
    } else {
      return { uid: configuredUid, name: configuredName };
    }
  }

  if (employees && employees.length > 0) {
    const byCategory = employees.find(
      (e) => e.isActive && Array.isArray(e.assignedCategories) && e.assignedCategories.includes(category.id)
    );
    if (byCategory) return { uid: byCategory.uid, name: byCategory.fullName.slice(0, 120) };

    if (category.departmentId) {
      const byDept = employees.find((e) => e.isActive && e.departmentId === category.departmentId);
      if (byDept) return { uid: byDept.uid, name: byDept.fullName.slice(0, 120) };
    }
  }

  return { uid: '', name: '' };
}

export async function createStudentTicket(params: {
  student: UserProfile;
  title: string;
  description: string;
  category: Category;
  departments: Department[];
  slaPolicies: SlaPolicy[];
  urgency: PriorityLevel;
  contactEmail?: string;
  contactPhone?: string;
  additionalFields?: Record<string, string>;
  isConfidential: boolean;
  aiSuggestedCategoryId?: string;
  autoRouted?: boolean;
  needsHumanReview?: boolean;
  aiConfidence?: number | null;
  confidenceThreshold?: number;
  detectedKeywords?: string[];
  routingReason?: string;
  uploadedFiles: Array<{ fileId: string; fileName: string; mimeType: string; sizeBytes: number }>;
}): Promise<Ticket> {
  const currentAuthUser = auth.currentUser;
  if (!currentAuthUser) {
    throw new Error('NOT_AUTHENTICATED');
  }
  if (!currentAuthUser.emailVerified) {
    throw new Error('EMAIL_NOT_VERIFIED');
  }

  const cleanTitle = params.title.trim().slice(0, 180);
  const cleanDescription = params.description.trim().slice(0, 4000);
  if (cleanTitle.length < 4) {
    throw new Error('TITLE_TOO_SHORT');
  }
  if (cleanDescription.length < 10) {
    throw new Error('DESCRIPTION_TOO_SHORT');
  }

  const lockKey = `${currentAuthUser.uid}::${params.category.id}::${cleanTitle.toLowerCase()}::${cleanDescription.slice(0, 100).toLowerCase()}`;
  if (inFlightTicketSubmissions.has(lockKey)) {
    throw new Error('DUPLICATE_IN_FLIGHT');
  }
  inFlightTicketSubmissions.add(lockKey);

  let activeErrorPath = `tickets/pending_${params.category.id}`;
  try {
    // Re-read the live category document so stale client state cannot fail firestore.rules
    // (missing/inactive category or changed defaultAssigneeUid)
    activeErrorPath = `categories/${params.category.id}`;
    const liveCatSnap = await getDoc(doc(db, 'categories', params.category.id));
    if (!liveCatSnap.exists()) {
      throw new Error('NO_ACTIVE_CATEGORY');
    }
    const liveCatData = liveCatSnap.data() as Category;
    if (liveCatData.isActive !== true && params.student.role !== 'admin') {
      throw new Error('CATEGORY_INACTIVE');
    }
    const effectiveCategory: Category = {
      ...params.category,
      ...liveCatData,
      id: params.category.id,
    };

    const ticketId = makeId('tkt');
    activeErrorPath = `tickets/${ticketId}`;
    const ticketNumber = generateTicketNumber();
    const validUrgency: PriorityLevel =
      params.urgency === 'low' ||
      params.urgency === 'normal' ||
      params.urgency === 'high' ||
      params.urgency === 'urgent'
        ? params.urgency
        : 'normal';
    const routing = resolveRoutingForCategory(effectiveCategory, params.departments, params.slaPolicies, validUrgency);
    const validPriority: PriorityLevel =
      routing.priority === 'low' ||
      routing.priority === 'normal' ||
      routing.priority === 'high' ||
      routing.priority === 'urgent'
        ? routing.priority
        : validUrgency;
    const safeSlaTargetHours = Math.max(1, Math.min(720, Math.round(Number(routing.slaTargetHours) || 48)));

    // Double-check live department existence if routed away from ADMIN_REVIEW_QUEUE
    let finalDeptId = routing.departmentId;
    let finalDeptName = routing.departmentName;
    if (finalDeptId !== 'ADMIN_REVIEW_QUEUE') {
      try {
        const liveDeptSnap = await getDoc(doc(db, 'departments', finalDeptId));
        if (!liveDeptSnap.exists() || liveDeptSnap.data()?.isActive === false) {
          finalDeptId = 'ADMIN_REVIEW_QUEUE';
          finalDeptName = 'Admin Review Queue';
        }
      } catch {
        // Leave resolved routing intact; firestore.rules will still validate existence
      }
    }

    // Strictly honor live category.defaultAssigneeUid so firestore.rules verifies student-side auto-assignment
    const defaultAssigneeUid = (effectiveCategory.defaultAssigneeUid || '').trim().slice(0, 128);
    const defaultAssigneeName = defaultAssigneeUid
      ? (effectiveCategory.defaultAssigneeName || '').trim().slice(0, 120)
      : '';
    const deadlineDate = new Date(Date.now() + safeSlaTargetHours * 3600 * 1000);
    const isUnmapped = finalDeptId === 'ADMIN_REVIEW_QUEUE';
    const threshold = typeof params.confidenceThreshold === 'number' && Number.isFinite(params.confidenceThreshold)
      ? params.confidenceThreshold
      : 65;
    const safeAiConfidence =
      typeof params.aiConfidence === 'number' && Number.isFinite(params.aiConfidence)
        ? Math.max(0, Math.min(100, params.aiConfidence))
        : null;
    const lowConf = safeAiConfidence !== null && safeAiConfidence < threshold;

    const rawStudentName = (params.student.fullName || currentAuthUser.displayName || 'BDU Student').trim().slice(0, 120);
    const cleanStudentName = rawStudentName.length >= 2 ? rawStudentName : 'BDU Student';
    let tokenEmailClaim = '';
    let tokenEmailVerified = false;
    try {
      const idTokenResult = await currentAuthUser.getIdTokenResult();
      tokenEmailClaim =
        typeof idTokenResult.claims.email === 'string'
          ? idTokenResult.claims.email.trim().toLowerCase().slice(0, 200)
          : '';
      tokenEmailVerified = idTokenResult.claims.email_verified === true;
    } catch {
      tokenEmailClaim = (currentAuthUser.email || '').trim().toLowerCase().slice(0, 200);
      tokenEmailVerified = currentAuthUser.emailVerified;
    }
    const authEmail = tokenEmailClaim || '';
    const cleanContactEmail = (params.contactEmail || authEmail || params.student.email || '')
      .trim()
      .toLowerCase()
      .slice(0, 200);
    const cleanAdditionalFields = sanitizeAdditionalFields(params.additionalFields);
    const cleanKeywords = (Array.isArray(params.detectedKeywords) ? params.detectedKeywords : [])
      .map((kw) => String(kw ?? '').trim().slice(0, 40))
      .filter(Boolean)
      .slice(0, 10);

    const ticketDoc: Record<string, any> = {
      id: ticketId,
      ticketNumber,
      studentUid: currentAuthUser.uid,
      studentName: cleanStudentName,
      ...(authEmail ? { studentEmail: authEmail } : {}),
      studentNumber: (params.student.studentId || '').trim().slice(0, 40),
      studentFaculty: (cleanAdditionalFields.faculty || params.student.faculty || '').trim().slice(0, 120),
      contactEmail: cleanContactEmail,
      contactPhone: (params.contactPhone || params.student.phone || '').trim().slice(0, 40),
      ...(Object.keys(cleanAdditionalFields).length > 0 ? { additionalFields: cleanAdditionalFields } : {}),
      isConfidential: Boolean(params.isConfidential),
      title: cleanTitle,
      description: cleanDescription,
      categoryId: effectiveCategory.id,
      categoryName: (effectiveCategory.nameAz || effectiveCategory.nameEn || effectiveCategory.id).slice(0, 120),
      departmentId: finalDeptId,
      departmentName: finalDeptName.slice(0, 120),
      assignedEmployeeUid: defaultAssigneeUid,
      assignedEmployeeName: defaultAssigneeName,
      urgency: validUrgency,
      priority: validPriority,
      status: 'submitted',
      slaTargetHours: safeSlaTargetHours,
      slaDeadlineAt: Timestamp.fromDate(deadlineDate),
      aiSuggestedCategoryId: (params.aiSuggestedCategoryId || '').slice(0, 128),
      autoRouted: Boolean(params.autoRouted ?? !isUnmapped),
      needsHumanReview: Boolean(params.needsHumanReview ?? (isUnmapped || lowConf || !defaultAssigneeUid)),
      ...(safeAiConfidence !== null ? { aiConfidence: safeAiConfidence } : {}),
      detectedKeywords: cleanKeywords,
      routingReason: (params.routingReason || '').trim().slice(0, 300),
      isDemo: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    // Write the parent ticket FIRST so companion rules evaluate against an existing document
    // via exists()/get() rather than relying on cross-document existsAfter()/getAfter() in a single batch.
    activeErrorPath = `tickets/${ticketId}`;
    try {
      await setDoc(doc(db, 'tickets', ticketId), ticketDoc);
    } catch (ticketWriteErr) {
      console.error(
        'Ticket create diagnostic:',
        JSON.stringify({
          ticketId,
          ticketNumberLen: ticketNumber.length,
          studentNameLen: cleanStudentName.length,
          titleLen: cleanTitle.length,
          descriptionLen: cleanDescription.length,
          categoryId: effectiveCategory.id,
          categoryIsActive: liveCatData.isActive,
          categoryDeptId: liveCatData.departmentId,
          categoryDefaultAssigneeUid: liveCatData.defaultAssigneeUid || '',
          departmentId: finalDeptId,
          assignedEmployeeUid: defaultAssigneeUid,
          assignedEmployeeNameLen: defaultAssigneeName.length,
          urgency: validUrgency,
          priority: validPriority,
          slaTargetHours: safeSlaTargetHours,
          aiConfidence: safeAiConfidence,
          keywordsCount: cleanKeywords.length,
          additionalFieldsKeys: Object.keys(cleanAdditionalFields),
          hasStudentEmail: Boolean(authEmail),
          tokenEmailVerified,
          docKeys: Object.keys(ticketDoc),
        })
      );
      throw ticketWriteErr;
    }

    const histId = makeId('hist');
    const histNote =
      finalDeptId === 'ADMIN_REVIEW_QUEUE'
        ? 'Kateqoriya şöbəyə bağlanmayıb — Admin nəzərdən keçirmə növbəsinə yönləndirildi'
        : defaultAssigneeUid
        ? `Yönləndirildi: ${finalDeptName} · Məsul şəxs: ${defaultAssigneeName || defaultAssigneeUid}`
        : `Yönləndirildi: ${finalDeptName} · Məsul şəxs təyin edilməyib`;

    try {
      await setDoc(doc(db, 'tickets', ticketId, 'history', histId), {
        id: histId,
        ticketId,
        previousStatus: '',
        newStatus: 'submitted',
        changedByUid: currentAuthUser.uid,
        changedByName: cleanStudentName,
        changedByRole: 'student',
        note: histNote.slice(0, 500),
        createdAt: serverTimestamp(),
      });
    } catch (histErr) {
      console.warn(`Could not create initial history tickets/${ticketId}/history/${histId}:`, histErr);
    }

    for (const f of params.uploadedFiles.slice(0, 10)) {
      const attId = makeId('att');
      try {
        await setDoc(doc(db, 'tickets', ticketId, 'attachments', attId), {
          id: attId,
          ticketId,
          uploaderUid: currentAuthUser.uid,
          uploaderName: cleanStudentName,
          uploaderRole: 'student',
          fileName: f.fileName.slice(0, 200),
          mimeType: f.mimeType.slice(0, 120),
          sizeBytes: f.sizeBytes,
          fileId: f.fileId.slice(0, 160),
          createdAt: serverTimestamp(),
        });
      } catch (attErr) {
        console.warn(`Could not record attachment metadata tickets/${ticketId}/attachments/${attId}:`, attErr);
      }
    }

    const notifId = makeId('ntf');
    try {
      await setDoc(doc(db, 'notifications', notifId), {
        id: notifId,
        recipientUid: currentAuthUser.uid,
        actorUid: currentAuthUser.uid,
        ticketId,
        ticketNumber,
        type: 'submitted',
        titleAz: `Müraciətiniz qəbul edildi (${ticketNumber})`.slice(0, 200),
        titleEn: `Request submitted (${ticketNumber})`.slice(0, 200),
        titleRu: `Обращение отправлено (${ticketNumber})`.slice(0, 200),
        bodyAz: (
          defaultAssigneeName
            ? `"${cleanTitle}" müraciəti ${finalDeptName} üzrə məsul şəxsə (${defaultAssigneeName}) yönləndirildi.`
            : `"${cleanTitle}" müraciəti ${finalDeptName} növbəsinə yönləndirildi.`
        ).slice(0, 500),
        bodyEn: (
          defaultAssigneeName
            ? `"${cleanTitle}" was routed to ${defaultAssigneeName} (${finalDeptName}).`
            : `"${cleanTitle}" was routed to ${finalDeptName}.`
        ).slice(0, 500),
        bodyRu: (
          defaultAssigneeName
            ? `Обращение "${cleanTitle}" направлено ответственному: ${defaultAssigneeName} (${finalDeptName}).`
            : `Обращение "${cleanTitle}" направлено в ${finalDeptName}.`
        ).slice(0, 500),
        isRead: false,
        createdAt: serverTimestamp(),
      });
    } catch (selfNotifErr) {
      console.warn(`Could not create student notification notifications/${notifId}:`, selfNotifErr);
    }

    // Notify auto-assigned responsible employee when configured (non-blocking if rules reject stale assignee)
    if (defaultAssigneeUid && defaultAssigneeUid !== currentAuthUser.uid) {
      const empNotifId = makeId('ntf');
      try {
        await setDoc(doc(db, 'notifications', empNotifId), {
          id: empNotifId,
          recipientUid: defaultAssigneeUid,
          actorUid: currentAuthUser.uid,
          ticketId,
          ticketNumber,
          type: 'submitted',
          titleAz: `Sizə yeni müraciət təyin edildi (${ticketNumber})`.slice(0, 200),
          titleEn: `New request assigned to you (${ticketNumber})`.slice(0, 200),
          titleRu: `Вам назначено новое обращение (${ticketNumber})`.slice(0, 200),
          bodyAz: `${cleanStudentName}: "${cleanTitle}" (${effectiveCategory.nameAz || effectiveCategory.id})`.slice(0, 500),
          bodyEn: `${cleanStudentName}: "${cleanTitle}" (${effectiveCategory.nameEn || effectiveCategory.id})`.slice(0, 500),
          bodyRu: `${cleanStudentName}: "${cleanTitle}" (${effectiveCategory.nameRu || effectiveCategory.id})`.slice(0, 500),
          isRead: false,
          createdAt: serverTimestamp(),
        });
      } catch (notifErr) {
        console.warn(`Could not create assignee notification notifications/${empNotifId}:`, notifErr);
      }
    }

    // Initialize Live Chat conversation for this ticket (non-blocking once parent ticket is saved)
    try {
      await setDoc(doc(db, 'conversations', ticketId), {
        id: ticketId,
        ticketId,
        ticketNumber,
        ticketTitle: cleanTitle.slice(0, 180),
        ticketStatus: 'submitted',
        studentUid: currentAuthUser.uid,
        studentName: cleanStudentName,
        departmentId: finalDeptId,
        departmentName: finalDeptName.slice(0, 120),
        assignedEmployeeUid: defaultAssigneeUid,
        assignedEmployeeName: defaultAssigneeName,
        lastMessageText: cleanDescription.slice(0, 160),
        lastSenderUid: currentAuthUser.uid,
        lastSenderName: cleanStudentName,
        lastSenderRole: 'student',
        lastMessageAt: serverTimestamp(),
        unreadForStudent: 0,
        unreadForStaff: 1,
        studentLastReadAt: serverTimestamp(),
        staffLastReadAt: null,
        isActive: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (convErr) {
      console.warn(`Could not create conversation conversations/${ticketId}:`, convErr);
    }

    if (params.uploadedFiles.length > 0) {
      try {
        await linkUploadedAttachments(
          ticketId,
          params.uploadedFiles.map((f) => f.fileId)
        );
      } catch (linkErr) {
        console.warn('Could not link uploaded attachments:', linkErr);
      }
    }

    // Update public stats safely using atomic increment
    try {
      await updateDoc(doc(db, 'platform_meta', 'public_stats'), {
        totalRequests: increment(1),
        updatedAt: serverTimestamp(),
      });
    } catch {
      // Non-blocking stats counter sync
    }

    return {
      ...ticketDoc,
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
    } as Ticket;
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message === 'NO_ACTIVE_CATEGORY' || error.message === 'CATEGORY_INACTIVE')
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.CREATE, activeErrorPath);
  } finally {
    inFlightTicketSubmissions.delete(lockKey);
  }
}

export async function addTicketMessage(params: {
  ticket: Ticket;
  sender: UserProfile;
  body: string;
  messageType: 'student_reply' | 'employee_response' | 'info_request' | 'internal_note';
  isInternal?: boolean;
  attachment?: { fileId: string; fileName: string; mimeType: string; sizeBytes: number } | null;
  conversation?: Conversation | null;
}): Promise<void> {
  return sendChatMessage({
    ticket: params.ticket,
    sender: params.sender,
    body: params.body,
    messageType: params.messageType,
    isInternal: params.isInternal,
    attachment: params.attachment,
    conversation: params.conversation,
  });
}

export async function sendChatMessage(params: {
  ticket: Ticket;
  sender: UserProfile;
  body: string;
  messageType?: 'student_reply' | 'employee_response' | 'info_request' | 'internal_note';
  isInternal?: boolean;
  attachment?: { fileId: string; fileName: string; mimeType: string; sizeBytes: number } | null;
  conversation?: Conversation | null;
}): Promise<void> {
  const msgId = makeId('msg');
  const isInternal = Boolean(params.isInternal) || params.messageType === 'internal_note';
  const trimmedBody = params.body.trim() || (params.attachment ? params.attachment.fileName : '');
  const messageType: TicketMessage['messageType'] = isInternal
    ? 'internal_note'
    : params.messageType && params.messageType !== 'internal_note'
    ? params.messageType
    : params.sender.role === 'student'
    ? 'student_reply'
    : 'employee_response';
  const cleanSenderName = (params.sender.fullName || 'University User').trim().slice(0, 120);

  const convRef = doc(db, 'conversations', params.ticket.id);
  let convData: Conversation | null = params.conversation || null;
  if (!convData) {
    try {
      const snap = await getDoc(convRef);
      if (snap.exists()) convData = snap.data() as Conversation;
    } catch {
      convData = null;
    }
  }

  try {
    const batch = writeBatch(db);
    const msgPayload: Record<string, any> = {
      id: msgId,
      ticketId: params.ticket.id,
      senderUid: params.sender.uid,
      senderName: cleanSenderName,
      senderRole: params.sender.role,
      messageType,
      body: trimmedBody.slice(0, 3000),
      isInternal,
      createdAt: serverTimestamp(),
    };
    if (params.attachment) {
      msgPayload.attachmentFileId = params.attachment.fileId.slice(0, 160);
      msgPayload.attachmentName = params.attachment.fileName.slice(0, 200);
      msgPayload.attachmentMimeType = params.attachment.mimeType.slice(0, 120);
      msgPayload.attachmentSizeBytes = params.attachment.sizeBytes;

      const attId = makeId('att');
      batch.set(doc(db, 'tickets', params.ticket.id, 'attachments', attId), {
        id: attId,
        ticketId: params.ticket.id,
        uploaderUid: params.sender.uid,
        uploaderName: cleanSenderName,
        uploaderRole: params.sender.role,
        fileName: params.attachment.fileName.slice(0, 200),
        mimeType: params.attachment.mimeType.slice(0, 120),
        sizeBytes: params.attachment.sizeBytes,
        fileId: params.attachment.fileId.slice(0, 160),
        createdAt: serverTimestamp(),
      });
    }
    batch.set(doc(db, 'tickets', params.ticket.id, 'messages', msgId), msgPayload);

    // Only transition status automatically when student replies to an explicit info request
    if (params.sender.role === 'student' && params.ticket.status === 'additional_info_required') {
      batch.update(doc(db, 'tickets', params.ticket.id), {
        status: 'in_progress',
        updatedAt: serverTimestamp(),
      });
      const histId = makeId('hist');
      batch.set(doc(db, 'tickets', params.ticket.id, 'history', histId), {
        id: histId,
        ticketId: params.ticket.id,
        previousStatus: 'additional_info_required',
        newStatus: 'in_progress',
        changedByUid: params.sender.uid,
        changedByName: params.sender.fullName,
        changedByRole: 'student',
        note: 'Student provided requested information',
        createdAt: serverTimestamp(),
      });
    }

    // Update or initialize conversation metadata for non-internal messages
    if (!isInternal) {
      const preview = (trimmedBody || params.attachment?.fileName || '').slice(0, 480);
      if (!convData) {
        batch.set(convRef, {
          id: params.ticket.id,
          ticketId: params.ticket.id,
          ticketNumber: params.ticket.ticketNumber,
          ticketTitle: params.ticket.title.slice(0, 180),
          ticketStatus: params.ticket.status,
          studentUid: params.ticket.studentUid,
          studentName: params.ticket.studentName,
          departmentId: params.ticket.departmentId,
          departmentName: params.ticket.departmentName || '',
          assignedEmployeeUid: params.ticket.assignedEmployeeUid || '',
          assignedEmployeeName: params.ticket.assignedEmployeeName || '',
          lastMessageText: preview,
          lastSenderUid: params.sender.uid,
          lastSenderName: params.sender.fullName,
          lastSenderRole: params.sender.role,
          lastMessageAt: serverTimestamp(),
          unreadForStudent: params.sender.role === 'student' ? 0 : 1,
          unreadForStaff: params.sender.role === 'student' ? 1 : 0,
          studentLastReadAt: params.sender.role === 'student' ? serverTimestamp() : null,
          staffLastReadAt: params.sender.role === 'student' ? null : serverTimestamp(),
          isActive: params.ticket.status !== 'resolved' && params.ticket.status !== 'rejected',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else if (params.sender.role === 'student') {
        batch.update(convRef, {
          lastMessageText: preview,
          lastSenderUid: params.sender.uid,
          lastSenderName: params.sender.fullName,
          lastSenderRole: 'student',
          lastMessageAt: serverTimestamp(),
          unreadForStaff: (convData.unreadForStaff || 0) + 1,
          unreadForStudent: 0,
          studentLastReadAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.update(convRef, {
          lastMessageText: preview,
          lastSenderUid: params.sender.uid,
          lastSenderName: params.sender.fullName,
          lastSenderRole: params.sender.role,
          lastMessageAt: serverTimestamp(),
          unreadForStudent: (convData.unreadForStudent || 0) + 1,
          unreadForStaff: 0,
          staffLastReadAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }

    // Notify counterpart for public messages
    if ((params.sender.role === 'employee' || params.sender.role === 'admin') && !isInternal) {
      const notifId = makeId('ntf');
      const isInfoReq = messageType === 'info_request';
      batch.set(doc(db, 'notifications', notifId), {
        id: notifId,
        recipientUid: params.ticket.studentUid,
        actorUid: params.sender.uid,
        ticketId: params.ticket.id,
        ticketNumber: params.ticket.ticketNumber,
        type: isInfoReq ? 'info_required' : 'chat_message',
        titleAz: isInfoReq
          ? `Əlavə məlumat tələb olunur (${params.ticket.ticketNumber})`
          : `Yeni mesaj (${params.ticket.ticketNumber})`,
        titleEn: isInfoReq
          ? `Additional info requested (${params.ticket.ticketNumber})`
          : `New message on ${params.ticket.ticketNumber}`,
        titleRu: isInfoReq
          ? `Требуется доп. информация (${params.ticket.ticketNumber})`
          : `Новое сообщение по заявке ${params.ticket.ticketNumber}`,
        bodyAz: trimmedBody.slice(0, 200),
        bodyEn: trimmedBody.slice(0, 200),
        bodyRu: trimmedBody.slice(0, 200),
        isRead: false,
        createdAt: serverTimestamp(),
      });
    } else if (params.sender.role === 'student' && params.ticket.assignedEmployeeUid) {
      const notifId = makeId('ntf');
      batch.set(doc(db, 'notifications', notifId), {
        id: notifId,
        recipientUid: params.ticket.assignedEmployeeUid,
        actorUid: params.sender.uid,
        ticketId: params.ticket.id,
        ticketNumber: params.ticket.ticketNumber,
        type: 'chat_message',
        titleAz: `Tələbədən yeni mesaj (${params.ticket.ticketNumber})`,
        titleEn: `New student message (${params.ticket.ticketNumber})`,
        titleRu: `Новое сообщение от студента (${params.ticket.ticketNumber})`,
        bodyAz: trimmedBody.slice(0, 200),
        bodyEn: trimmedBody.slice(0, 200),
        bodyRu: trimmedBody.slice(0, 200),
        isRead: false,
        createdAt: serverTimestamp(),
      });
    }

    await batch.commit();

    if (params.attachment) {
      await linkUploadedAttachments(params.ticket.id, [params.attachment.fileId]);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `tickets/${params.ticket.id}/messages`);
  }
}

export async function markConversationRead(
  conversation: Conversation,
  viewerRole: UserProfile['role']
): Promise<void> {
  const isStudent = viewerRole === 'student';
  const unread = isStudent ? conversation.unreadForStudent : conversation.unreadForStaff;
  if (!unread || unread <= 0) return;
  try {
    await updateDoc(doc(db, 'conversations', conversation.id), {
      ...(isStudent
        ? { unreadForStudent: 0, studentLastReadAt: serverTimestamp() }
        : { unreadForStaff: 0, staffLastReadAt: serverTimestamp() }),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking read receipt sync
  }
}

export function subscribeToConversations(
  user: UserProfile,
  onUpdate: (conversations: Conversation[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const sortList = (items: Conversation[]) =>
    items.sort(
      (a, b) =>
        (toMillis(b.lastMessageAt) || toMillis(b.updatedAt)) -
        (toMillis(a.lastMessageAt) || toMillis(a.updatedAt))
    );

  if (user.role === 'admin') {
    const q = query(collection(db, 'conversations'), orderBy('lastMessageAt', 'desc'), limit(120));
    return onSnapshot(
      q,
      (snap) => onUpdate(sortList(snap.docs.map((d) => d.data() as Conversation))),
      (err) => onError?.(err)
    );
  }

  if (user.role === 'student') {
    const q = query(collection(db, 'conversations'), where('studentUid', '==', user.uid), limit(100));
    return onSnapshot(
      q,
      (snap) => onUpdate(sortList(snap.docs.map((d) => d.data() as Conversation))),
      (err) => onError?.(err)
    );
  }

  // Employee: combine department conversations + directly assigned conversations
  const mapA = new Map<string, Conversation>();
  const mapB = new Map<string, Conversation>();
  const emit = () => {
    const merged = new Map<string, Conversation>();
    mapA.forEach((v, k) => merged.set(k, v));
    mapB.forEach((v, k) => merged.set(k, v));
    onUpdate(sortList(Array.from(merged.values())));
  };

  const unsubA = user.departmentId
    ? onSnapshot(
        query(collection(db, 'conversations'), where('departmentId', '==', user.departmentId), limit(120)),
        (snap) => {
          mapA.clear();
          snap.docs.forEach((d) => mapA.set(d.id, d.data() as Conversation));
          emit();
        },
        (err) => onError?.(err)
      )
    : () => {};

  const unsubB = onSnapshot(
    query(collection(db, 'conversations'), where('assignedEmployeeUid', '==', user.uid), limit(100)),
    (snap) => {
      mapB.clear();
      snap.docs.forEach((d) => mapB.set(d.id, d.data() as Conversation));
      emit();
    },
    (err) => onError?.(err)
  );

  return () => {
    unsubA();
    unsubB();
  };
}

export function subscribeToTicketMessages(
  ticketId: string,
  includeInternal: boolean,
  onUpdate: (messages: TicketMessage[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const baseRef = collection(db, 'tickets', ticketId, 'messages');
  const q = includeInternal
    ? query(baseRef, orderBy('createdAt', 'asc'), limit(200))
    : query(baseRef, where('isInternal', '==', false), limit(200));

  return onSnapshot(
    q,
    (snap) => {
      const msgs = snap.docs
        .map((d) => d.data() as TicketMessage)
        .sort((a, b) => toMillis(a.createdAt) - toMillis(b.createdAt));
      onUpdate(msgs);
    },
    (err) => onError?.(err)
  );
}

export async function updateTicketWorkflow(params: {
  ticket: Ticket;
  actor: UserProfile;
  nextStatus?: TicketStatus;
  nextPriority?: PriorityLevel;
  forwardDepartment?: Department;
  assignEmployee?: { uid: string; fullName: string } | null;
  needsHumanReview?: boolean;
  note?: string;
}): Promise<void> {
  const nextStatus = params.nextStatus || params.ticket.status;
  const nextPriority = params.nextPriority || params.ticket.priority;
  const isForwarding = Boolean(
    params.forwardDepartment && params.forwardDepartment.id !== params.ticket.departmentId
  );
  const nextDeptId = params.forwardDepartment ? params.forwardDepartment.id : params.ticket.departmentId;
  const nextDeptName = (
    params.forwardDepartment ? params.forwardDepartment.nameEn : params.ticket.departmentName || ''
  ).slice(0, 120);
  const nextAssigneeUid =
    params.assignEmployee !== undefined
      ? params.assignEmployee?.uid || ''
      : isForwarding
      ? ''
      : params.ticket.assignedEmployeeUid;
  const nextAssigneeName = (
    params.assignEmployee !== undefined
      ? params.assignEmployee?.fullName || ''
      : isForwarding
      ? ''
      : params.ticket.assignedEmployeeName || ''
  ).slice(0, 120);
  const cleanActorName = (params.actor.fullName || 'University Staff').trim().slice(0, 120);
  const cleanNote = (params.note || '').trim().slice(0, 500);

  const updatePayload: Record<string, any> = {
    status: nextStatus,
    priority: nextPriority,
    departmentId: nextDeptId,
    departmentName: nextDeptName,
    assignedEmployeeUid: nextAssigneeUid,
    assignedEmployeeName: nextAssigneeName,
    updatedAt: serverTimestamp(),
  };
  if (typeof params.needsHumanReview === 'boolean') {
    updatePayload.needsHumanReview = params.needsHumanReview;
  }

  if (nextStatus === 'resolved' && params.ticket.status !== 'resolved') {
    updatePayload.resolvedAt = serverTimestamp();
  }

  let convExists = false;
  try {
    const convSnap = await getDoc(doc(db, 'conversations', params.ticket.id));
    convExists = convSnap.exists();
  } catch {
    convExists = false;
  }

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'tickets', params.ticket.id), updatePayload);

    if (convExists) {
      batch.update(doc(db, 'conversations', params.ticket.id), {
        ticketStatus: nextStatus,
        departmentId: nextDeptId,
        departmentName: nextDeptName,
        assignedEmployeeUid: nextAssigneeUid,
        assignedEmployeeName: nextAssigneeName,
        isActive: nextStatus !== 'resolved' && nextStatus !== 'rejected',
        updatedAt: serverTimestamp(),
      });
    }

    const histId = makeId('hist');
    const histDoc: Record<string, any> = {
      id: histId,
      ticketId: params.ticket.id,
      previousStatus: params.ticket.status,
      newStatus: nextStatus,
      changedByUid: params.actor.uid,
      changedByName: cleanActorName,
      changedByRole: params.actor.role,
      note: cleanNote,
      createdAt: serverTimestamp(),
    };
    if (params.forwardDepartment) {
      histDoc.forwardedToDepartmentId = params.forwardDepartment.id;
      histDoc.forwardedToDepartmentName = params.forwardDepartment.nameEn.slice(0, 120);
    }
    batch.set(doc(db, 'tickets', params.ticket.id, 'history', histId), histDoc);

    // Notify student
    const notifId = makeId('ntf');
    const assigneeChanged =
      Boolean(nextAssigneeUid) && nextAssigneeUid !== params.ticket.assignedEmployeeUid;
    const studentTitleAz =
      nextStatus === 'resolved'
        ? `Müraciətiniz həll edildi (${params.ticket.ticketNumber})`
        : nextStatus === 'answered'
        ? `Müraciətiniz cavablandırıldı (${params.ticket.ticketNumber})`
        : nextStatus === 'received'
        ? `Müraciətiniz icraya qəbul edildi (${params.ticket.ticketNumber})`
        : nextStatus === 'additional_info_required'
        ? `Əlavə məlumat tələb olunur (${params.ticket.ticketNumber})`
        : `Status yeniləndi: ${params.ticket.ticketNumber}`;
    const studentTitleEn =
      nextStatus === 'resolved'
        ? `Request resolved (${params.ticket.ticketNumber})`
        : nextStatus === 'answered'
        ? `Request answered (${params.ticket.ticketNumber})`
        : nextStatus === 'received'
        ? `Request accepted (${params.ticket.ticketNumber})`
        : nextStatus === 'additional_info_required'
        ? `Additional info requested (${params.ticket.ticketNumber})`
        : `Status updated: ${params.ticket.ticketNumber}`;
    const studentTitleRu =
      nextStatus === 'resolved'
        ? `Обращение решено (${params.ticket.ticketNumber})`
        : nextStatus === 'answered'
        ? `Получен ответ (${params.ticket.ticketNumber})`
        : nextStatus === 'received'
        ? `Обращение принято в работу (${params.ticket.ticketNumber})`
        : nextStatus === 'additional_info_required'
        ? `Требуется доп. информация (${params.ticket.ticketNumber})`
        : `Статус обновлен: ${params.ticket.ticketNumber}`;

    batch.set(doc(db, 'notifications', notifId), {
      id: notifId,
      recipientUid: params.ticket.studentUid,
      actorUid: params.actor.uid,
      ticketId: params.ticket.id,
      ticketNumber: params.ticket.ticketNumber,
      type: params.forwardDepartment
        ? 'forwarded'
        : nextStatus === 'resolved'
        ? 'resolved'
        : nextStatus === 'additional_info_required'
        ? 'info_required'
        : 'status_changed',
      titleAz: studentTitleAz.slice(0, 200),
      titleEn: studentTitleEn.slice(0, 200),
      titleRu: studentTitleRu.slice(0, 200),
      bodyAz: `Yeni status: ${nextStatus}${params.forwardDepartment ? ` · Şöbə: ${params.forwardDepartment.nameAz}` : ''}${assigneeChanged && nextAssigneeName ? ` · Məsul şəxs: ${nextAssigneeName}` : ''}`.slice(0, 500),
      bodyEn: `New status: ${nextStatus}${params.forwardDepartment ? ` · Dept: ${params.forwardDepartment.nameEn}` : ''}${assigneeChanged && nextAssigneeName ? ` · Assignee: ${nextAssigneeName}` : ''}`.slice(0, 500),
      bodyRu: `Новый статус: ${nextStatus}${params.forwardDepartment ? ` · Отдел: ${params.forwardDepartment.nameRu}` : ''}${assigneeChanged && nextAssigneeName ? ` · Ответственный: ${nextAssigneeName}` : ''}`.slice(0, 500),
      isRead: false,
      createdAt: serverTimestamp(),
    });

    // Notify newly assigned employee when ticket is reassigned or forwarded to them
    if (assigneeChanged && nextAssigneeUid !== params.actor.uid) {
      const empNotifId = makeId('ntf');
      batch.set(doc(db, 'notifications', empNotifId), {
        id: empNotifId,
        recipientUid: nextAssigneeUid,
        actorUid: params.actor.uid,
        ticketId: params.ticket.id,
        ticketNumber: params.ticket.ticketNumber,
        type: 'forwarded',
        titleAz: `Sizə müraciət təyin edildi (${params.ticket.ticketNumber})`.slice(0, 200),
        titleEn: `Request assigned to you (${params.ticket.ticketNumber})`.slice(0, 200),
        titleRu: `Вам назначено обращение (${params.ticket.ticketNumber})`.slice(0, 200),
        bodyAz: `${cleanActorName} müraciəti sizə yönləndirdi: "${params.ticket.title}"`.slice(0, 500),
        bodyEn: `${cleanActorName} assigned "${params.ticket.title}" to you.`.slice(0, 500),
        bodyRu: `${cleanActorName} назначил вам обращение "${params.ticket.title}".`.slice(0, 500),
        isRead: false,
        createdAt: serverTimestamp(),
      });
    }

    // Audit log for staff/admin action
    const auditId = makeId('aud');
    batch.set(doc(db, 'audit_logs', auditId), {
      id: auditId,
      actorUid: params.actor.uid,
      actorName: cleanActorName,
      actorRole: params.actor.role,
      action: params.forwardDepartment ? 'FORWARD_TICKET' : assigneeChanged ? 'ASSIGN_TICKET' : 'UPDATE_TICKET_WORKFLOW',
      targetType: 'ticket',
      targetId: params.ticket.id,
      details: `${params.ticket.ticketNumber}: ${params.ticket.status} -> ${nextStatus}${params.forwardDepartment ? ` (Dept: ${params.forwardDepartment.nameEn})` : ''}${assigneeChanged ? ` (Assignee: ${nextAssigneeName || nextAssigneeUid})` : ''}`.slice(0, 800),
      createdAt: serverTimestamp(),
    });

    await batch.commit();

    if (nextStatus === 'resolved' && params.ticket.status !== 'resolved') {
      try {
        await updateDoc(doc(db, 'platform_meta', 'public_stats'), {
          resolvedRequests: increment(1),
          updatedAt: serverTimestamp(),
        });
      } catch {
        // Non-blocking
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `tickets/${params.ticket.id}`);
  }
}

export async function submitTicketRating(params: {
  ticket: Ticket;
  studentUid: string;
  score: number;
  comment: string;
}): Promise<void> {
  const safeScore = Math.max(1, Math.min(5, Math.round(Number(params.score) || 5)));
  const safeComment = params.comment.trim().slice(0, 1000);
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'tickets', params.ticket.id), {
      ratingScore: safeScore,
      ratingComment: safeComment,
      ratedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'ratings', params.ticket.id), {
      id: params.ticket.id,
      ticketId: params.ticket.id,
      ticketNumber: params.ticket.ticketNumber,
      studentUid: params.studentUid,
      departmentId: params.ticket.departmentId,
      departmentName: (params.ticket.departmentName || '').slice(0, 120),
      score: safeScore,
      comment: safeComment,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `ratings/${params.ticket.id}`);
  }
}

export async function createTicketAttachmentRecord(params: {
  ticketId: string;
  actor: UserProfile;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  fileId: string;
}): Promise<void> {
  const attId = makeId('att');
  try {
    await setDoc(doc(db, 'tickets', params.ticketId, 'attachments', attId), {
      id: attId,
      ticketId: params.ticketId,
      uploaderUid: params.actor.uid,
      uploaderName: (params.actor.fullName || 'User').trim().slice(0, 120),
      uploaderRole: params.actor.role,
      fileName: params.fileName.trim().slice(0, 200),
      mimeType: params.mimeType.trim().slice(0, 120),
      sizeBytes: Math.max(1, Math.min(10485760, Number(params.sizeBytes) || 1)),
      fileId: params.fileId.trim().slice(0, 160),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `tickets/${params.ticketId}/attachments/${attId}`);
  }
}

export async function logAiSuggestion(params: {
  userUid: string;
  ticketId?: string;
  suggestionType: AiSuggestion['suggestionType'];
  inputExcerpt?: string;
  outputText: string;
  suggestedCategoryId?: string;
}): Promise<void> {
  const cleanOutput = params.outputText.trim().slice(0, 3900);
  if (!cleanOutput) return;
  const sugId = makeId('aisug');
  try {
    await setDoc(doc(db, 'ai_suggestions', sugId), {
      id: sugId,
      userUid: params.userUid,
      ticketId: (params.ticketId || '').slice(0, 128),
      suggestionType: params.suggestionType,
      inputExcerpt: (params.inputExcerpt || '').trim().slice(0, 480),
      outputText: cleanOutput,
      suggestedCategoryId: (params.suggestedCategoryId || '').slice(0, 128),
      createdAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking AI audit logging
  }
}

// -----------------------------------------------------------------------------
// Persistent AI Chat History & Feedback
// -----------------------------------------------------------------------------

function sanitizeDraftForFirestore(draft?: AiChatRequestDraft | null): AiChatRequestDraft | undefined {
  if (!draft) return undefined;
  const title = (draft.title || '').trim().slice(0, 180);
  const description = (draft.description || '').trim().slice(0, 4000);
  if (!title || !description) return undefined;
  const clean: AiChatRequestDraft = {
    title,
    description,
    categoryId: (draft.categoryId || '').slice(0, 128),
    priority: draft.priority || 'normal',
  };
  if (draft.departmentId) clean.departmentId = draft.departmentId.slice(0, 128);
  if (draft.departmentName) clean.departmentName = draft.departmentName.slice(0, 120);
  if (Array.isArray(draft.missingInfoQuestions) && draft.missingInfoQuestions.length > 0) {
    clean.missingInfoQuestions = draft.missingInfoQuestions
      .map((q) => String(q).trim().slice(0, 240))
      .filter(Boolean)
      .slice(0, 5);
  }
  return clean;
}

export async function fetchUserAiChatSessions(
  userUid: string,
  options?: { throwOnError?: boolean }
): Promise<AiChatSession[]> {
  try {
    const q = query(
      collection(db, 'ai_chat_sessions'),
      where('userUid', '==', userUid),
      limit(40)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as AiChatSession)
      .sort((a, b) => toMillis(b.updatedAt) - toMillis(a.updatedAt));
  } catch (err) {
    if (options?.throwOnError) throw err;
    console.warn('[Firestore] fetchUserAiChatSessions failed:', err);
    return [];
  }
}

export async function fetchAiChatMessages(
  sessionId: string,
  options?: { throwOnError?: boolean }
): Promise<AiChatMessageRecord[]> {
  try {
    const q = query(
      collection(db, 'ai_chat_sessions', sessionId, 'messages'),
      orderBy('createdAt', 'asc'),
      limit(200)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as AiChatMessageRecord)
      .sort((a, b) => toMillis(a.createdAt) - toMillis(b.createdAt));
  } catch (err) {
    if (options?.throwOnError) throw err;
    console.warn('[Firestore] fetchAiChatMessages failed:', err);
    return [];
  }
}

export async function saveAiChatTurn(params: {
  sessionId: string;
  userUid: string;
  isNewSession: boolean;
  sessionTitle: string;
  language: Language;
  currentMessageCount: number;
  userMessage: {
    id: string;
    text: string;
  };
  assistantMessage: {
    id: string;
    text: string;
    intent?: AiChatIntent;
    detectedTopic?: AiChatTopic;
    responseLanguage?: Language;
    sourceLabel?: string;
    matchedFaqIds?: string[];
    isVerifiedKbMatch?: boolean;
    suggestedCategoryId?: string;
    suggestedDepartmentName?: string;
    requestDraft?: AiChatRequestDraft | null;
  };
}): Promise<void> {
  const batch = writeBatch(db);
  const sessionRef = doc(db, 'ai_chat_sessions', params.sessionId);
  const nextCount = Math.min(1000, params.currentMessageCount + 2);
  const preview = params.assistantMessage.text.trim().slice(0, 240) || params.userMessage.text.trim().slice(0, 240);

  if (params.isNewSession) {
    batch.set(sessionRef, {
      id: params.sessionId,
      userUid: params.userUid,
      title: params.sessionTitle.trim().slice(0, 160) || 'BDU köməkçi',
      language: params.language,
      lastMessagePreview: preview,
      messageCount: nextCount,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.update(sessionRef, {
      language: params.language,
      lastMessagePreview: preview,
      messageCount: nextCount,
      updatedAt: serverTimestamp(),
    });
  }

  batch.set(doc(db, 'ai_chat_sessions', params.sessionId, 'messages', params.userMessage.id), {
    id: params.userMessage.id,
    sessionId: params.sessionId,
    userUid: params.userUid,
    role: 'user',
    text: params.userMessage.text.trim().slice(0, 8000),
    createdAt: serverTimestamp(),
  });

  const cleanDraft = sanitizeDraftForFirestore(params.assistantMessage.requestDraft);
  const cleanAssistant = stripUndefined({
    id: params.assistantMessage.id,
    sessionId: params.sessionId,
    userUid: params.userUid,
    role: 'assistant',
    text: params.assistantMessage.text.trim().slice(0, 8000) || '—',
    intent: params.assistantMessage.intent,
    detectedTopic: params.assistantMessage.detectedTopic,
    responseLanguage: params.assistantMessage.responseLanguage,
    sourceLabel: params.assistantMessage.sourceLabel
      ? params.assistantMessage.sourceLabel.trim().slice(0, 300)
      : undefined,
    matchedFaqIds: Array.isArray(params.assistantMessage.matchedFaqIds)
      ? params.assistantMessage.matchedFaqIds.slice(0, 5).map((id) => String(id).slice(0, 128))
      : undefined,
    isVerifiedKbMatch:
      typeof params.assistantMessage.isVerifiedKbMatch === 'boolean'
        ? params.assistantMessage.isVerifiedKbMatch
        : undefined,
    suggestedCategoryId: params.assistantMessage.suggestedCategoryId
      ? params.assistantMessage.suggestedCategoryId.slice(0, 128)
      : undefined,
    suggestedDepartmentName: params.assistantMessage.suggestedDepartmentName
      ? params.assistantMessage.suggestedDepartmentName.slice(0, 120)
      : undefined,
    requestDraft: cleanDraft,
    createdAt: serverTimestamp(),
  });

  batch.set(
    doc(db, 'ai_chat_sessions', params.sessionId, 'messages', params.assistantMessage.id),
    cleanAssistant
  );

  try {
    await batch.commit();
  } catch (err) {
    console.warn('[Firestore] saveAiChatTurn failed:', err);
    throw err;
  }
}

export async function setAiChatMessageFeedback(
  sessionId: string,
  messageId: string,
  feedback: AiChatFeedback | null
): Promise<void> {
  try {
    await updateDoc(doc(db, 'ai_chat_sessions', sessionId, 'messages', messageId), {
      feedback,
    });
  } catch {
    // Non-blocking feedback write
  }
}

export async function markAiChatDraftSubmitted(
  sessionId: string,
  messageId: string,
  ticketId: string,
  ticketNumber: string
): Promise<void> {
  try {
    await updateDoc(doc(db, 'ai_chat_sessions', sessionId, 'messages', messageId), {
      submittedTicketId: ticketId.slice(0, 128),
      submittedTicketNumber: ticketNumber.slice(0, 32),
    });
  } catch {
    // Non-blocking draft link update
  }
}

export async function deleteAiChatSession(sessionId: string): Promise<void> {
  try {
    const msgsSnap = await getDocs(
      query(collection(db, 'ai_chat_sessions', sessionId, 'messages'), limit(300))
    );
    const batch = writeBatch(db);
    for (const d of msgsSnap.docs) {
      batch.delete(d.ref);
    }
    batch.delete(doc(db, 'ai_chat_sessions', sessionId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `ai_chat_sessions/${sessionId}`);
  }
}

// -----------------------------------------------------------------------------
// Notifications
// -----------------------------------------------------------------------------

export async function fetchUserNotifications(uid: string): Promise<NotificationItem[]> {
  try {
    const q = query(
      collection(db, 'notifications'),
      where('recipientUid', '==', uid),
      limit(60)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as NotificationItem)
      .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'notifications');
  }
}

export function subscribeToNotifications(
  uid: string,
  onUpdate: (items: NotificationItem[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const q = query(collection(db, 'notifications'), where('recipientUid', '==', uid), limit(60));
  return onSnapshot(
    q,
    (snap) => {
      const sorted = snap.docs
        .map((d) => d.data() as NotificationItem)
        .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
      onUpdate(sorted);
    },
    (err) => onError?.(err)
  );
}

export async function syncSlaDeadlineWarnings(
  tickets: Ticket[],
  actor: UserProfile,
  existingNotifications: NotificationItem[]
): Promise<void> {
  if (actor.notificationPrefs?.slaWarnings === false) return;
  const dayAgoMs = Date.now() - 24 * 3600 * 1000;
  const recentAlertKeys = new Set(
    existingNotifications
      .filter((n) => (n.type === 'sla_warning' || n.type === 'sla_overdue') && toMillis(n.createdAt) > dayAgoMs)
      .map((n) => `${n.type}:${n.ticketId || ''}`)
  );

  const candidates = tickets
    .filter((t) => {
      const h = getSlaHealth(t);
      if (h !== 'warning' && h !== 'overdue') return false;
      const type = h === 'overdue' ? 'sla_overdue' : 'sla_warning';
      return !recentAlertKeys.has(`${type}:${t.id}`);
    })
    .slice(0, 4);

  if (!candidates.length) return;
  try {
    const batch = writeBatch(db);
    for (const t of candidates) {
      const h = getSlaHealth(t);
      const type = h === 'overdue' ? 'sla_overdue' : 'sla_warning';
      const notifId = makeId('ntf');
      batch.set(doc(db, 'notifications', notifId), {
        id: notifId,
        recipientUid: actor.uid,
        actorUid: actor.uid,
        ticketId: t.id,
        ticketNumber: t.ticketNumber,
        type,
        titleAz:
          type === 'sla_overdue'
            ? `SLA müddəti keçib: ${t.ticketNumber}`
            : `SLA müddəti yaxınlaşır: ${t.ticketNumber}`,
        titleEn:
          type === 'sla_overdue'
            ? `SLA overdue: ${t.ticketNumber}`
            : `SLA deadline approaching: ${t.ticketNumber}`,
        titleRu:
          type === 'sla_overdue'
            ? `Просрочен срок SLA: ${t.ticketNumber}`
            : `Приближается срок SLA: ${t.ticketNumber}`,
        bodyAz: `${t.title.slice(0, 120)} · ${t.departmentName || ''}`.trim(),
        bodyEn: `${t.title.slice(0, 120)} · ${t.departmentName || ''}`.trim(),
        bodyRu: `${t.title.slice(0, 120)} · ${t.departmentName || ''}`.trim(),
        isRead: false,
        createdAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch {
    // Non-blocking SLA alert generation
  }
}

export async function markNotificationRead(id: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'notifications', id), { isRead: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `notifications/${id}`);
  }
}

export async function markAllNotificationsRead(items: NotificationItem[]): Promise<void> {
  const unread = items.filter((n) => !n.isRead);
  if (!unread.length) return;
  try {
    const batch = writeBatch(db);
    for (const item of unread.slice(0, 40)) {
      batch.update(doc(db, 'notifications', item.id), { isRead: true });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, 'notifications');
  }
}

// -----------------------------------------------------------------------------
// Admin Management Operations
// -----------------------------------------------------------------------------

export async function fetchAllUsersAdmin(): Promise<UserProfile[]> {
  try {
    const snap = await getDocs(query(collection(db, 'users'), limit(300)));
    return snap.docs.map((d) => d.data() as UserProfile);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'users');
  }
}

export async function fetchEmployeesDirectory(): Promise<EmployeeRecord[]> {
  try {
    const snap = await getDocs(query(collection(db, 'employees'), limit(200)));
    return snap.docs.map((d) => d.data() as EmployeeRecord);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'employees');
  }
}

export async function fetchEmployeeInvites(): Promise<EmployeeInvite[]> {
  try {
    const snap = await getDocs(query(collection(db, 'employee_invites'), limit(100)));
    return snap.docs.map((d) => d.data() as EmployeeInvite);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'employee_invites');
  }
}

export async function fetchSlaPolicies(): Promise<SlaPolicy[]> {
  try {
    const snap = await getDocs(query(collection(db, 'sla_policies'), limit(100)));
    return snap.docs.map((d) => d.data() as SlaPolicy);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'sla_policies');
  }
}

export async function fetchAllRatings(): Promise<RatingRecord[]> {
  try {
    const snap = await getDocs(query(collection(db, 'ratings'), orderBy('createdAt', 'desc'), limit(200)));
    return snap.docs.map((d) => d.data() as RatingRecord);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'ratings');
  }
}

export async function fetchAuditLogs(): Promise<AuditLog[]> {
  try {
    const snap = await getDocs(query(collection(db, 'audit_logs'), orderBy('createdAt', 'desc'), limit(200)));
    return snap.docs.map((d) => d.data() as AuditLog);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'audit_logs');
  }
}

export async function logAdminAudit(actor: UserProfile, action: string, targetType: string, targetId: string, details: string): Promise<void> {
  const id = makeId('aud');
  try {
    await setDoc(doc(db, 'audit_logs', id), {
      id,
      actorUid: actor.uid,
      actorName: (actor.fullName || 'Admin').trim().slice(0, 120),
      actorRole: actor.role,
      action: action.trim().slice(0, 80),
      targetType: targetType.trim().slice(0, 60),
      targetId: targetId.trim().slice(0, 128),
      details: details.trim().slice(0, 800),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `audit_logs/${id}`);
  }
}

export async function saveDepartmentAdmin(actor: UserProfile, dept: Omit<Department, 'createdAt' | 'updatedAt'>, isNew: boolean): Promise<void> {
  try {
    const cleanDept = stripUndefined({
      ...dept,
      code: dept.code.trim().slice(0, 24),
      nameAz: dept.nameAz.trim().slice(0, 120),
      nameEn: dept.nameEn.trim().slice(0, 120),
      nameRu: dept.nameRu.trim().slice(0, 120),
      descriptionAz: dept.descriptionAz ? dept.descriptionAz.trim().slice(0, 500) : undefined,
      descriptionEn: dept.descriptionEn ? dept.descriptionEn.trim().slice(0, 500) : undefined,
      descriptionRu: dept.descriptionRu ? dept.descriptionRu.trim().slice(0, 500) : undefined,
      contactEmail: dept.contactEmail ? dept.contactEmail.trim().slice(0, 200) : undefined,
      contactPhone: dept.contactPhone ? dept.contactPhone.trim().slice(0, 40) : undefined,
      officeLocation: dept.officeLocation ? dept.officeLocation.trim().slice(0, 160) : undefined,
      workingHours: dept.workingHours ? dept.workingHours.trim().slice(0, 120) : undefined,
    });
    const ref = doc(db, 'departments', dept.id);
    if (isNew) {
      await setDoc(ref, { ...cleanDept, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
    } else {
      await updateDoc(ref, { ...cleanDept, updatedAt: serverTimestamp() });
    }
    await logAdminAudit(actor, isNew ? 'CREATE_DEPARTMENT' : 'UPDATE_DEPARTMENT', 'department', dept.id, `${dept.code} - ${dept.nameEn}`);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `departments/${dept.id}`);
  }
}

export async function saveCategoryAdmin(
  actor: UserProfile,
  cat: Omit<Category, 'createdAt' | 'updatedAt'>,
  isNew: boolean,
  validDepartmentIds?: Set<string>
): Promise<void> {
  const normalizedDepartmentId = (cat.departmentId || '').trim().slice(0, 128);
  if (normalizedDepartmentId && validDepartmentIds && !validDepartmentIds.has(normalizedDepartmentId)) {
    throw new Error(`Invalid departmentId "${normalizedDepartmentId}". Select an existing department or leave unmapped.`);
  }
  try {
    const cleanKeywords = normalizeKeywords(cat.keywords)
      .map((kw) => kw.slice(0, 40))
      .filter(Boolean)
      .slice(0, 25);
    const cleanCat = stripUndefined({
      ...cat,
      nameAz: cat.nameAz.trim().slice(0, 120),
      nameEn: cat.nameEn.trim().slice(0, 120),
      nameRu: cat.nameRu.trim().slice(0, 120),
      descriptionAz: cat.descriptionAz ? cat.descriptionAz.trim().slice(0, 500) : undefined,
      descriptionEn: cat.descriptionEn ? cat.descriptionEn.trim().slice(0, 500) : undefined,
      descriptionRu: cat.descriptionRu ? cat.descriptionRu.trim().slice(0, 500) : undefined,
      departmentId: normalizedDepartmentId,
      defaultAssigneeUid: (cat.defaultAssigneeUid || '').trim().slice(0, 128),
      defaultAssigneeName: cat.defaultAssigneeUid ? (cat.defaultAssigneeName || '').trim().slice(0, 120) : '',
      keywords: cleanKeywords,
      slaHours: Math.max(1, Math.min(720, Number(cat.slaHours) || 48)),
      isActive: Boolean(cat.isActive),
    });
    const ref = doc(db, 'categories', cat.id);
    if (isNew) {
      await setDoc(ref, { ...cleanCat, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
    } else {
      await updateDoc(ref, { ...cleanCat, updatedAt: serverTimestamp() });
    }
    await logAdminAudit(actor, isNew ? 'CREATE_CATEGORY' : 'UPDATE_CATEGORY_MAPPING', 'category', cat.id, `${cat.nameEn} -> ${normalizedDepartmentId || 'ADMIN_REVIEW_QUEUE'}`);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `categories/${cat.id}`);
  }
}

export async function saveSlaPolicyAdmin(actor: UserProfile, policy: Omit<SlaPolicy, 'updatedAt'>): Promise<void> {
  try {
    const targetHours = Math.max(1, Math.min(720, Number(policy.targetHours) || 48));
    const warningThresholdPercent = Math.max(10, Math.min(99, Number(policy.warningThresholdPercent) || 75));
    await setDoc(doc(db, 'sla_policies', policy.id), stripUndefined({
      ...policy,
      targetHours,
      warningThresholdPercent,
      description: policy.description ? policy.description.trim().slice(0, 300) : undefined,
      updatedAt: serverTimestamp(),
    }));
    await logAdminAudit(actor, 'UPDATE_SLA_POLICY', 'sla_policy', policy.id, `${policy.priority} -> ${targetHours}h`);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `sla_policies/${policy.id}`);
  }
}

export async function updateUserRoleAndStatusAdmin(params: {
  actor: UserProfile;
  targetUser: UserProfile;
  role: 'student' | 'employee' | 'admin';
  isActive: boolean;
  departmentId?: string;
  departmentName?: string;
  assignedCategories?: string[];
  jobTitle?: string;
}): Promise<void> {
  try {
    const empRef = doc(db, 'employees', params.targetUser.uid);
    const admRef = doc(db, 'admins', params.targetUser.uid);
    const [empSnap, admSnap] = await Promise.all([getDoc(empRef), getDoc(admRef)]);

    const batch = writeBatch(db);
    const resolvedDeptId =
      params.role === 'employee'
        ? (params.departmentId || params.targetUser.departmentId || '').slice(0, 128)
        : '';
    const resolvedAssignedCats =
      params.role === 'employee'
        ? normalizeAssignedCategories(
            params.assignedCategories !== undefined
              ? params.assignedCategories
              : params.targetUser.assignedCategories || (empSnap.exists() ? empSnap.data()?.assignedCategories : [])
          )
        : [];

    batch.update(doc(db, 'users', params.targetUser.uid), {
      role: params.role,
      isActive: params.isActive,
      departmentId: resolvedDeptId,
      assignedCategories: resolvedAssignedCats,
      jobTitle: (params.jobTitle || params.targetUser.jobTitle || '').slice(0, 120),
      updatedAt: serverTimestamp(),
    });

    if (params.role === 'employee' && resolvedDeptId) {
      if (empSnap.exists()) {
        batch.update(empRef, {
          email: params.targetUser.email.slice(0, 200),
          fullName: params.targetUser.fullName.slice(0, 120),
          departmentId: resolvedDeptId,
          departmentName: (params.departmentName || empSnap.data()?.departmentName || '').slice(0, 120),
          assignedCategories: resolvedAssignedCats,
          jobTitle: (params.jobTitle || empSnap.data()?.jobTitle || '').slice(0, 120),
          isActive: params.isActive,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(empRef, {
          uid: params.targetUser.uid,
          email: params.targetUser.email.slice(0, 200),
          fullName: params.targetUser.fullName.slice(0, 120),
          departmentId: resolvedDeptId,
          departmentName: (params.departmentName || '').slice(0, 120),
          assignedCategories: resolvedAssignedCats,
          jobTitle: (params.jobTitle || '').slice(0, 120),
          isActive: params.isActive,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } else if (empSnap.exists()) {
      batch.update(empRef, {
        isActive: false,
        updatedAt: serverTimestamp(),
      });
    }

    if (params.role === 'admin') {
      if (admSnap.exists()) {
        batch.update(admRef, {
          email: params.targetUser.email.slice(0, 200),
          fullName: params.targetUser.fullName.slice(0, 120),
          isActive: params.isActive,
        });
      } else {
        batch.set(admRef, {
          uid: params.targetUser.uid,
          email: params.targetUser.email.slice(0, 200),
          fullName: params.targetUser.fullName.slice(0, 120),
          isActive: params.isActive,
          createdAt: serverTimestamp(),
        });
      }
    } else if (admSnap.exists()) {
      batch.update(admRef, {
        isActive: false,
      });
    }

    await batch.commit();
    await logAdminAudit(
      params.actor,
      'UPDATE_USER_ROLE',
      'user',
      params.targetUser.uid,
      `${params.targetUser.email} -> role=${params.role}, active=${params.isActive}, cats=${resolvedAssignedCats.join(',')}`
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${params.targetUser.uid}`);
  }
}

export async function createEmployeeInviteAdmin(params: {
  actor: UserProfile;
  email: string;
  fullName: string;
  departmentId: string;
  departmentName: string;
  assignedCategories?: string[];
  jobTitle: string;
}): Promise<void> {
  const emailKey = params.email.trim().toLowerCase().slice(0, 200);
  const cleanCats = normalizeAssignedCategories(params.assignedCategories);
  try {
    await setDoc(doc(db, 'employee_invites', emailKey), {
      email: emailKey,
      fullName: params.fullName.trim().slice(0, 120),
      departmentId: params.departmentId.slice(0, 128),
      departmentName: params.departmentName.trim().slice(0, 120),
      assignedCategories: cleanCats,
      jobTitle: params.jobTitle.trim().slice(0, 120),
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logAdminAudit(
      params.actor,
      'INVITE_EMPLOYEE',
      'employee_invite',
      emailKey,
      `Invited ${emailKey} to ${params.departmentName} (categories: ${cleanCats.join(',') || 'dept-default'})`
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `employee_invites/${emailKey}`);
  }
}

export async function syncCategoryAssigneesAdmin(
  actor: UserProfile,
  employees: EmployeeRecord[],
  categories: Category[]
): Promise<{ updated: number }> {
  const activeEmployees = employees.filter((e) => e.isActive);
  const batch = writeBatch(db);
  let updated = 0;

  for (const cat of categories) {
    const matched =
      activeEmployees.find((e) => Array.isArray(e.assignedCategories) && e.assignedCategories.includes(cat.id)) ||
      (cat.departmentId ? activeEmployees.find((e) => e.departmentId === cat.departmentId) : undefined);

    const nextUid = matched ? matched.uid : '';
    const nextName = matched ? matched.fullName.slice(0, 120) : '';
    if ((cat.defaultAssigneeUid || '') !== nextUid || (cat.defaultAssigneeName || '') !== nextName) {
      batch.update(doc(db, 'categories', cat.id), {
        defaultAssigneeUid: nextUid,
        defaultAssigneeName: nextName,
        updatedAt: serverTimestamp(),
      });
      updated += 1;
    }
  }

  if (updated > 0) {
    await batch.commit();
    await logAdminAudit(
      actor,
      'SYNC_CATEGORY_ASSIGNEES',
      'category',
      'all',
      `Synced default responsible assignee for ${updated} categories.`
    );
  }
  return { updated };
}

export async function saveFaqAdmin(
  actor: UserProfile,
  faq: Omit<FaqArticle, 'createdAt' | 'updatedAt'> & { markVerified?: boolean },
  isNew: boolean
): Promise<void> {
  try {
    const status: KnowledgeArticleStatus = faq.status || (faq.isPublished ? 'published' : 'draft');
    const isPublished = status === 'published';
    const rawContent = (faq.content ?? faq.answer ?? '').trim();
    const cleanAnswer = (faq.answer?.trim() || rawContent).slice(0, 4000);
    const cleanContent = rawContent.slice(0, 8000);
    const cleanTitle = faq.title.trim().slice(0, 200);
    const cleanQuestion = (faq.question?.trim() || cleanTitle).slice(0, 400);
    const cleanCategory = (faq.category?.trim() || resolveKbCategoryKey(faq)).slice(0, 120);
    const cleanKeywords = normalizeKeywords(faq.keywords);
    const shouldVerify =
      typeof faq.markVerified === 'boolean'
        ? faq.markVerified
        : Boolean(faq.verifiedBy && String(faq.verifiedBy).trim());

    const basePayload = stripUndefined({
      id: faq.id,
      title: cleanTitle,
      question: cleanQuestion,
      answer: cleanAnswer,
      content: cleanContent,
      category: cleanCategory,
      categoryId: faq.categoryId || 'cat_other',
      keywords: cleanKeywords,
      language: faq.language,
      status,
      entryType: faq.entryType || 'faq',
      requiredDocuments: faq.requiredDocuments ? faq.requiredDocuments.trim().slice(0, 1000) : undefined,
      deadlineNote: faq.deadlineNote ? faq.deadlineNote.trim().slice(0, 500) : undefined,
      departmentId: faq.departmentId || undefined,
      officialSource: faq.officialSource ? faq.officialSource.trim().slice(0, 200) : undefined,
      isPublished,
    });

    const verificationFields: Record<string, any> = shouldVerify
      ? {
          verifiedBy: faq.verifiedBy && String(faq.verifiedBy).trim() ? String(faq.verifiedBy).trim() : actor.uid,
          verifiedAt: faq.verifiedAt || serverTimestamp(),
        }
      : {
          verifiedBy: null,
          verifiedAt: null,
        };

    const ref = doc(db, 'faq_articles', faq.id);
    if (isNew) {
      await setDoc(ref, {
        ...basePayload,
        ...verificationFields,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        ...basePayload,
        ...verificationFields,
        updatedAt: serverTimestamp(),
      });
    }
    await logAdminAudit(actor, isNew ? 'CREATE_KB_ARTICLE' : 'UPDATE_KB_ARTICLE', 'faq_article', faq.id, cleanTitle);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `faq_articles/${faq.id}`);
  }
}

export async function setFaqVerificationAdmin(
  actor: UserProfile,
  faq: FaqArticle,
  verified: boolean
): Promise<void> {
  try {
    await updateDoc(doc(db, 'faq_articles', faq.id), {
      verifiedBy: verified ? actor.uid : null,
      verifiedAt: verified ? serverTimestamp() : null,
      updatedAt: serverTimestamp(),
    });
    await logAdminAudit(
      actor,
      verified ? 'VERIFY_KB_ARTICLE' : 'UNVERIFY_KB_ARTICLE',
      'faq_article',
      faq.id,
      faq.title.slice(0, 200)
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `faq_articles/${faq.id}`);
  }
}

export async function setFaqStatusAdmin(
  actor: UserProfile,
  faq: FaqArticle,
  nextStatus: KnowledgeArticleStatus
): Promise<void> {
  try {
    const isPublished = nextStatus === 'published';
    await updateDoc(doc(db, 'faq_articles', faq.id), {
      status: nextStatus,
      isPublished,
      updatedAt: serverTimestamp(),
    });
    await logAdminAudit(
      actor,
      'UPDATE_KB_STATUS',
      'faq_article',
      faq.id,
      `${faq.title.slice(0, 140)} -> ${nextStatus}`
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `faq_articles/${faq.id}`);
  }
}

export async function seedInitialKnowledgeBaseAdmin(actor: UserProfile, existingFaqs: FaqArticle[]): Promise<number> {
  try {
    const existingIds = new Set(existingFaqs.map((f) => f.id));
    const toCreate = INITIAL_KB_ARTICLES.filter((item) => !existingIds.has(item.id));
    if (toCreate.length === 0) return 0;

    const batch = writeBatch(db);
    for (const item of toCreate) {
      batch.set(
        doc(db, 'faq_articles', item.id),
        stripUndefined({
          id: item.id,
          title: item.title,
          question: item.question,
          answer: item.content.slice(0, 4000),
          content: item.content.slice(0, 8000),
          category: item.category,
          categoryId: item.categoryId,
          keywords: item.keywords,
          language: item.language,
          status: item.status,
          entryType: item.entryType,
          requiredDocuments: item.requiredDocuments,
          deadlineNote: item.deadlineNote,
          departmentId: item.departmentId,
          officialSource: item.officialSource,
          isPublished: item.status === 'published',
          createdBy: actor.uid,
          verifiedBy: actor.uid,
          verifiedAt: serverTimestamp(),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
    }
    await batch.commit();
    await logAdminAudit(
      actor,
      'SEED_KB_CATEGORIES',
      'faq_article',
      'kb_initial_seed',
      `Seeded ${toCreate.length} verified Knowledge Base entries across 10 categories.`
    );
    return toCreate.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'faq_articles/kb_initial_seed');
  }
}

export async function deleteFaqAdmin(actor: UserProfile, faqId: string, faqTitle: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'faq_articles', faqId));
    await logAdminAudit(actor, 'DELETE_FAQ', 'faq_article', faqId, faqTitle.slice(0, 200));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `faq_articles/${faqId}`);
  }
}

export async function saveAnnouncementAdmin(actor: UserProfile, ann: Omit<Announcement, 'createdAt'>): Promise<void> {
  try {
    await setDoc(doc(db, 'announcements', ann.id), {
      ...ann,
      titleAz: ann.titleAz.trim().slice(0, 200),
      titleEn: ann.titleEn.trim().slice(0, 200),
      titleRu: ann.titleRu.trim().slice(0, 200),
      bodyAz: ann.bodyAz.trim().slice(0, 800),
      bodyEn: ann.bodyEn.trim().slice(0, 800),
      bodyRu: ann.bodyRu.trim().slice(0, 800),
      createdAt: serverTimestamp(),
    });
    await logAdminAudit(actor, 'PUBLISH_ANNOUNCEMENT', 'announcement', ann.id, ann.titleEn);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `announcements/${ann.id}`);
  }
}

export async function deleteAnnouncementAdmin(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'announcements', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `announcements/${id}`);
  }
}

export async function fetchResponseTemplates(): Promise<ResponseTemplate[]> {
  try {
    const snap = await getDocs(query(collection(db, 'response_templates'), limit(100)));
    return snap.docs.map((d) => d.data() as ResponseTemplate);
  } catch {
    return [];
  }
}

export async function saveResponseTemplate(
  actor: UserProfile,
  tpl: Omit<ResponseTemplate, 'createdByUid' | 'createdAt' | 'updatedAt'>,
  isNew: boolean
): Promise<void> {
  try {
    const ref = doc(db, 'response_templates', tpl.id);
    const safeTitle = tpl.title.trim().slice(0, 160);
    const safeBody = tpl.body.trim().slice(0, 3000);
    if (isNew) {
      await setDoc(ref, {
        ...tpl,
        title: safeTitle,
        body: safeBody,
        departmentId: tpl.departmentId.slice(0, 128),
        categoryId: (tpl.categoryId || '').slice(0, 128),
        createdByUid: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        title: safeTitle,
        departmentId: tpl.departmentId.slice(0, 128),
        categoryId: (tpl.categoryId || '').slice(0, 128),
        language: tpl.language,
        body: safeBody,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `response_templates/${tpl.id}`);
  }
}

export async function deleteResponseTemplate(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'response_templates', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `response_templates/${id}`);
  }
}

// -----------------------------------------------------------------------------
// Admin Initial University & Demo Data Seeding
// -----------------------------------------------------------------------------

export async function seedInitialCatalogAdmin(actor: UserProfile): Promise<CatalogSeedResult> {
  try {
    // Always inspect live Firestore collections before creating anything
    const [deptSnap, catSnap, slaSnap] = await Promise.all([
      getDocs(query(collection(db, 'departments'), limit(100))),
      getDocs(query(collection(db, 'categories'), limit(150))),
      getDocs(query(collection(db, 'sla_policies'), limit(100))),
    ]);

    const existingDepartments = deptSnap.docs.map((d) => d.data() as Department);
    const existingCategories = catSnap.docs.map((d) => d.data() as Category);
    const existingSlaPolicies = slaSnap.docs.map((d) => d.data() as SlaPolicy);

    const plan = planInitialCatalogSeed(
      existingDepartments,
      existingCategories,
      existingSlaPolicies,
      { createMissingDepartments: true }
    );

    const totalToCreate =
      plan.departmentsToCreate.length +
      plan.categoriesToCreate.length +
      plan.slaPoliciesToCreate.length;

    if (totalToCreate > 0) {
      const batch = writeBatch(db);
      for (const d of plan.departmentsToCreate) {
        batch.set(
          doc(db, 'departments', d.id),
          stripUndefined({ ...d, createdAt: serverTimestamp(), updatedAt: serverTimestamp() })
        );
      }
      for (const c of plan.categoriesToCreate) {
        batch.set(
          doc(db, 'categories', c.id),
          stripUndefined({ ...c, createdAt: serverTimestamp(), updatedAt: serverTimestamp() })
        );
      }
      for (const p of plan.slaPoliciesToCreate) {
        batch.set(
          doc(db, 'sla_policies', p.id),
          stripUndefined({ ...p, updatedAt: serverTimestamp() })
        );
      }
      await batch.commit();
    }

    // Always ensure platform_meta/public_stats exists (even if catalog already existed)
    // without overwriting an existing public_stats document.
    let publicStatsCreated = false;
    try {
      const statsRef = doc(db, 'platform_meta', 'public_stats');
      const statsSnap = await getDoc(statsRef);
      if (!statsSnap.exists()) {
        const activeDeptCount =
          existingDepartments.filter((d) => d.isActive).length +
          plan.departmentsToCreate.filter((d) => d.isActive).length;
        let totalRequests = 0;
        let resolvedRequests = 0;
        try {
          const [totalCountSnap, resolvedCountSnap] = await Promise.all([
            getCountFromServer(collection(db, 'tickets')),
            getCountFromServer(query(collection(db, 'tickets'), where('status', '==', 'resolved'))),
          ]);
          totalRequests = totalCountSnap.data().count;
          resolvedRequests = resolvedCountSnap.data().count;
        } catch {
          // Safe fallback to 0 if count aggregation is unavailable
        }
        await setDoc(statsRef, {
          totalRequests,
          resolvedRequests,
          activeDepartments: activeDeptCount,
          isDemoSeeded: false,
          updatedAt: serverTimestamp(),
        });
        publicStatsCreated = true;
      }
    } catch {
      // Non-blocking stats initialization
    }

    if (totalToCreate > 0 || publicStatsCreated) {
      await logAdminAudit(
        actor,
        totalToCreate > 0 ? 'SEED_INITIAL_CATALOG' : 'INITIALIZE_PUBLIC_STATS',
        'platform',
        totalToCreate > 0 ? 'initial_catalog' : 'public_stats',
        `Added ${plan.departmentsToCreate.length} departments, ${plan.categoriesToCreate.length} categories, ${plan.slaPoliciesToCreate.length} SLA policies${publicStatsCreated ? ', initialized platform_meta/public_stats' : ''} (skipped ${plan.skippedDepartments} depts, ${plan.skippedCategories} cats, ${plan.skippedSlaPolicies} SLA)`
      );
    }

    return {
      departmentsCreated: plan.departmentsToCreate.length,
      categoriesCreated: plan.categoriesToCreate.length,
      slaPoliciesCreated: plan.slaPoliciesToCreate.length,
      skippedDepartments: plan.skippedDepartments,
      skippedCategories: plan.skippedCategories,
      skippedSlaPolicies: plan.skippedSlaPolicies,
      inactiveExistingCategories: plan.inactiveExistingCategories,
      publicStatsCreated,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'categories/initial_catalog');
  }
}

export async function seedUniversityDemoDataset(admin: UserProfile): Promise<void> {
  const [deptSnap, catSnap, slaSnap] = await Promise.all([
    getDocs(query(collection(db, 'departments'), limit(100))),
    getDocs(query(collection(db, 'categories'), limit(150))),
    getDocs(query(collection(db, 'sla_policies'), limit(100))),
  ]);
  const existingDepartments = deptSnap.docs.map((d) => d.data() as Department);
  const existingCategories = catSnap.docs.map((d) => d.data() as Category);
  const existingSlaPolicies = slaSnap.docs.map((d) => d.data() as SlaPolicy);
  const catalogPlan = planInitialCatalogSeed(
    existingDepartments,
    existingCategories,
    existingSlaPolicies,
    { createMissingDepartments: true }
  );
  const activeDeptCount =
    existingDepartments.filter((d) => d.isActive).length +
    catalogPlan.departmentsToCreate.filter((d) => d.isActive).length;

  const faqs: Array<Omit<FaqArticle, 'createdAt' | 'updatedAt'>> = [
    {
      id: 'faq_az_1',
      title: 'Təhsil haqqı ödənişinin sistemdə təsdiqlənməsi',
      question: 'Təhsil haqqını ödədikdən sonra ödəniş qəbzi portalda nə vaxt əks olunur?',
      answer: 'Bank və ya onlayn ödənişdən sonra məlumatların maliyyə sistemində sinxronizasiyası adətən 1–2 iş günü ərzində baş verir. Əgər 48 saatdan sonra ödəniş görünmürsə, qəbzi PDF və ya şəkil formatında əlavə edərək Maliyyə Şöbəsinə müraciət göndərin.',
      categoryId: 'cat_tuition',
      departmentId: 'dept_finance',
      language: 'az',
      entryType: 'procedure',
      requiredDocuments: 'Ödəniş qəbzi (PDF/JPG) və tələbə ID nömrəsi',
      deadlineNote: 'Semestr qeydiyyatı bağlanmazdan ən azı 2 iş günü əvvəl',
      officialSource: 'BDU Maliyyə Şöbəsi reqlamenti',
      isPublished: true,
    },
    {
      id: 'faq_az_2',
      title: 'Təhsil haqqında arayış və transkript sifarişi',
      question: 'Təhsil aldığım haqqında rəsmi arayış və ya akademik transkripti necə əldə edə bilərəm?',
      answer: 'BduFlow kabinetindən "Rəsmi sənədlər və arayışlar" kateqoriyasını seçərək sorğu göndərin. Sorğuda arayışın hansı quruma təqdim ediləcəyini və dilini (Azərbaycan / İngilis) qeyd etməyiniz xahiş olunur.',
      categoryId: 'cat_documents',
      departmentId: 'dept_records',
      language: 'az',
      entryType: 'document_guide',
      requiredDocuments: 'Şəxsiyyət vəsiqəsi məlumatı, təqdim olunacaq qurumun adı',
      deadlineNote: 'Standart icra müddəti: 48 saat',
      officialSource: 'BDU Qeydiyyat və Arxiv Şöbəsi',
      isPublished: true,
    },
    {
      id: 'faq_az_3',
      title: 'İmtahan nəticəsinə apelyasiya müraciəti',
      question: 'İmtahan nəticəm ilə razılaşmadıqda apelyasiya sorğusunu hara göndərməliyəm?',
      answer: '"İmtahan nəticələri və apelyasiya" kateqoriyası vasitəsilə müraciət yaradın. Fənnin adını, imtahan tarixini və əsaslandırmanı qeyd edin; sorğunuz avtomatik olaraq İmtahan Şöbəsinə yönləndiriləcək.',
      categoryId: 'cat_exam',
      departmentId: 'dept_exam',
      language: 'az',
      entryType: 'deadline',
      requiredDocuments: 'Fənn adı, imtahan tarixi və əsaslandırılmış izahat',
      deadlineNote: 'Nəticələr elan edildikdən sonra 24 saat ərzində',
      officialSource: 'BDU İmtahan Şöbəsi Qaydaları',
      isPublished: true,
    },
    {
      id: 'faq_az_4',
      title: 'İtirilmiş tələbə biletinin bərpası',
      question: 'Tələbə biletimi itirdikdə yenisini almaq üçün nə etməliyəm?',
      answer: '"Tələbə bileti məsələləri" kateqoriyası ilə müraciət göndərib şəxsiyyət vəsiqənizin surətini əlavə edin. Tələbə Xidmətləri yeni kartın hazırlanma tarixini bilet yazışmasında bildirəcək.',
      categoryId: 'cat_student_card',
      departmentId: 'dept_student_services',
      language: 'az',
      entryType: 'document_guide',
      requiredDocuments: 'Şəxsiyyət vəsiqəsinin surəti və 3x4 foto',
      officialSource: 'Tələbə Xidmətləri Mərkəzi',
      isPublished: true,
    },
    {
      id: 'faq_az_5',
      title: 'Tələbə portalı və Wi-Fi şifrəsinin bərpası',
      question: 'Universitet Wi-Fi şəbəkəsinə və ya tələbə portalına giriş şifrəmi unutmuşamsa necə bərpa edim?',
      answer: '"Texniki problemlər" kateqoriyasını seçərək tələbə ID nömrənizi qeyd edin. İT Departamenti giriş məlumatlarınızın bərpası üzrə təlimatı sizə göndərəcək.',
      categoryId: 'cat_technical',
      departmentId: 'dept_it',
      language: 'az',
      entryType: 'faq',
      officialSource: 'BDU İT Departamenti',
      isPublished: true,
    },
    {
      id: 'faq_en_1',
      title: 'Requesting an Official Enrollment Certificate',
      question: 'How do I request an official enrollment verification or academic transcript?',
      answer: 'Submit a request under the "Official documents" category specifying the target institution and required language. Records Department processes verified requests according to the configured SLA.',
      categoryId: 'cat_documents',
      departmentId: 'dept_records',
      language: 'en',
      entryType: 'document_guide',
      requiredDocuments: 'Student ID and target institution details',
      deadlineNote: 'Standard SLA: 48 hours',
      officialSource: 'BSU Records Department',
      isPublished: true,
    },
    {
      id: 'faq_ru_1',
      title: 'Получение официальной справки об обучении',
      question: 'Как заказать официальную справку с места учебы или академический транскрипт?',
      answer: 'Создайте обращение в категории «Официальные документы и справки», указав язык документа и место предъявления. Отдел документации рассмотрит заявку в установленный срок SLA.',
      categoryId: 'cat_documents',
      departmentId: 'dept_records',
      language: 'ru',
      entryType: 'document_guide',
      requiredDocuments: 'Номер студенческого билета и место предъявления',
      deadlineNote: 'Стандартный срок: 48 часов',
      officialSource: 'Отдел документации БГУ',
      isPublished: true,
    },
  ];

  const batch = writeBatch(db);
  for (const d of catalogPlan.departmentsToCreate) {
    batch.set(doc(db, 'departments', d.id), stripUndefined({ ...d, createdAt: serverTimestamp(), updatedAt: serverTimestamp() }));
  }
  for (const c of catalogPlan.categoriesToCreate) {
    batch.set(doc(db, 'categories', c.id), stripUndefined({ ...c, createdAt: serverTimestamp(), updatedAt: serverTimestamp() }));
  }
  for (const p of catalogPlan.slaPoliciesToCreate) {
    batch.set(doc(db, 'sla_policies', p.id), stripUndefined({ ...p, updatedAt: serverTimestamp() }));
  }
  for (const f of faqs) {
    const kbStatus = getKbArticleStatus(f);
    batch.set(doc(db, 'faq_articles', f.id), {
      ...f,
      content: f.content || f.answer,
      category: f.category || resolveKbCategoryKey(f),
      keywords: f.keywords || [],
      status: kbStatus,
      isPublished: kbStatus === 'published',
      createdBy: admin.uid,
      verifiedBy: admin.uid,
      verifiedAt: serverTimestamp(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  batch.set(doc(db, 'announcements', 'ann_welcome'), {
    id: 'ann_welcome',
    titleAz: 'BduFlow rəqəmsal müraciət platforması istifadəyə verildi',
    titleEn: 'BduFlow digital student request portal is live',
    titleRu: 'Запущена цифровая платформа обращений BduFlow',
    bodyAz: 'Bütün fakültə tələbələri təhsil haqqı, arayış, imtahan və yataqxana müraciətlərini onlayn şəkildə izləyə bilərlər.',
    bodyEn: 'Students across all faculties can now submit and track tuition, transcript, exam, and dormitory requests online.',
    bodyRu: 'Студенты всех факультетов теперь могут подавать и отслеживать обращения онлайн.',
    targetRole: 'all',
    severity: 'info',
    isActive: true,
    createdAt: serverTimestamp(),
  });

  // 4 clearly labeled [DEMO] sample tickets covering diverse statuses & SLA states
  const nowMs = Date.now();
  const demoTickets: Array<{
    id: string;
    ticketNumber: string;
    title: string;
    description: string;
    categoryId: string;
    categoryName: string;
    departmentId: string;
    departmentName: string;
    priority: PriorityLevel;
    status: TicketStatus;
    slaHours: number;
    deadlineOffsetHours: number;
    ratingScore: number | null;
  }> = [
    {
      id: 'demo_tkt_1',
      ticketNumber: 'STU-2026-000101',
      title: '[DEMO] Payız semestri təhsil haqqı qəbzinin yoxlanılması',
      description: '[DEMO] Bank köçürməsi ilə ödəniş edilmişdir, lakin şəxsi kabinetdə balans yenilənməyib.',
      categoryId: 'cat_tuition',
      categoryName: 'Təhsil haqqı və ödəniş məsələləri',
      departmentId: 'dept_finance',
      departmentName: 'Finance Department',
      priority: 'high',
      status: 'in_progress',
      slaHours: 24,
      deadlineOffsetHours: 14,
      ratingScore: null,
    },
    {
      id: 'demo_tkt_2',
      ticketNumber: 'STU-2026-000102',
      title: '[DEMO] Xarici təqaüd proqramı üçün ingilis dilində transkript',
      description: '[DEMO] Erasmus+ müraciəti üçün rəsmi möhürlü akademik transkript tələb olunur.',
      categoryId: 'cat_documents',
      categoryName: 'Rəsmi sənədlər və arayışlar',
      departmentId: 'dept_records',
      departmentName: 'Records Department',
      priority: 'normal',
      status: 'resolved',
      slaHours: 48,
      deadlineOffsetHours: 24,
      ratingScore: 5,
    },
    {
      id: 'demo_tkt_3',
      ticketNumber: 'STU-2026-000103',
      title: '[DEMO] Tələbə portalında Wi-Fi və korporativ e-poçt xətası',
      description: '[DEMO] Şifrə yenilənməsindən sonra eduroam şəbəkəsinə qoşulmaq mümkün deyil.',
      categoryId: 'cat_technical',
      categoryName: 'Texniki problemlər',
      departmentId: 'dept_it',
      departmentName: 'IT Department',
      priority: 'urgent',
      status: 'additional_info_required',
      slaHours: 12,
      deadlineOffsetHours: -3, // intentionally overdue DEMO case for SLA monitoring demonstration
      ratingScore: null,
    },
    {
      id: 'demo_tkt_4',
      ticketNumber: 'STU-2026-000104',
      title: '[DEMO] Akademik təqaüd siyahısında adın yoxlanılması',
      description: '[DEMO] Orta bal 91.5 olduğu halda təqaüd siyahısında məlumat görünmür.',
      categoryId: 'cat_scholarship',
      categoryName: 'Təqaüd məsələləri',
      departmentId: 'dept_scholarship',
      departmentName: 'Scholarship Department',
      priority: 'normal',
      status: 'submitted',
      slaHours: 48,
      deadlineOffsetHours: 36,
      ratingScore: null,
    },
  ];

  for (const dt of demoTickets) {
    batch.set(doc(db, 'tickets', dt.id), {
      id: dt.id,
      ticketNumber: dt.ticketNumber,
      studentUid: admin.uid,
      studentName: '[DEMO] Aysel Məmmədova',
      studentEmail: admin.email,
      studentNumber: 'DEMO-2026-441',
      studentFaculty: 'Applied Mathematics and Cybernetics',
      contactPhone: '+994 50 000 00 00',
      isConfidential: false,
      title: dt.title,
      description: dt.description,
      categoryId: dt.categoryId,
      categoryName: dt.categoryName,
      departmentId: dt.departmentId,
      departmentName: dt.departmentName,
      assignedEmployeeUid: '',
      assignedEmployeeName: '',
      urgency: dt.priority,
      priority: dt.priority,
      status: dt.status,
      slaTargetHours: dt.slaHours,
      slaDeadlineAt: Timestamp.fromMillis(nowMs + dt.deadlineOffsetHours * 3600 * 1000),
      resolvedAt: dt.status === 'resolved' ? serverTimestamp() : null,
      ratingScore: dt.ratingScore,
      ratingComment: dt.ratingScore ? '[DEMO] Sürətli və aydın xidmət üçün təşəkkürlər!' : null,
      ratedAt: dt.ratingScore ? serverTimestamp() : null,
      aiSuggestedCategoryId: dt.categoryId,
      autoRouted: dt.id !== 'demo_tkt_4',
      needsHumanReview: dt.id === 'demo_tkt_4' || dt.id === 'demo_tkt_3',
      aiConfidence: dt.id === 'demo_tkt_1' ? 84 : dt.id === 'demo_tkt_2' ? 91 : dt.id === 'demo_tkt_3' ? 76 : 58,
      detectedKeywords:
        dt.id === 'demo_tkt_1'
          ? ['təhsil haqqı', 'ödəniş', 'qəbz']
          : dt.id === 'demo_tkt_2'
          ? ['transkript', 'rəsmi']
          : dt.id === 'demo_tkt_3'
          ? ['wi-fi', 'eduroam', 'şifrə']
          : ['təqaüd', 'siyahı'],
      routingReason:
        dt.id === 'demo_tkt_4'
          ? 'Orta göstərici və təqaüd siyahısı üzrə əlavə yoxlama tövsiyə olunur.'
          : 'Kateqoriya və açar sözlərə əsasən avtomatik yönləndirilib.',
      isDemo: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'conversations', dt.id), {
      id: dt.id,
      ticketId: dt.id,
      ticketNumber: dt.ticketNumber,
      ticketTitle: dt.title,
      ticketStatus: dt.status,
      studentUid: admin.uid,
      studentName: '[DEMO] Aysel Məmmədova',
      departmentId: dt.departmentId,
      departmentName: dt.departmentName,
      assignedEmployeeUid: '',
      assignedEmployeeName: '',
      lastMessageText: dt.description.slice(0, 160),
      lastSenderUid: admin.uid,
      lastSenderName: '[DEMO] Aysel Məmmədova',
      lastSenderRole: 'student',
      lastMessageAt: serverTimestamp(),
      unreadForStudent: dt.id === 'demo_tkt_3' ? 1 : 0,
      unreadForStaff: dt.id === 'demo_tkt_4' ? 1 : 0,
      studentLastReadAt: dt.id === 'demo_tkt_3' ? null : serverTimestamp(),
      staffLastReadAt: dt.id === 'demo_tkt_4' ? null : serverTimestamp(),
      isActive: dt.status !== 'resolved' && dt.status !== 'rejected',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (dt.ratingScore) {
      batch.set(doc(db, 'ratings', dt.id), {
        id: dt.id,
        ticketId: dt.id,
        ticketNumber: dt.ticketNumber,
        studentUid: admin.uid,
        departmentId: dt.departmentId,
        departmentName: dt.departmentName,
        score: dt.ratingScore,
        comment: '[DEMO] Sürətli və aydın xidmət üçün təşəkkürlər!',
        createdAt: serverTimestamp(),
      });
    }
  }

  batch.set(doc(db, 'tickets', 'demo_tkt_1', 'messages', 'demo_msg_1'), {
    id: 'demo_msg_1',
    ticketId: 'demo_tkt_1',
    senderUid: admin.uid,
    senderName: 'Maliyyə Şöbəsi',
    senderRole: 'employee',
    messageType: 'employee_response',
    body: '[DEMO] Salam! Ödəniş qəbziniz yoxlanılır, bank təsdiqi alındıqdan sonra balans yenilənəcək.',
    isInternal: false,
    createdAt: serverTimestamp(),
  });

  batch.set(doc(db, 'tickets', 'demo_tkt_3', 'messages', 'demo_msg_2'), {
    id: 'demo_msg_2',
    ticketId: 'demo_tkt_3',
    senderUid: admin.uid,
    senderName: 'İT Departamenti',
    senderRole: 'employee',
    messageType: 'info_request',
    body: '[DEMO] Zəhmət olmasa tələbə portalına daxil olarkən qarşılaşdığınız xəta kodunu yazın.',
    isInternal: false,
    createdAt: serverTimestamp(),
  });

  const starterTemplates = [
    {
      id: 'tpl_doc_ready',
      title: 'Arayış və ya transkript hazırlanır',
      departmentId: 'dept_records',
      categoryId: 'cat_documents',
      language: 'az',
      body: 'Salam, müraciətiniz qəbul edilmişdir. Sifariş etdiyiniz rəsmi sənəd hazırlanır və qeyd olunan SLA müddəti ərzində təqdim olunacaq.',
      createdByUid: admin.uid,
    },
    {
      id: 'tpl_fin_receipt',
      title: 'Ödəniş qəbzi yoxlanışı',
      departmentId: 'dept_finance',
      categoryId: 'cat_tuition',
      language: 'az',
      body: 'Salam, təqdim etdiyiniz ödəniş qəbzi Maliyyə Şöbəsi tərəfindən yoxlanılır. Bank əməliyyatının təsdiqindən sonra sistem balansı yenilənəcək.',
      createdByUid: admin.uid,
    },
    {
      id: 'tpl_it_reset',
      title: 'Portal və Wi-Fi giriş bərpası',
      departmentId: 'dept_it',
      categoryId: 'cat_technical',
      language: 'az',
      body: 'Salam, tələbə hesabınızın giriş məlumatları yeniləndi. Zəhmət olmasa tələbə portalına yeni müvəqqəti şifrə ilə daxil olub parolu dəyişin.',
      createdByUid: admin.uid,
    },
  ];
  for (const tpl of starterTemplates) {
    batch.set(doc(db, 'response_templates', tpl.id), {
      ...tpl,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  const [existingStatsSnap, existingSettingsSnap] = await Promise.all([
    getDoc(doc(db, 'platform_meta', 'public_stats')).catch(() => null),
    getDoc(doc(db, 'platform_meta', 'settings')).catch(() => null),
  ]);
  const existingStats = existingStatsSnap?.exists() ? (existingStatsSnap.data() as PublicStats) : null;

  batch.set(doc(db, 'platform_meta', 'public_stats'), {
    totalRequests: Math.max(4, existingStats?.totalRequests || 0),
    resolvedRequests: Math.max(1, existingStats?.resolvedRequests || 0),
    activeDepartments: activeDeptCount,
    isDemoSeeded: true,
    updatedAt: serverTimestamp(),
  });

  if (!existingSettingsSnap?.exists()) {
    batch.set(doc(db, 'platform_meta', 'settings'), {
      id: 'settings',
      autoRouteConfidenceThreshold: 65,
      defaultSlaHours: 48,
      enableDuplicateDetection: true,
      enableAiDrafts: true,
      updatedAt: serverTimestamp(),
    });
  }

  await batch.commit();
  await logAdminAudit(admin, 'SEED_DEMO_DATASET', 'platform', 'demo_init', 'Initialized 9 departments, 9 categories, SLA policies, FAQs, response templates, conversations, settings, and 4 DEMO tickets');
}
