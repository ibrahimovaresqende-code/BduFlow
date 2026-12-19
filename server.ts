import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import multer from 'multer';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI } from '@google/genai';
import { initializeApp as initializeAdminApp, getApps as getAdminApps, getApp as getAdminApp } from 'firebase-admin/app';
import { getAuth as getAdminAuth } from 'firebase-admin/auth';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const UPLOAD_DIR = path.resolve(process.cwd(), 'uploads');
const UPLOAD_INDEX_FILE = path.join(UPLOAD_DIR, '_index.json');

if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

interface StoredFileMeta {
  fileId: string;
  ticketId: string;
  uploaderUid: string;
  originalName: string;
  storedFileName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
}

function readUploadIndex(): Record<string, StoredFileMeta> {
  try {
    if (!fs.existsSync(UPLOAD_INDEX_FILE)) return {};
    const raw = fs.readFileSync(UPLOAD_INDEX_FILE, 'utf-8');
    return JSON.parse(raw) as Record<string, StoredFileMeta>;
  } catch {
    return {};
  }
}

function writeUploadIndex(index: Record<string, StoredFileMeta>): void {
  const tmpFile = `${UPLOAD_INDEX_FILE}.${process.pid}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(index, null, 2), 'utf-8');
  fs.renameSync(tmpFile, UPLOAD_INDEX_FILE);
}

// Initialize Firebase Admin for verifyIdToken only (requires no IAM role)
let firebaseProjectId = '';
let firebaseDatabaseId = '(default)';
try {
  const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  if (fs.existsSync(cfgPath)) {
    const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf-8')) as {
      projectId?: string;
      firestoreDatabaseId?: string;
    };
    if (cfg.projectId && cfg.projectId !== 'remixed-project-id') {
      firebaseProjectId = cfg.projectId;
    }
    if (cfg.firestoreDatabaseId) {
      firebaseDatabaseId = cfg.firestoreDatabaseId;
    }
  }
} catch {
  firebaseProjectId = '';
}

if (firebaseProjectId) {
  if (!getAdminApps().length) {
    initializeAdminApp({ projectId: firebaseProjectId });
  } else {
    getAdminApp();
  }
}

interface AuthenticatedRequest extends Request {
  authUser?: {
    uid: string;
    email?: string;
    emailVerified?: boolean;
    idToken?: string;
  };
}

async function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  const token = header.slice(7).trim();
  if (!token || !firebaseProjectId) {
    res.status(401).json({ error: 'Invalid authentication configuration' });
    return;
  }
  try {
    const decoded = await getAdminAuth().verifyIdToken(token);
    if (decoded.email_verified !== true) {
      res.status(403).json({ error: 'Verified university email required' });
      return;
    }
    req.authUser = {
      uid: decoded.uid,
      email: decoded.email,
      emailVerified: decoded.email_verified,
      idToken: token,
    };
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired session token' });
  }
}

async function verifyTicketReadAccessWithUserToken(ticketId: string, idToken: string): Promise<boolean> {
  if (!firebaseProjectId || !ticketId || !idToken) return false;
  if (!/^[a-zA-Z0-9_\-]{1,128}$/.test(ticketId)) return false;
  try {
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      firebaseProjectId
    )}/databases/${encodeURIComponent(firebaseDatabaseId)}/documents/tickets/${encodeURIComponent(ticketId)}`;
    const resp = await fetch(url, {
      method: 'GET',
      headers: { Authorization: `Bearer ${idToken}` },
    });
    return resp.ok;
  } catch {
    return false;
  }
}

async function verifyTicketAttachmentMembershipWithUserToken(
  ticketId: string,
  fileId: string,
  idToken: string
): Promise<boolean> {
  if (!(await verifyTicketReadAccessWithUserToken(ticketId, idToken))) return false;
  try {
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      firebaseProjectId
    )}/databases/${encodeURIComponent(firebaseDatabaseId)}/documents/tickets/${encodeURIComponent(
      ticketId
    )}/attachments?pageSize=100`;
    const resp = await fetch(url, {
      method: 'GET',
      headers: { Authorization: `Bearer ${idToken}` },
    });
    if (!resp.ok) return false;
    const data = (await resp.json()) as {
      documents?: Array<{ fields?: { fileId?: { stringValue?: string } } }>;
    };
    return Boolean(data.documents?.some((docItem) => docItem.fields?.fileId?.stringValue === fileId));
  } catch {
    return false;
  }
}

async function getCallerRoleWithUserToken(
  authUser: NonNullable<AuthenticatedRequest['authUser']>
): Promise<'admin' | 'employee' | 'student'> {
  if (!firebaseProjectId || !authUser.idToken) return 'student';
  if (
    authUser.email?.toLowerCase() === 'ibrahimovaresqende@gmail.com' &&
    authUser.emailVerified === true
  ) {
    return 'admin';
  }
  const baseUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    firebaseProjectId
  )}/databases/${encodeURIComponent(firebaseDatabaseId)}/documents`;

  try {
    const adminRes = await fetch(`${baseUrl}/admins/${encodeURIComponent(authUser.uid)}`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${authUser.idToken}` },
    });
    if (adminRes.ok) {
      const adminDoc = (await adminRes.json()) as { fields?: { isActive?: { booleanValue?: boolean } } };
      if (adminDoc.fields?.isActive?.booleanValue === true) {
        return 'admin';
      }
    }
  } catch {
    // Continue to employee check
  }

  try {
    const empRes = await fetch(`${baseUrl}/employees/${encodeURIComponent(authUser.uid)}`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${authUser.idToken}` },
    });
    if (empRes.ok) {
      const empDoc = (await empRes.json()) as { fields?: { isActive?: { booleanValue?: boolean } } };
      if (empDoc.fields?.isActive?.booleanValue === true) {
        return 'employee';
      }
    }
  } catch {
    // Default to student
  }

  return 'student';
}

// Initialize Gemini client strictly on server
const GEMINI_MODEL = 'gemini-helium';
const geminiApiKey = process.env.GEMINI_API_KEY?.trim();
const aiClient = geminiApiKey && geminiApiKey !== 'MY_GEMINI_API_KEY'
  ? new GoogleGenAI({
      apiKey: geminiApiKey,
      httpOptions: {
        timeout: 20000,
        headers: { 'User-Agent': 'aistudio-build' },
      },
    })
  : null;

let geminiApiRequestCount = 0;
const AI_CACHE_TTL_MS = 5 * 60 * 1000;
const AI_CACHE_MAX_ENTRIES = 200;
const aiResponseCache = new Map<string, { expiresAt: number; payload: Record<string, unknown> }>();

function buildAiCacheKey(endpoint: string, parts: unknown[]): string {
  return crypto
    .createHash('sha256')
    .update(JSON.stringify({ endpoint, model: GEMINI_MODEL, parts }))
    .digest('hex');
}

function getCachedAiResponse(key: string): Record<string, unknown> | null {
  const hit = aiResponseCache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    aiResponseCache.delete(key);
    return null;
  }
  return hit.payload;
}

function setCachedAiResponse(key: string, payload: Record<string, unknown>): void {
  if (aiResponseCache.size >= AI_CACHE_MAX_ENTRIES) {
    const oldestKey = aiResponseCache.keys().next().value;
    if (oldestKey) aiResponseCache.delete(oldestKey);
  }
  aiResponseCache.set(key, { expiresAt: Date.now() + AI_CACHE_TTL_MS, payload });
}

function isDailyQuotaExhausted(msgLower: string): boolean {
  return (
    msgLower.includes('per day') ||
    msgLower.includes('daily limit') ||
    /retry in \d+h/.test(msgLower)
  );
}

function extractRetryDelayMs(msgLower: string, attempt: number): number {
  const secMatch = msgLower.match(/retry in (\d+(?:\.\d+)?)s/);
  if (secMatch) {
    const parsedMs = Math.ceil(Number(secMatch[1]) * 1000);
    if (Number.isFinite(parsedMs) && parsedMs > 0) {
      return Math.min(4000, Math.max(800, parsedMs));
    }
  }
  // Exponential backoff: 1000ms (attempt 0 -> 1), 2500ms (attempt 1 -> 2)
  return Math.min(4000, 1000 * Math.pow(2.5, attempt));
}

let dailyQuotaCooldownUntil = 0;

interface InternalEndpointUsage {
  endpoint: string;
  totalRequests: number;
  liveGeminiCalls: number;
  cacheHits: number;
  rateLimitErrors: number;
  otherErrors: number;
  lastCalledAt: string | null;
}

interface InternalRecentEvent {
  timestamp: string;
  endpoint: string;
  outcome: 'success' | 'cache_hit' | 'rate_limit' | 'error';
  durationMs: number;
  note?: string;
}

const aiUsageState = {
  date: new Date().toISOString().slice(0, 10),
  totalRequests: 0,
  liveGeminiCalls: 0,
  successCount: 0,
  cacheHits: 0,
  rateLimitErrors: 0,
  dailyQuotaHits: 0,
  temporaryRateLimitHits: 0,
  otherErrors: 0,
  lastErrorMessage: null as string | null,
  lastErrorAt: null as string | null,
  byEndpoint: new Map<string, InternalEndpointUsage>(),
  recentEvents: [] as InternalRecentEvent[],
};

function ensureCurrentUsageDay(): void {
  const today = new Date().toISOString().slice(0, 10);
  if (aiUsageState.date !== today) {
    aiUsageState.date = today;
    aiUsageState.totalRequests = 0;
    aiUsageState.liveGeminiCalls = 0;
    aiUsageState.successCount = 0;
    aiUsageState.cacheHits = 0;
    aiUsageState.rateLimitErrors = 0;
    aiUsageState.dailyQuotaHits = 0;
    aiUsageState.temporaryRateLimitHits = 0;
    aiUsageState.otherErrors = 0;
    aiUsageState.lastErrorMessage = null;
    aiUsageState.lastErrorAt = null;
    aiUsageState.byEndpoint.clear();
    aiUsageState.recentEvents = [];
  }
}

function recordAiUsage(
  endpoint: string,
  outcome: 'success' | 'cache_hit' | 'rate_limit' | 'error',
  durationMs: number,
  options?: { attemptsUsed?: number; isDailyQuota?: boolean; note?: string }
): void {
  ensureCurrentUsageDay();
  const nowIso = new Date().toISOString();
  const attemptsUsed = typeof options?.attemptsUsed === 'number' ? Math.max(0, options.attemptsUsed) : outcome === 'cache_hit' ? 0 : 1;

  aiUsageState.totalRequests += 1;
  aiUsageState.liveGeminiCalls += attemptsUsed;

  let ep = aiUsageState.byEndpoint.get(endpoint);
  if (!ep) {
    ep = {
      endpoint,
      totalRequests: 0,
      liveGeminiCalls: 0,
      cacheHits: 0,
      rateLimitErrors: 0,
      otherErrors: 0,
      lastCalledAt: null,
    };
    aiUsageState.byEndpoint.set(endpoint, ep);
  }
  ep.totalRequests += 1;
  ep.liveGeminiCalls += attemptsUsed;
  ep.lastCalledAt = nowIso;

  if (outcome === 'cache_hit') {
    aiUsageState.cacheHits += 1;
    ep.cacheHits += 1;
  } else if (outcome === 'success') {
    aiUsageState.successCount += 1;
  } else if (outcome === 'rate_limit') {
    aiUsageState.rateLimitErrors += 1;
    ep.rateLimitErrors += 1;
    if (options?.isDailyQuota) {
      aiUsageState.dailyQuotaHits += 1;
    } else {
      aiUsageState.temporaryRateLimitHits += 1;
    }
    aiUsageState.lastErrorMessage = (options?.note || '429 Rate limit exceeded').slice(0, 220);
    aiUsageState.lastErrorAt = nowIso;
  } else {
    aiUsageState.otherErrors += 1;
    ep.otherErrors += 1;
    aiUsageState.lastErrorMessage = (options?.note || 'AI request failed').slice(0, 220);
    aiUsageState.lastErrorAt = nowIso;
  }

  aiUsageState.recentEvents.unshift({
    timestamp: nowIso,
    endpoint,
    outcome,
    durationMs: Math.max(0, Math.round(durationMs)),
    ...(options?.note ? { note: options.note.slice(0, 140) } : {}),
  });
  if (aiUsageState.recentEvents.length > 15) {
    aiUsageState.recentEvents.length = 15;
  }
}

async function withGeminiRetry<T>(
  endpoint: string,
  fn: () => Promise<T>,
  maxRetries = 2,
  timeoutMs = 15000
): Promise<T> {
  if (Date.now() < dailyQuotaCooldownUntil) {
    const cooldownErr = new Error(`429 Rate limit exceeded for model ${GEMINI_MODEL} (daily quota cooldown)`);
    (cooldownErr as { status?: number }).status = 429;
    recordAiUsage(endpoint, 'rate_limit', 0, {
      attemptsUsed: 0,
      isDailyQuota: true,
      note: 'Cooldown active (blocked duplicate 429 request)',
    });
    console.warn(
      `[Gemini API] COOLDOWN_ACTIVE endpoint=${endpoint} model=${GEMINI_MODEL} status=429`
    );
    throw cooldownErr;
  }

  let lastError: unknown;
  const reqId = ++geminiApiRequestCount;
  const startedAt = Date.now();
  let attemptsUsed = 0;

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    attemptsUsed += 1;
    try {
      const result = await Promise.race([
        fn(),
        new Promise<T>((_resolve, reject) =>
          setTimeout(() => reject(new Error('Gemini API request timed out')), timeoutMs)
        ),
      ]);
      dailyQuotaCooldownUntil = 0;
      const elapsed = Date.now() - startedAt;
      recordAiUsage(endpoint, 'success', elapsed, { attemptsUsed });
      console.info(
        `[Gemini API] #${reqId} endpoint=${endpoint} model=${GEMINI_MODEL} status=200 attempt=${attempt + 1} durationMs=${elapsed}`
      );
      return result;
    } catch (err) {
      lastError = err;
      const status = (err as { status?: number })?.status;
      const msg = err instanceof Error ? err.message : String(err);
      const msgLower = msg.toLowerCase();

      const isDailyQuota = isDailyQuotaExhausted(msgLower);
      const isTemporaryRateLimit =
        !isDailyQuota &&
        (status === 429 ||
          msgLower.includes('429') ||
          msgLower.includes('rate limit') ||
          msgLower.includes('too_many_requests') ||
          msgLower.includes('resource exhausted'));
      const isTransientInfra =
        status === 503 ||
        status === 502 ||
        status === 504 ||
        msgLower.includes('503') ||
        msgLower.includes('502') ||
        msgLower.includes('high demand') ||
        msgLower.includes('econnreset') ||
        msgLower.includes('unavailable') ||
        msgLower.includes('timed out') ||
        msgLower.includes('timeout');

      const shouldRetry = (isTemporaryRateLimit || isTransientInfra) && attempt < maxRetries;
      if (!shouldRetry) {
        const elapsed = Date.now() - startedAt;
        if (isDailyQuota) {
          dailyQuotaCooldownUntil = Date.now() + 5 * 60 * 1000;
        }
        if (status === 429 || isDailyQuota || isTemporaryRateLimit) {
          recordAiUsage(endpoint, 'rate_limit', elapsed, {
            attemptsUsed,
            isDailyQuota,
            note: isDailyQuota ? '429 Daily quota exhausted' : '429 Temporary rate limit',
          });
          console.warn(
            `[Gemini API] #${reqId} RATE_LIMITED endpoint=${endpoint} model=${GEMINI_MODEL} status=429 dailyQuota=${isDailyQuota} attempt=${attempt + 1} durationMs=${elapsed}`
          );
        } else {
          recordAiUsage(endpoint, 'error', elapsed, {
            attemptsUsed,
            note: msg.slice(0, 140),
          });
          console.error(
            `[Gemini API] #${reqId} FAILED endpoint=${endpoint} model=${GEMINI_MODEL} status=${status || 'error'} attempt=${attempt + 1} durationMs=${elapsed} message=${msg.slice(0, 260)}`
          );
        }
        throw err;
      }

      const waitMs = extractRetryDelayMs(msgLower, attempt);
      console.info(
        `[Gemini API] #${reqId} RETRYING endpoint=${endpoint} model=${GEMINI_MODEL} status=${status || 'error'} reason=${isTemporaryRateLimit ? 'temporary_rate_limit' : 'transient_error'} nextAttempt=${attempt + 2}/${maxRetries + 1} waitMs=${waitMs} message=${msg.slice(0, 140)}`
      );
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
  }
  throw lastError;
}

function getRateLimitUserMessage(lang: 'az' | 'en' | 'ru'): string {
  if (lang === 'en') {
    return 'The AI assistant has currently reached its request limit. Please try again later.';
  }
  if (lang === 'ru') {
    return 'AI-помощник временно достиг лимита запросов. Пожалуйста, повторите попытку позже.';
  }
  return 'AI köməkçisi hazırda sorğu limitinə çatıb. Bir qədər sonra yenidən cəhd edin.';
}

function sendAiErrorResponse(
  res: Response,
  err: unknown,
  fallbackMessage: string,
  lang: 'az' | 'en' | 'ru' = 'az',
  endpoint = 'unknown'
): void {
  const status = (err as { status?: number })?.status;
  const rawMsg = err instanceof Error ? err.message : fallbackMessage;
  const lower = rawMsg.toLowerCase();
  if (
    status === 429 ||
    lower.includes('429') ||
    lower.includes('rate limit') ||
    lower.includes('too_many_requests') ||
    lower.includes('resource exhausted')
  ) {
    const quotaType = isDailyQuotaExhausted(lower) || Date.now() < dailyQuotaCooldownUntil ? 'daily' : 'temporary';
    console.warn(
      `[Gemini API] HTTP 429 returned to client endpoint=${endpoint} model=${GEMINI_MODEL} quotaType=${quotaType}`
    );
    res.status(429).json({
      error: getRateLimitUserMessage(lang),
      code: 'RATE_LIMIT_EXCEEDED',
      quotaType,
      model: GEMINI_MODEL,
    });
    return;
  }
  if (lower.includes('timed out') || lower.includes('timeout')) {
    console.error(`[Gemini API] HTTP 504 timeout endpoint=${endpoint} model=${GEMINI_MODEL}`);
    res.status(504).json({
      error:
        lang === 'en'
          ? 'AI service timed out. Please try again.'
          : lang === 'ru'
          ? 'Превышено время ожидания AI-сервиса. Попробуйте снова.'
          : 'AI xidməti cavab vermədi (zaman aşımı). Zəhmət olmasa yenidən cəhd edin.',
      code: 'AI_SERVICE_TIMEOUT',
    });
    return;
  }
  if (status === 503 || lower.includes('503') || lower.includes('high demand') || lower.includes('unavailable')) {
    console.warn(`[Gemini API] HTTP 503 unavailable endpoint=${endpoint} model=${GEMINI_MODEL} message=${rawMsg.slice(0, 200)}`);
    res.status(503).json({
      error:
        lang === 'en'
          ? 'The AI service is temporarily busy. Please try again in a moment.'
          : lang === 'ru'
          ? 'AI-сервис временно перегружен. Пожалуйста, попробуйте чуть позже.'
          : 'AI xidməti müvəqqəti olaraq yüklənib. Zəhmət olmasa bir qədər sonra yenidən cəhd edin.',
      code: 'AI_SERVICE_UNAVAILABLE',
    });
    return;
  }
  console.error(`[Gemini API] HTTP 502 error endpoint=${endpoint} model=${GEMINI_MODEL} message=${rawMsg.slice(0, 260)}`);
  res.status(502).json({ error: rawMsg, code: 'AI_SERVICE_ERROR' });
}

async function fetchStudentTicketsWithUserToken(studentUid: string, idToken: string): Promise<UserTicketInput[]> {
  if (!firebaseProjectId || !studentUid || !idToken) return [];
  try {
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      firebaseProjectId
    )}/databases/${encodeURIComponent(firebaseDatabaseId)}/documents:runQuery`;
    const resp = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: 'tickets' }],
          where: {
            fieldFilter: {
              field: { fieldPath: 'studentUid' },
              op: 'EQUAL',
              value: { stringValue: studentUid },
            },
          },
          limit: 20,
        },
      }),
    });
    if (!resp.ok) return [];
    const rows = (await resp.json()) as Array<{
      document?: {
        name?: string;
        fields?: Record<string, { stringValue?: string; timestampValue?: string; integerValue?: string }>;
      };
    }>;
    const list: UserTicketInput[] = [];
    for (const row of rows) {
      const f = row.document?.fields;
      if (!f) continue;
      const docId = f.id?.stringValue || row.document?.name?.split('/').pop() || '';
      list.push({
        id: docId,
        ticketNumber: f.ticketNumber?.stringValue || '',
        title: f.title?.stringValue || '',
        status: f.status?.stringValue || '',
        departmentName: f.departmentName?.stringValue || '',
        priority: f.priority?.stringValue || '',
        slaDeadlineAt: f.slaDeadlineAt?.timestampValue || '',
        updatedAt: f.updatedAt?.timestampValue || '',
      });
    }
    list.sort((a, b) => Date.parse(b.updatedAt || '') - Date.parse(a.updatedAt || ''));
    return list;
  } catch {
    return [];
  }
}

// Allowed attachment formats: PDF, DOCX, JPG, JPEG, PNG (max 10 MB)
const ALLOWED_EXTENSIONS = new Set(['.pdf', '.docx', '.jpg', '.jpeg', '.png']);
const ALLOWED_MIMES = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'image/jpeg',
  'image/png',
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(ext) || !ALLOWED_MIMES.has(file.mimetype)) {
      cb(new Error('Only PDF, DOCX, JPG, JPEG, and PNG files up to 10 MB are permitted.'));
      return;
    }
    cb(null, true);
  },
});

interface FaqInput {
  id: string;
  title: string;
  question: string;
  answer: string;
  content?: string;
  category?: string;
  categoryId: string;
  keywords?: string[];
  language: string;
  status?: string;
  isPublished?: boolean;
  verifiedBy?: string | null;
  entryType?: string;
  requiredDocuments?: string;
  deadlineNote?: string;
  departmentId?: string;
  officialSource?: string;
}

function isFaqEligibleForChatbot(faq: FaqInput): boolean {
  if (!faq || typeof faq !== 'object') return false;
  if (faq.isPublished === false) return false;
  if (faq.status && faq.status !== 'published') return false;
  return typeof faq.verifiedBy === 'string' && faq.verifiedBy.trim().length > 0;
}

interface CategoryInput {
  id: string;
  nameAz: string;
  nameEn: string;
  nameRu: string;
  departmentId: string;
  departmentName?: string;
  keywords?: string[];
}

interface DepartmentInput {
  id: string;
  nameAz: string;
  nameEn: string;
  nameRu: string;
  contactEmail?: string;
  contactPhone?: string;
  officeLocation?: string;
  workingHours?: string;
}

interface UserTicketInput {
  id?: string;
  ticketNumber?: string;
  title?: string;
  status?: string;
  departmentName?: string;
  priority?: string;
  slaDeadlineAt?: string;
  updatedAt?: string;
}

type AiTopic =
  | 'scholarship_payment'
  | 'exam_grading'
  | 'student_card'
  | 'certificates_documents'
  | 'academic_affairs'
  | 'departments'
  | 'request_tracking'
  | 'technical_support'
  | 'general_info';

type AiIntent =
  | 'faq_answer'
  | 'track_request'
  | 'prepare_request'
  | 'department_info'
  | 'unverified_fallback';

function getLangLabel(lang: string): string {
  if (lang === 'en') return 'English';
  if (lang === 'ru') return 'Russian';
  return 'Azerbaijani';
}

function detectMessageLanguage(text: string, fallbackLang: 'az' | 'en' | 'ru'): 'az' | 'en' | 'ru' {
  const cleaned = text.trim();
  if (!cleaned) return fallbackLang;
  if (/[а-яёА-ЯЁ]{2,}/.test(cleaned)) return 'ru';
  if (
    /[əöüğçşıƏÖÜĞÇŞİ]/.test(cleaned) ||
    /\b(salam|necə|nece|nə|üçün|ucun|lazım|lazim|təqaüd|teqaud|arayış|arayis|imtahan|müraciət|muraciet|şöbə|sobe|zəhmət|zehmet|bilet|xahiş|xahis|haqqında|qaydaları|izlə|yarat)\b/i.test(
      cleaned
    )
  ) {
    return 'az';
  }
  if (
    /\b(the|how|what|where|when|why|which|scholarship|tuition|exam|certificate|request|status|please|need|hello|help|department|card|missing|issue|create|track|rules)\b/i.test(
      cleaned
    )
  ) {
    return 'en';
  }
  return fallbackLang;
}

function detectTopicFallback(text: string): AiTopic {
  const lower = text.toLowerCase();
  if (/(bdu-\d{4}|stu-\d{4}|status|izlə|izle|müraciətim|muracietim|check.*request|track|статус|обращени)/i.test(lower)) {
    return 'request_tracking';
  }
  if (/(təqaüd|teqaud|stipend|scholarship|ödəniş|odenis|təhsil haqqı|tehsil haqqi|tuition|payment|fee|стипенди|оплат)/i.test(lower)) {
    return 'scholarship_payment';
  }
  if (/(imtahan|qiymət|qiymet|apelyasiya|kəsr|kesr|exam|grade|appeal|экзамен|оценк|апелляц)/i.test(lower)) {
    return 'exam_grading';
  }
  if (/(tələbə bileti|telebe bileti|bilet|student card|id card|студенческий билет|пропуск)/i.test(lower)) {
    return 'student_card';
  }
  if (/(arayış|arayis|transkript|sənəd|sened|diplom|certificate|transcript|document|справк|транскрипт|документ)/i.test(lower)) {
    return 'certificates_documents';
  }
  if (/(akademik|fənn|fenn|kredit|dekan|cədvəl|cedvel|academic|course|credit|schedule|академич|предмет|деканат|расписан)/i.test(lower)) {
    return 'academic_affairs';
  }
  if (/(wifi|eduroam|portal|şifrə|sifre|parol|texniki|sistem|xəta|xeta|password|login|technical|portal|пароль|техническ|ошибк)/i.test(lower)) {
    return 'technical_support';
  }
  if (/(şöbə|sobe|depar|kontakt|əlaqə|elaqe|otaq|ünvan|unvan|department|office|contact|hours|отдел|контакт|кабинет)/i.test(lower)) {
    return 'departments';
  }
  return 'general_info';
}

function detectIntentFallback(text: string, matchedFaqs: FaqInput[], modeHint?: string): AiIntent {
  const lower = text.toLowerCase();
  if (modeHint === 'track' || /(bdu-\d{4}|stu-\d{4}|status|izlə|izle|müraciətim|muracietim|my request|track|статус моих|отследить)/i.test(lower)) {
    return 'track_request';
  }
  if (
    modeHint === 'create_request' ||
    /(yeni müraciət|muraciet yarat|müraciət göndər|hazırla|qaralama|submit.*request|create.*request|draft.*request|help me write|создать обращени|оформить заявк|подготовить обращени)/i.test(
      lower
    ) ||
    (!text.includes('?') &&
      /(lazımdır|lazimdir|problemim var|işləmir|islemir|görünmür|gorunmur|itirmişəm|itirmisem|need a|i have an issue|нужна справк|не работает|потерял)/i.test(
        lower
      ))
  ) {
    return 'prepare_request';
  }
  if (/(şöbə|sobe|department|office|otaq|əlaqə|contact|отдел|контакт)/i.test(lower) && matchedFaqs.length === 0) {
    return 'department_info';
  }
  if (matchedFaqs.length > 0) return 'faq_answer';
  return 'unverified_fallback';
}

function findMatchingFaqs(queryText: string, faqs: FaqInput[], maxResults = 4): FaqInput[] {
  const eligible = faqs.filter(isFaqEligibleForChatbot);
  const lower = queryText.trim().toLowerCase();
  if (!lower || eligible.length === 0) return [];
  const words = lower
    .split(/[^a-zəöüğçşıа-яё0-9]+/i)
    .filter((w) => w.length >= 3);

  // Bidirectional cross-language synonym expansion across all 10 BduFlow KB categories (AZ/EN/RU)
  const synonymGroups: string[][] = [
    ['scholarship', 'stipend', 'stipendiya', 'təqaüd', 'teqaud', 'əlaçı', 'стипендия', 'стипендии', 'стипенди'],
    ['academic', 'credit', 'course', 'akademik', 'kredit', 'kəsr', 'fənn', 'yay semestri', 'академический', 'кредит', 'предмет'],
    ['tuition', 'payment', 'fee', 'təhsil haqqı', 'tehsil haqqi', 'ödəniş', 'odenis', 'qəbz', 'оплата', 'обучение', 'оплат'],
    ['exam', 'grade', 'appeal', 'imtahan', 'qiymət', 'apelyasiya', 'sessiya', 'экзамен', 'оценка', 'апелляция', 'экзам'],
    ['certificate', 'transcript', 'enrollment', 'document', 'arayış', 'arayis', 'transkript', 'sənəd', 'diplom', 'справка', 'транскрипт', 'документ', 'справк'],
    ['card', 'id card', 'bilet', 'tələbə bileti', 'kart', 'студенческий', 'билет', 'карта'],
    ['faculty', 'major', 'program', 'fakültə', 'fakulte', 'ixtisas', 'dekanat', 'факультет', 'специальность', 'деканат'],
    ['department', 'office', 'contact', 'şöbə', 'sobe', 'əlaqə', 'otaq', 'отдел', 'контакт', 'кабинет'],
    ['wifi', 'eduroam', 'portal', 'password', 'login', 'technical', 'şifrə', 'parol', 'texniki', 'пароль', 'техническ'],
    ['dormitory', 'housing', 'dorm', 'yataqxana', 'tələbə xidmətləri', 'общежитие', 'общежити'],
    ['status', 'track', 'sla', 'faq', 'izləmə', 'müraciət', 'qiymətləndirmə', 'статус', 'обращение', 'вопрос'],
  ];

  const expanded = new Set<string>(words);
  for (const w of words) {
    for (const group of synonymGroups) {
      if (group.some((g) => w.includes(g) || g.includes(w))) {
        group.forEach((s) => expanded.add(s.toLowerCase()));
      }
    }
  }

  if (!expanded.size) return [];

  const scored = eligible.map((faq) => {
    const title = String(faq.title || '').toLowerCase();
    const question = String(faq.question || '').toLowerCase();
    const body = String(faq.content || faq.answer || '').toLowerCase();
    const categoryText = `${faq.category || ''} ${faq.categoryId || ''}`.toLowerCase();
    const docs = String(faq.requiredDocuments || '').toLowerCase();
    const kwList = Array.isArray(faq.keywords) ? faq.keywords.map((k) => String(k).toLowerCase()) : [];

    let score = 0;
    if (lower.length >= 4 && (title.includes(lower) || question.includes(lower))) {
      score += 10;
    }
    for (const w of expanded) {
      const isDirect = words.includes(w);
      if (kwList.some((k) => k === w || k.includes(w) || w.includes(k))) {
        score += isDirect ? 5 : 3;
      } else if (title.includes(w) || question.includes(w)) {
        score += isDirect ? 4 : 2;
      } else if (categoryText.includes(w)) {
        score += isDirect ? 3 : 2;
      } else if (body.includes(w) || docs.includes(w)) {
        score += isDirect ? 2 : 1;
      }
    }
    return { faq, score };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored.filter((s) => s.score >= 2).slice(0, maxResults).map((s) => s.faq);
}

function findBestCategoryFallback(queryText: string, categories: CategoryInput[]): CategoryInput | null {
  const text = queryText.toLowerCase();
  const keywordMap: Array<{ keywords: string[]; matchIds: string[] }> = [
    { keywords: ['tuition', 'payment', 'fee', 'ödəniş', 'odenis', 'təhsil haqqı', 'tehsil haqqi', 'оплата', 'обучение', 'qəbz', 'qebz'], matchIds: ['cat_tuition'] },
    { keywords: ['scholarship', 'stipend', 'təqaüd', 'teqaud', 'стипендия', 'стипендии'], matchIds: ['cat_scholarship'] },
    { keywords: ['exam', 'grade', 'appeal', 'imtahan', 'qiymət', 'qiymet', 'apelyasiya', 'kəsr', 'экзамен', 'оценка'], matchIds: ['cat_exam'] },
    { keywords: ['card', 'id card', 'tələbə bileti', 'telebe bileti', 'bilet', 'студенческий', 'карта'], matchIds: ['cat_student_card'] },
    { keywords: ['dorm', 'dormitory', 'yataqxana', 'общежитие', 'room'], matchIds: ['cat_dormitory'] },
    { keywords: ['wifi', 'eduroam', 'portal', 'password', 'login', 'texniki', 'sistem', 'техническ', 'пароль', 'hesab', 'şifrə'], matchIds: ['cat_technical'] },
    { keywords: ['transcript', 'certificate', 'arayış', 'arayis', 'sənəd', 'sened', 'diplom', 'справка', 'документ', 'транскрипт'], matchIds: ['cat_documents'] },
    { keywords: ['academic', 'course', 'credit', 'akademik', 'fənn', 'fenn', 'kredit', 'академическ', 'предмет', 'деканат'], matchIds: ['cat_academic'] },
  ];

  for (const entry of keywordMap) {
    if (entry.keywords.some((kw) => text.includes(kw))) {
      const found = categories.find((c) => entry.matchIds.includes(c.id));
      if (found) return found;
    }
  }
  return categories.find((c) => c.id === 'cat_other') ?? categories[0] ?? null;
}

function buildFallbackAssistantReply(
  lang: 'az' | 'en' | 'ru',
  intent: AiIntent,
  matchedFaqs: FaqInput[],
  suggestedCat: CategoryInput | null,
  departments: DepartmentInput[],
  userTickets: UserTicketInput[] = [],
  queryText = '',
  isAuthenticated = false
): {
  reply: string;
  requestDraft: {
    title: string;
    description: string;
    categoryId: string;
    departmentId?: string;
    departmentName?: string;
    priority: 'low' | 'normal' | 'high' | 'urgent';
    missingInfoQuestions: string[];
  } | null;
} {
  const catName = suggestedCat
    ? lang === 'en'
      ? suggestedCat.nameEn
      : lang === 'ru'
      ? suggestedCat.nameRu
      : suggestedCat.nameAz
    : '';
  const deptName = suggestedCat?.departmentName || '';
  const qLower = queryText.toLowerCase();
  const matchedTicket =
    userTickets.find((tkt) => tkt.ticketNumber && qLower.includes(tkt.ticketNumber.toLowerCase())) ||
    (intent === 'track_request' ? userTickets[0] : undefined);

  let requestDraft: {
    title: string;
    description: string;
    categoryId: string;
    departmentId?: string;
    departmentName?: string;
    priority: 'low' | 'normal' | 'high' | 'urgent';
    missingInfoQuestions: string[];
  } | null = null;

  if (intent === 'prepare_request' && suggestedCat) {
    const urgent = /(sabah|təcili|tecili|urgent|tomorrow|срочно|завтра)/i.test(qLower);
    const formalTitle =
      queryText.trim().length >= 8
        ? `${catName ? `${catName}: ` : ''}${queryText.trim().slice(0, 72)}`.slice(0, 120)
        : catName || (lang === 'en' ? 'University Service Request' : lang === 'ru' ? 'Обращение в университет' : 'Universitet xidmət müraciəti');
    const formalDesc =
      lang === 'en'
        ? `Dear ${deptName || 'University Department'},\n\nI am writing to formally request assistance regarding: ${queryText.trim()}.\n\nPlease review my inquiry and advise on any required follow-up steps.`
        : lang === 'ru'
        ? `Уважаемый отдел (${deptName || 'Университет'}),\n\nПрошу рассмотреть мое официальное обращение по следующему вопросу: ${queryText.trim()}.\n\nПрошу сообщить о статусе или необходимых дополнительных документах.`
        : `Hörmətli ${deptName || 'şöbə əməkdaşları'},\n\nAşağıdakı məsələ ilə bağlı rəsmi müraciətimin nəzərdən keçirilməsini xahiş edirəm: ${queryText.trim()}.\n\nMəsələnin həlli və tələb olunan növbəti addımlar barədə məlumat verməyinizi rica edirəm.`;
    requestDraft = {
      title: formalTitle,
      description: formalDesc,
      categoryId: suggestedCat.id,
      departmentId: suggestedCat.departmentId,
      departmentName: deptName,
      priority: urgent ? 'high' : 'normal',
      missingInfoQuestions:
        lang === 'en'
          ? ['Please verify your student ID number and attach any supporting PDF/receipt if applicable.']
          : lang === 'ru'
          ? ['Укажите номер студенческого билета и приложите подтверждающий документ при необходимости.']
          : ['Zəhmət olmasa tələbə ID nömrənizi və varsa təsdiqedici sənədi (qəbz/arayış) dəqiqləşdirin.'],
    };
  }

  const parts: string[] = [];

  if (intent === 'track_request') {
    if (!isAuthenticated) {
      parts.push(
        lang === 'en'
          ? 'To check your personal request statuses, please sign in with your verified university account.'
          : lang === 'ru'
          ? 'Чтобы отслеживать статус ваших личных обращений, войдите в систему под своей учетной записью.'
          : 'Şəxsi müraciətlərinizin statusunu izləmək üçün zəhmət olmasa təsdiqlənmiş universitet hesabınızla daxil olun.'
      );
    } else if (matchedTicket?.ticketNumber) {
      const infoNeededNote =
        matchedTicket.status === 'additional_info_required'
          ? lang === 'en'
            ? ' Action required: staff requested additional information on this ticket.'
            : lang === 'ru'
            ? ' Требуется действие: сотрудник запросил дополнительную информацию.'
            : ' Diqqət: bu müraciət üzrə əməkdaş tərəfindən əlavə məlumat tələb olunur.'
          : '';
      parts.push(
        lang === 'en'
          ? `Request ${matchedTicket.ticketNumber} ("${matchedTicket.title || ''}") is currently in "${matchedTicket.status}" stage with ${matchedTicket.departmentName || 'the assigned department'}.${infoNeededNote}`
          : lang === 'ru'
          ? `Обращение ${matchedTicket.ticketNumber} («${matchedTicket.title || ''}») находится на этапе "${matchedTicket.status}" (${matchedTicket.departmentName || 'профильный отдел'}).${infoNeededNote}`
          : `Sizin ${matchedTicket.ticketNumber} nömrəli müraciətiniz ("${matchedTicket.title || ''}") hazırda "${matchedTicket.status}" mərhələsindədir (${matchedTicket.departmentName || 'məsul şöbə'}).${infoNeededNote}`
      );
    } else {
      parts.push(
        lang === 'en'
          ? 'You do not have any submitted requests on your account yet. I can help you draft and submit a new request.'
          : lang === 'ru'
          ? 'На вашем аккаунте пока нет зарегистрированных обращений. Я могу помочь подготовить новое обращение.'
          : 'Hesabınızda hələ yaradılmış müraciət tapılmadı. İstəsəniz, yeni müraciət hazırlamaqda sizə kömək edə bilərəm.'
      );
    }
  } else if (intent === 'prepare_request') {
    parts.push(
      lang === 'en'
        ? `I have prepared a formal request draft for ${catName || 'your inquiry'}${deptName ? ` (${deptName})` : ''}. Review the preview card below and click Confirm only when you are ready to submit.`
        : lang === 'ru'
        ? `Я подготовил официальный черновик обращения по теме "${catName || 'запрос'}"${deptName ? ` (${deptName})` : ''}. Проверьте карточку предпросмотра ниже и подтвердите отправку.`
        : `Məsələniz üçün rəsmi müraciət qaralaması hazırladım${deptName ? ` (tövsiyə olunan şöbə: ${deptName})` : ''}. Aşağıdakı önizləmə kartını yoxlayın və yalnız təsdiq etdikdə sistemə göndərin.`
    );
  } else if (intent === 'department_info' && departments.length > 0) {
    const deptLines = departments
      .slice(0, 5)
      .map((d) => {
        const dName = lang === 'en' ? d.nameEn : lang === 'ru' ? d.nameRu : d.nameAz;
        return `• ${dName}${d.officeLocation ? ` — ${d.officeLocation}` : ''}${d.contactEmail ? ` (${d.contactEmail})` : ''}`;
      })
      .join('\n');
    parts.push(
      lang === 'en'
        ? `Active university departments:\n\n${deptLines}`
        : lang === 'ru'
        ? `Действующие отделы университета:\n\n${deptLines}`
        : `Universitetin aktiv xidmət şöbələri:\n\n${deptLines}`
    );
  }

  if (matchedFaqs.length > 0 && intent !== 'track_request') {
    parts.push(
      (lang === 'en'
        ? 'Based on the verified university knowledge base:\n\n'
        : lang === 'ru'
        ? 'На основе проверенной базы знаний университета:\n\n'
        : 'Təsdiqlənmiş universitet bilik bazasına əsasən:\n\n') +
        matchedFaqs
          .map(
            (f) =>
              `• ${f.question}\n  ${f.answer}${
                f.requiredDocuments
                  ? `\n  ${lang === 'en' ? 'Required documents' : lang === 'ru' ? 'Необходимые документы' : 'Tələb olunan sənədlər'}: ${f.requiredDocuments}`
                  : ''
              }${
                f.deadlineNote
                  ? `\n  ${lang === 'en' ? 'Deadline' : lang === 'ru' ? 'Срок' : 'Müddət'}: ${f.deadlineNote}`
                  : ''
              }`
          )
          .join('\n\n')
    );
  } else if (parts.length === 0) {
    parts.push(
      lang === 'en'
        ? 'This specific detail is not verified in the university knowledge base. To avoid inaccurate information, please contact the responsible department directly or prepare an official request below.'
        : lang === 'ru'
        ? 'Эта информация не подтверждена в официальной базе знаний университета. Рекомендуем обратиться в профильный отдел или оформить официальное обращение.'
        : 'Bu sual üzrə dəqiq məlumat təsdiqlənmiş universitet bilik bazasında tapılmadı. Qeyri-dəqiq məlumat verməmək üçün rəsmi şöbə ilə əlaqə saxlamağınız və ya aşağıdan müraciət hazırlamağınız tövsiyə olunur.'
    );
  }

  return { reply: parts.join('\n\n'), requestDraft };
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  const isSmtpConfigured = (): boolean =>
    Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS && process.env.SMTP_FROM);

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      aiConfigured: Boolean(aiClient),
      emailConfigured: isSmtpConfigured(),
    });
  });

  // Honest email delivery adapter status (never fakes real university SMTP sends)
  app.get('/api/notifications/email-status', requireAuth, (_req, res) => {
    const configured = isSmtpConfigured();
    res.json({
      configured,
      mode: configured ? 'smtp_configured' : 'in_app_only',
      message: configured
        ? 'SMTP environment variables detected.'
        : 'Real email delivery is disabled because SMTP credentials (SMTP_HOST, SMTP_USER, SMTP_PASS, SMTP_FROM) are not configured. All notifications are delivered in-app via Firestore.',
    });
  });

  // Upload attachment (requires Firebase ID token)
  app.post(
    '/api/attachments',
    requireAuth,
    (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      upload.single('file')(req, res, (err) => {
        if (err) {
          res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid file upload' });
          return;
        }
        next();
      });
    },
    async (req: AuthenticatedRequest, res: Response) => {
      const file = req.file;
      const ticketId = typeof req.body?.ticketId === 'string' ? req.body.ticketId.trim() : '';
      if (!file) {
        res.status(400).json({ error: 'No file provided' });
        return;
      }
      if (!/^[a-zA-Z0-9_\-]{1,128}$/.test(ticketId)) {
        res.status(400).json({ error: 'Valid ticketId is required' });
        return;
      }
      if (!ticketId.startsWith('uploadref_')) {
        const canAccess = await verifyTicketReadAccessWithUserToken(ticketId, req.authUser?.idToken || '');
        if (!canAccess) {
          res.status(403).json({ error: 'Access denied to target request' });
          return;
        }
      }

      const fileId = `att_${crypto.randomUUID().replace(/-/g, '')}`;
      const safeExt = path.extname(file.originalname).toLowerCase();
      const storedFileName = `${fileId}${safeExt}`;
      const resolvedPath = path.resolve(UPLOAD_DIR, storedFileName);

      if (!resolvedPath.startsWith(UPLOAD_DIR + path.sep)) {
        res.status(400).json({ error: 'Invalid file path' });
        return;
      }

      fs.writeFileSync(resolvedPath, file.buffer);
      const index = readUploadIndex();
      index[fileId] = {
        fileId,
        ticketId,
        uploaderUid: req.authUser?.uid || '',
        originalName: path.basename(file.originalname).slice(0, 180),
        storedFileName,
        mimeType: file.mimetype,
        sizeBytes: file.size,
        createdAt: new Date().toISOString(),
      };
      writeUploadIndex(index);

      res.json({
        fileId,
        fileName: index[fileId].originalName,
        mimeType: file.mimetype,
        sizeBytes: file.size,
      });
    }
  );

  // Link pre-uploaded attachments to finalized ticketId
  app.post('/api/attachments/link', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const ticketId = typeof req.body?.ticketId === 'string' ? req.body.ticketId.trim() : '';
    const fileIds = Array.isArray(req.body?.fileIds) ? req.body.fileIds : [];
    if (!/^[a-zA-Z0-9_\-]{1,128}$/.test(ticketId)) {
      res.status(400).json({ error: 'Valid ticketId is required' });
      return;
    }
    const idToken = req.authUser?.idToken || '';
    const canAccessTicket = await verifyTicketReadAccessWithUserToken(ticketId, idToken);
    if (!canAccessTicket) {
      res.status(403).json({ error: 'Access denied to target request' });
      return;
    }

    const index = readUploadIndex();
    let updated = 0;
    for (const fid of fileIds.slice(0, 10)) {
      if (
        typeof fid === 'string' &&
        index[fid] &&
        index[fid].uploaderUid === req.authUser?.uid &&
        index[fid].ticketId.startsWith('uploadref_')
      ) {
        index[fid].ticketId = ticketId;
        updated += 1;
      }
    }
    if (updated > 0) writeUploadIndex(index);
    res.json({ linked: updated });
  });

  // Download attachment (requires Firebase ID token + ticket participant verification)
  app.get('/api/attachments/:fileId', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const fileId = req.params.fileId;
    if (!/^[a-zA-Z0-9_\-]{1,160}$/.test(fileId)) {
      res.status(400).json({ error: 'Invalid attachment identifier' });
      return;
    }
    const index = readUploadIndex();
    const meta = index[fileId];
    if (!meta) {
      res.status(404).json({ error: 'Attachment not found' });
      return;
    }

    const uid = req.authUser?.uid || '';
    const idToken = req.authUser?.idToken || '';
    const queryTicketId = typeof req.query?.ticketId === 'string' ? req.query.ticketId.trim() : '';

    let authorized = false;
    if (!meta.ticketId.startsWith('uploadref_')) {
      authorized = await verifyTicketReadAccessWithUserToken(meta.ticketId, idToken);
    } else if (meta.uploaderUid === uid) {
      authorized = true;
    } else if (queryTicketId) {
      authorized = await verifyTicketAttachmentMembershipWithUserToken(queryTicketId, meta.fileId, idToken);
    }

    if (!authorized) {
      res.status(403).json({ error: 'Access denied to this attachment' });
      return;
    }

    const resolvedPath = path.resolve(UPLOAD_DIR, meta.storedFileName);
    if (!resolvedPath.startsWith(UPLOAD_DIR + path.sep) || !fs.existsSync(resolvedPath)) {
      res.status(404).json({ error: 'Attachment file unavailable' });
      return;
    }

    const safeDownloadName = meta.originalName.replace(/[\r\n"\\]/g, '_');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Type', meta.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${safeDownloadName}"`);
    res.sendFile(resolvedPath);
  });

  // Admin-only live AI API usage statistics endpoint
  app.get('/api/ai/usage-stats', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const callerRole = req.authUser ? await getCallerRoleWithUserToken(req.authUser) : 'student';
      if (callerRole !== 'admin') {
        res.status(403).json({ error: 'Administrator access required for AI usage statistics' });
        return;
      }
      ensureCurrentUsageDay();
      const cooldownRemainingMs = Math.max(0, dailyQuotaCooldownUntil - Date.now());
      res.json({
        date: aiUsageState.date,
        model: GEMINI_MODEL,
        aiConfigured: Boolean(aiClient),
        dailyQuotaLimitEstimate: 20,
        totalRequests: aiUsageState.totalRequests,
        liveGeminiCalls: aiUsageState.liveGeminiCalls,
        successCount: aiUsageState.successCount,
        cacheHits: aiUsageState.cacheHits,
        rateLimitErrors: aiUsageState.rateLimitErrors,
        dailyQuotaHits: aiUsageState.dailyQuotaHits,
        temporaryRateLimitHits: aiUsageState.temporaryRateLimitHits,
        otherErrors: aiUsageState.otherErrors,
        cooldownActive: cooldownRemainingMs > 0,
        cooldownRemainingSeconds: Math.ceil(cooldownRemainingMs / 1000),
        lastErrorMessage: aiUsageState.lastErrorMessage,
        lastErrorAt: aiUsageState.lastErrorAt,
        byEndpoint: Array.from(aiUsageState.byEndpoint.values()),
        recentEvents: aiUsageState.recentEvents,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load AI usage stats' });
    }
  });

  // Direct verified Knowledge Base search endpoint (zero Gemini API quota consumed)
  app.post('/api/kb/search', (req: Request, res: Response) => {
    const queryText = typeof req.body?.query === 'string' ? req.body.query.trim().slice(0, 500) : '';
    const rawLanguage = req.body?.language;
    const uiLanguage: 'az' | 'en' | 'ru' = rawLanguage === 'en' || rawLanguage === 'ru' ? rawLanguage : 'az';
    const rawFaqs = Array.isArray(req.body?.faqs) ? (req.body.faqs as FaqInput[]).slice(0, 200) : [];
    const eligibleFaqs = rawFaqs.filter(isFaqEligibleForChatbot);
    const matches = queryText ? findMatchingFaqs(queryText, eligibleFaqs, 6) : [];
    res.json({
      mode: 'kb_direct',
      language: detectMessageLanguage(queryText, uiLanguage),
      totalEligible: eligibleFaqs.length,
      excludedCount: rawFaqs.length - eligibleFaqs.length,
      hasMatch: matches.length > 0,
      isVerifiedKbMatch: matches.length > 0,
      matches: matches.map((f) => ({
        id: f.id,
        title: f.title,
        question: f.question,
        content: f.content || f.answer,
        category: f.category || '',
        categoryId: f.categoryId,
        keywords: Array.isArray(f.keywords) ? f.keywords : [],
        language: f.language,
        requiredDocuments: f.requiredDocuments || '',
        deadlineNote: f.deadlineNote || '',
        officialSource: f.officialSource || '',
        verifiedBy: f.verifiedBy || '',
      })),
    });
  });

  // Student & Public FAQ AI Assistant (Intent Understanding, Grounded KB, Guided Drafting, Verified Ticket Tracking)
  app.post('/api/ai/student-assistant', async (req: Request, res: Response) => {
    let responseLanguage: 'az' | 'en' | 'ru' = 'az';
    try {
      const message = typeof req.body?.message === 'string' ? req.body.message.trim().slice(0, 2000) : '';
      const rawLanguage = req.body?.language;
      const uiLanguage: 'az' | 'en' | 'ru' = rawLanguage === 'en' || rawLanguage === 'ru' ? rawLanguage : 'az';
      responseLanguage = detectMessageLanguage(message, uiLanguage);
      const modeHint = typeof req.body?.modeHint === 'string' ? req.body.modeHint.slice(0, 32) : undefined;
      const rawFaqs = Array.isArray(req.body?.faqs) ? (req.body.faqs as FaqInput[]).slice(0, 60) : [];
      const faqs = rawFaqs.filter(isFaqEligibleForChatbot);
      const categories = Array.isArray(req.body?.categories) ? (req.body.categories as CategoryInput[]).slice(0, 25) : [];
      const departments = Array.isArray(req.body?.departments) ? (req.body.departments as DepartmentInput[]).slice(0, 15) : [];
      const sanitizeTicketInput = (tkt: any): UserTicketInput => ({
        id: typeof tkt?.id === 'string' ? tkt.id.slice(0, 128) : undefined,
        ticketNumber: typeof tkt?.ticketNumber === 'string' ? tkt.ticketNumber.slice(0, 32) : undefined,
        title: typeof tkt?.title === 'string' ? tkt.title.slice(0, 180) : undefined,
        status: typeof tkt?.status === 'string' ? tkt.status.slice(0, 40) : undefined,
        departmentName: typeof tkt?.departmentName === 'string' ? tkt.departmentName.slice(0, 120) : undefined,
        priority: typeof tkt?.priority === 'string' ? tkt.priority.slice(0, 20) : undefined,
        slaDeadlineAt: typeof tkt?.slaDeadlineAt === 'string' ? tkt.slaDeadlineAt.slice(0, 80) : undefined,
      });
      const ticketSummary = req.body?.ticketSummary && typeof req.body.ticketSummary === 'object' ? sanitizeTicketInput(req.body.ticketSummary) : null;
      const clientTickets = Array.isArray(req.body?.userTickets) ? req.body.userTickets.slice(0, 8).map(sanitizeTicketInput) : [];
      const history = Array.isArray(req.body?.history) ? req.body.history.slice(-4) : [];

      if (!message) {
        res.status(400).json({ error: 'Message is required' });
        return;
      }

      const clientSentTicketData = clientTickets.length > 0 || ticketSummary !== null;
      const header = req.headers.authorization;
      let verifiedUser: { uid: string; idToken: string } | null = null;

      if (header && header.startsWith('Bearer ')) {
        if (!firebaseProjectId) {
          res.status(401).json({ error: 'Invalid authentication configuration' });
          return;
        }
        const token = header.slice(7).trim();
        try {
          const decoded = await getAdminAuth().verifyIdToken(token);
          if (decoded.email_verified !== true) {
            res.status(403).json({ error: 'Verified university email required' });
            return;
          }
          verifiedUser = { uid: decoded.uid, idToken: token };
        } catch {
          res.status(401).json({ error: 'Invalid session token' });
          return;
        }
      } else if (clientSentTicketData) {
        res.status(401).json({ error: 'Authentication required to inspect personal request status' });
        return;
      }

      // Fetch verified student's own tickets directly from Firestore using their ID token (enforces firestore.rules)
      let combinedUserTickets: UserTicketInput[] = [];
      if (verifiedUser) {
        const firestoreOwnedTickets = await fetchStudentTicketsWithUserToken(verifiedUser.uid, verifiedUser.idToken);
        if (firestoreOwnedTickets.length > 0) {
          combinedUserTickets = firestoreOwnedTickets;
        } else if (clientTickets.length > 0 || ticketSummary) {
          // Only fallback to client-supplied summaries if Firestore query returned 0 and user is verified
          combinedUserTickets = clientTickets.length ? clientTickets : ticketSummary ? [ticketSummary] : [];
        }
      }

      const matchedFaqs = findMatchingFaqs(message, faqs);
      const fallbackCategory = findBestCategoryFallback(message, categories);
      const fallbackTopic = detectTopicFallback(message);
      const fallbackIntent = detectIntentFallback(message, matchedFaqs, modeHint);

      if (!aiClient) {
        const fb = buildFallbackAssistantReply(
          responseLanguage,
          fallbackIntent,
          matchedFaqs,
          fallbackCategory,
          departments,
          combinedUserTickets,
          message,
          Boolean(verifiedUser)
        );
        res.json({
          mode: 'faq_fallback',
          reply: fb.reply,
          intent: fallbackIntent,
          detectedTopic: fallbackTopic,
          responseLanguage,
          isVerifiedKbMatch: matchedFaqs.length > 0,
          suggestedCategoryId: fallbackCategory?.id || '',
          suggestedDepartmentName: fallbackCategory?.departmentName || '',
          matchedFaqs: matchedFaqs.map((f) => ({ id: f.id, title: f.title, question: f.question })),
          requestDraft: fb.requestDraft,
          isSuggestionOnly: true,
        });
        return;
      }

      const topMatchedFaqs = findMatchingFaqs(message, faqs, 8);
      const promptFaqs =
        topMatchedFaqs.length >= 4
          ? topMatchedFaqs
          : [
              ...topMatchedFaqs,
              ...faqs.filter((f) => !topMatchedFaqs.some((m) => m.id === f.id)).slice(0, 6 - topMatchedFaqs.length),
            ];

      const faqContext = promptFaqs
        .map(
          (f) =>
            `[KB:${f.id}] (lang=${f.language}, type=${f.entryType || 'faq'}, cat=${f.category || f.categoryId}, keywords=${Array.isArray(f.keywords) ? f.keywords.join(',') : ''}) Title: ${f.title}\nQ: ${f.question}\nA: ${String(f.content || f.answer || '').slice(0, 500)}${
              f.requiredDocuments ? `\nRequired Docs: ${f.requiredDocuments}` : ''
            }${f.deadlineNote ? `\nDeadline: ${f.deadlineNote}` : ''}${
              f.officialSource ? `\nOfficial Source: ${f.officialSource}` : ''
            }`
        )
        .join('\n\n');

      const categoryContext = categories
        .slice(0, 25)
        .map((c) => `- id=${c.id} | az="${c.nameAz}" | en="${c.nameEn}" | ru="${c.nameRu}" | deptId="${c.departmentId}" | deptName="${c.departmentName || c.departmentId}"`)
        .join('\n');

      const deptContext = departments
        .slice(0, 15)
        .map(
          (d) =>
            `- id=${d.id} | ${d.nameAz} / ${d.nameEn} / ${d.nameRu} | email=${d.contactEmail || '—'} | phone=${d.contactPhone || '—'} | office=${d.officeLocation || '—'} | hours=${d.workingHours || '—'}`
        )
        .join('\n');

      const cappedTickets = combinedUserTickets.slice(0, 8);
      const ticketContext = verifiedUser
        ? cappedTickets.length
          ? `Authenticated Student's Verified Requests (ONLY these belong to this student):\n` +
            cappedTickets
              .map(
                (tkt) =>
                  `- ${tkt.ticketNumber}: "${tkt.title}" | status=${tkt.status}${
                    tkt.status === 'additional_info_required' ? ' [ACTION NEEDED: ADDITIONAL INFO REQUIRED]' : ''
                  } | dept=${tkt.departmentName || ''} | priority=${tkt.priority || ''} | SLA=${tkt.slaDeadlineAt || ''}`
              )
              .join('\n')
          : 'Authenticated student has 0 submitted requests.'
        : 'User is NOT authenticated — cannot inspect personal requests.';

      const conversationHistory = history
        .map((h: { role?: string; text?: string }) => `${h.role === 'assistant' ? 'Assistant' : 'User'}: ${String(h.text || '').slice(0, 350)}`)
        .join('\n');

      const systemInstruction = `You are "BDU köməkçi", the intelligent university request and student service assistant inside BduFlow.
Respond strictly in ${getLangLabel(responseLanguage)} (the language detected from the student's message or UI preference). Use accurate university terminology.

CORE CAPABILITIES & INTENT UNDERSTANDING:
1. Understand the student's true intent semantically (NOT just keywords) across 9 topics:
   - scholarship_payment (təqaüd, ödənişlər, təhsil haqqı, qəbz, gecikmələr)
   - exam_grading (imtahan, qiymət, apelyasiya, kəsrlər)
   - student_card (tələbə bileti, itirilmə, yenilənmə)
   - certificates_documents (arayış, transkript, diplom əlavəsi)
   - academic_affairs (fənn qeydiyyatı, kreditlər, dekanat, dərs cədvəli)
   - departments (universitet şöbələri, məsuliyyət sahələri, otaq/əlaqə)
   - request_tracking (mövcud müraciətlərin statusu, mərhələsi, SLA, əlavə məlumat tələbi)
   - technical_support (portal, Wi-Fi/eduroam, şifrə, texniki xəta)
   - general_info (ümumi universitet qaydaları və suallar)
2. Cross-language KB Grounding: Read ALL KB entries (even if written in AZ/EN/RU) and answer accurately in ${getLangLabel(responseLanguage)}. Rely ONLY on the approved KB, department info, categories, and the authenticated student's own requests below.
3. Anti-Hallucination Rule: NEVER invent university regulations, deadlines, tuition amounts, scholarship sums, or policies. If an official answer is NOT in the provided KB or department info, set intent="unverified_fallback" and isVerifiedKbMatch=false, explicitly state that it is not verified in the knowledge base, and recommend contacting the appropriate department or creating a request.
4. Guided Request Creation Assistant: When the student wants to create a request, formalize an issue, or describes a personal problem requiring action (or modeHint="${modeHint || ''}" is "create_request"):
   - Set intent="prepare_request".
   - Identify the problem, choose the best matching categoryId from Configured Categories, and rewrite the student's raw message into a clear, formal, polite university request title and description in ${getLangLabel(responseLanguage)}.
   - Populate requestDraft.shouldOfferDraft=true, title, description, categoryId, priority ("low"|"normal"|"high"|"urgent"), and missingInfoQuestions (up to 3 short questions if details like dates, course name, student ID, or receipt are missing).
   - Tell the student to review the prepared preview card below and click Confirm to submit. NEVER claim you already submitted or approved a ticket!
5. Authenticated Request Tracking: When the student asks about their request status/stage/SLA/department:
   - Set intent="track_request".
   - If authenticated, check ONLY the student's Verified Requests list above. Explain current status, department, SLA deadline, and explicitly highlight if status is additional_info_required.
   - If NOT authenticated, politely state they must sign in to view personal request statuses.
6. Never change ticket statuses, approve/reject anything, or speculate about other students.`;

      const promptInput = `Mode Hint: ${modeHint || 'auto'}\nApproved University Knowledge Base:\n${faqContext || 'No KB entries loaded.'}\n\nDepartments & Contacts:\n${deptContext || 'None'}\n\nConfigured Categories & Departments:\n${categoryContext || 'None'}\n\n${ticketContext}\n\nConversation History:\n${conversationHistory || 'None'}\n\nCurrent Student Message:\n${message}`;

      const asksAboutPersonalTracking =
        fallbackIntent === 'track_request' ||
        modeHint === 'track' ||
        /(bdu-\d{4}|stu-\d{4}|status|izlə|izle|müraciətim|muracietim|my request|track|статус моих)/i.test(message);
      const isStatelessCacheable = history.length === 0 && !asksAboutPersonalTracking;
      const cacheKey = isStatelessCacheable
        ? buildAiCacheKey('student-assistant', [
            message.toLowerCase(),
            responseLanguage,
            modeHint || 'auto',
            promptFaqs.map((f) => `${f.id}:${f.question}`),
          ])
        : '';
      if (cacheKey) {
        const cached = getCachedAiResponse(cacheKey);
        if (cached) {
          recordAiUsage('/api/ai/student-assistant', 'cache_hit', 0, { note: '5m TTL cache hit' });
          console.info(`[Gemini API] CACHE_HIT endpoint=/api/ai/student-assistant model=${GEMINI_MODEL}`);
          res.json({ ...cached, cached: true });
          return;
        }
      }

      const interaction = await withGeminiRetry('/api/ai/student-assistant', () =>
        aiClient.interactions.create(
          {
            model: GEMINI_MODEL,
            input: promptInput,
            system_instruction: systemInstruction,
            generation_config: { thinking_level: 'low' },
            store: false,
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: {
                type: 'object',
                properties: {
                  reply: { type: 'string', description: 'Helpful, accurate response in the detected/requested language.' },
                  intent: {
                    type: 'string',
                    enum: ['faq_answer', 'track_request', 'prepare_request', 'department_info', 'unverified_fallback'],
                  },
                  detectedTopic: {
                    type: 'string',
                    enum: [
                      'scholarship_payment',
                      'exam_grading',
                      'student_card',
                      'certificates_documents',
                      'academic_affairs',
                      'departments',
                      'request_tracking',
                      'technical_support',
                      'general_info',
                    ],
                  },
                  isVerifiedKbMatch: { type: 'boolean' },
                  suggestedCategoryId: { type: 'string', description: 'Matching category id if relevant, or empty string.' },
                  referencedFaqIds: {
                    type: 'array',
                    items: { type: 'string' },
                    description: 'IDs of approved KB/FAQs used in the answer.',
                  },
                  requestDraft: {
                    type: 'object',
                    properties: {
                      shouldOfferDraft: { type: 'boolean' },
                      title: { type: 'string' },
                      description: { type: 'string' },
                      categoryId: { type: 'string' },
                      priority: { type: 'string', enum: ['low', 'normal', 'high', 'urgent'] },
                      missingInfoQuestions: { type: 'array', items: { type: 'string' } },
                    },
                    required: ['shouldOfferDraft', 'title', 'description', 'categoryId', 'priority', 'missingInfoQuestions'],
                  },
                },
                required: ['reply', 'intent', 'detectedTopic', 'isVerifiedKbMatch', 'suggestedCategoryId', 'referencedFaqIds', 'requestDraft'],
              },
            },
          },
          { timeout: 15000, maxRetries: 0 }
        )
      );

      const parsed = JSON.parse(interaction.output_text?.trim() || '{}') as {
        reply?: string;
        intent?: AiIntent;
        detectedTopic?: AiTopic;
        isVerifiedKbMatch?: boolean;
        suggestedCategoryId?: string;
        referencedFaqIds?: string[];
        requestDraft?: {
          shouldOfferDraft?: boolean;
          title?: string;
          description?: string;
          categoryId?: string;
          priority?: string;
          missingInfoQuestions?: string[];
        };
      };

      const matchedCategory =
        categories.find((c) => c.id === parsed.requestDraft?.categoryId) ||
        categories.find((c) => c.id === parsed.suggestedCategoryId) ||
        fallbackCategory;
      const citedFaqs = faqs.filter((f) => (parsed.referencedFaqIds || []).includes(f.id));
      const finalIntent: AiIntent = parsed.intent || fallbackIntent;
      const finalTopic: AiTopic = parsed.detectedTopic || fallbackTopic;
      const finalPriority =
        parsed.requestDraft?.priority === 'low' ||
        parsed.requestDraft?.priority === 'normal' ||
        parsed.requestDraft?.priority === 'high' ||
        parsed.requestDraft?.priority === 'urgent'
          ? parsed.requestDraft.priority
          : 'normal';

      const builtDraft =
        parsed.requestDraft?.shouldOfferDraft && parsed.requestDraft.title && parsed.requestDraft.description
          ? {
              title: parsed.requestDraft.title.trim().slice(0, 180),
              description: parsed.requestDraft.description.trim().slice(0, 4000),
              categoryId: matchedCategory?.id || categories[0]?.id || '',
              departmentId: matchedCategory?.departmentId || '',
              departmentName: matchedCategory?.departmentName || '',
              priority: finalPriority,
              missingInfoQuestions: Array.isArray(parsed.requestDraft.missingInfoQuestions)
                ? parsed.requestDraft.missingInfoQuestions.slice(0, 3).map((q) => String(q).slice(0, 240))
                : [],
            }
          : null;

      const responsePayload = {
        mode: 'gemini_live',
        reply:
          parsed.reply ||
          buildFallbackAssistantReply(
            responseLanguage,
            finalIntent,
            matchedFaqs,
            fallbackCategory,
            departments,
            combinedUserTickets,
            message,
            Boolean(verifiedUser)
          ).reply,
        intent: finalIntent,
        detectedTopic: finalTopic,
        responseLanguage,
        isVerifiedKbMatch: Boolean(parsed.isVerifiedKbMatch ?? citedFaqs.length > 0),
        suggestedCategoryId: matchedCategory?.id || '',
        suggestedDepartmentName: matchedCategory?.departmentName || '',
        matchedFaqs: (citedFaqs.length ? citedFaqs : matchedFaqs).map((f) => ({
          id: f.id,
          title: f.title,
          question: f.question,
        })),
        requestDraft: builtDraft,
        isSuggestionOnly: true,
      };
      if (cacheKey && finalIntent !== 'track_request') {
        setCachedAiResponse(cacheKey, responsePayload);
      }
      res.json(responsePayload);
    } catch (err) {
      sendAiErrorResponse(res, err, 'AI service error', responseLanguage, '/api/ai/student-assistant');
    }
  });

  // Suggest category + honest classification metrics while student types a request
  app.post('/api/ai/suggest-category', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    let language: 'az' | 'en' | 'ru' = 'az';
    try {
      const title = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 200) : '';
      const description = typeof req.body?.description === 'string' ? req.body.description.trim().slice(0, 2000) : '';
      const rawLanguage = req.body?.language;
      language = rawLanguage === 'en' || rawLanguage === 'ru' ? rawLanguage : 'az';
      const categories = Array.isArray(req.body?.categories) ? (req.body.categories as CategoryInput[]) : [];
      const faqs = Array.isArray(req.body?.faqs) ? (req.body.faqs as FaqInput[]).slice(0, 30) : [];

      const combined = `${title} ${description}`.trim();
      if (!combined) {
        res.status(400).json({ error: 'Title or description is required' });
        return;
      }

      const lower = combined.toLowerCase();
      const keywordGroups: Array<{ keywords: string[]; matchIds: string[]; urgentHint?: boolean }> = [
        { keywords: ['tuition', 'payment', 'fee', 'ödəniş', 'odenis', 'təhsil haqqı', 'tehsil haqqi', 'оплата', 'обучение', 'qəbz', 'qebz'], matchIds: ['cat_tuition'] },
        { keywords: ['scholarship', 'stipend', 'təqaüd', 'teqaud', 'стипендия'], matchIds: ['cat_scholarship'] },
        { keywords: ['exam', 'grade', 'appeal', 'imtahan', 'qiymət', 'qiymet', 'apelyasiya', 'экзамен', 'оценка'], matchIds: ['cat_exam'] },
        { keywords: ['card', 'id card', 'tələbə bileti', 'telebe bileti', 'bilet', 'студенческий', 'карта'], matchIds: ['cat_student_card'] },
        { keywords: ['dorm', 'dormitory', 'yataqxana', 'общежитие', 'otaq'], matchIds: ['cat_dormitory'] },
        { keywords: ['wifi', 'eduroam', 'portal', 'password', 'login', 'texniki', 'sistem', 'техническ', 'пароль', 'hesab', 'şifrə', 'sifre'], matchIds: ['cat_technical'] },
        { keywords: ['transcript', 'certificate', 'arayış', 'arayis', 'sənəd', 'sened', 'diplom', 'справка', 'документ', 'транскрипт'], matchIds: ['cat_documents'] },
        { keywords: ['academic', 'course', 'credit', 'akademik', 'fənn', 'fenn', 'kredit', 'академическ', 'предмет', 'деканат'], matchIds: ['cat_academic'] },
      ];

      let bestMatchCat: CategoryInput | null = null;
      let matchedTokens: string[] = [];
      // Prioritize real Firestore category keywords configured by Admin
      for (const catObj of categories) {
        if (!Array.isArray(catObj.keywords) || catObj.keywords.length === 0) continue;
        const hits = catObj.keywords
          .map((kw) => String(kw || '').trim().toLowerCase())
          .filter((kw) => kw.length >= 2 && lower.includes(kw));
        if (hits.length > matchedTokens.length) {
          bestMatchCat = catObj;
          matchedTokens = Array.from(new Set(hits));
        }
      }
      if (matchedTokens.length === 0) {
        for (const grp of keywordGroups) {
          const hits = grp.keywords.filter((kw) => lower.includes(kw));
          if (hits.length > matchedTokens.length) {
            const catObj = categories.find((c) => grp.matchIds.includes(c.id));
            if (catObj) {
              bestMatchCat = catObj;
              matchedTokens = hits;
            }
          }
        }
      }

      const urgencyHints = ['sabah', 'təcili', 'tecili', 'bu gün', 'bu gun', 'urgent', 'tomorrow', 'asap', 'срочно', 'завтра', 'deadline'];
      const urgentHits = urgencyHints.filter((kw) => lower.includes(kw));
      const allKeywords = Array.from(new Set([...matchedTokens, ...urgentHits])).slice(0, 6);
      const suggestedPriority = urgentHits.length > 0 ? 'high' : 'normal';
      const detectedLang = /[а-яё]{3,}/i.test(combined)
        ? 'RU'
        : /\b(the|and|for|need|please|request|certificate|tuition|exam)\b/i.test(combined)
        ? 'EN'
        : 'AZ';
      const matchedFaq = findMatchingFaqs(combined, faqs)[0] || null;

      const confidenceThreshold =
        typeof req.body?.confidenceThreshold === 'number'
          ? Math.max(30, Math.min(95, req.body.confidenceThreshold))
          : 65;

      // Deterministic honest confidence: only computed when real keyword hits match
      const fallbackConfidence =
        matchedTokens.length >= 2
          ? Math.min(89, 72 + matchedTokens.length * 5 + (urgentHits.length ? 4 : 0))
          : matchedTokens.length === 1
          ? 68 + (urgentHits.length ? 4 : 0)
          : null;

      const missingTipFallback =
        combined.length < 30
          ? language === 'en'
            ? 'Tip: Adding dates, student ID, or specific course/document names helps route faster.'
            : language === 'ru'
            ? 'Совет: укажите даты, студенческий ID или название документа для более быстрой обработки.'
            : 'Tövsiyə: Tarix, tələbə ID və ya konkret sənəd/fənn adını qeyd etməyiniz sürətli baxışa kömək edir.'
          : '';

      if (!aiClient) {
        const chosen = bestMatchCat || findBestCategoryFallback(combined, categories);
        res.json({
          mode: 'faq_fallback',
          suggestedCategoryId: chosen?.id || '',
          suggestedDepartmentName: chosen?.departmentName || '',
          priority: suggestedPriority,
          confidence: fallbackConfidence,
          detectedKeywords: allKeywords,
          detectedLanguage: detectedLang,
          autoRoutable: typeof fallbackConfidence === 'number' && fallbackConfidence >= confidenceThreshold && Boolean(chosen?.departmentId),
          needsHumanReview: fallbackConfidence === null || fallbackConfidence < confidenceThreshold,
          similarFaqQuestion: matchedFaq?.question || '',
          similarFaqAnswer: matchedFaq?.answer || '',
          reason:
            allKeywords.length > 0
              ? language === 'en'
                ? `Detected keywords: ${allKeywords.join(', ')}. You can change the department manually if needed.`
                : language === 'ru'
                ? `Найденные слова: ${allKeywords.join(', ')}. При необходимости вы можете изменить отдел вручную.`
                : `Tapılan sözlər: ${allKeywords.join(', ')}. Səhv görürsünüzsə, şöbəni özünüz dəyişə bilərsiniz.`
              : '',
          missingDetailsTip: missingTipFallback,
          isSuggestionOnly: true,
        });
        return;
      }

      const categoryList = categories
        .map((c) => {
          const kw = Array.isArray(c.keywords) && c.keywords.length > 0 ? ` | keywords="${c.keywords.slice(0, 15).join(', ')}"` : '';
          return `- id=${c.id} | az="${c.nameAz}" | en="${c.nameEn}" | ru="${c.nameRu}" | dept="${c.departmentName || c.departmentId}"${kw}`;
        })
        .join('\n');

      const suggestCacheKey = buildAiCacheKey('suggest-category', [
        combined.toLowerCase(),
        language,
        confidenceThreshold,
        categories.map((c) => `${c.id}:${(c.keywords || []).slice(0, 8).join(',')}`),
      ]);
      const cachedSuggest = getCachedAiResponse(suggestCacheKey);
      if (cachedSuggest) {
        recordAiUsage('/api/ai/suggest-category', 'cache_hit', 0, { note: '5m TTL cache hit' });
        console.info(`[Gemini API] CACHE_HIT endpoint=/api/ai/suggest-category model=${GEMINI_MODEL}`);
        res.json({ ...cachedSuggest, cached: true });
        return;
      }

      const interaction = await withGeminiRetry('/api/ai/suggest-category', () =>
        aiClient.interactions.create(
          {
            model: GEMINI_MODEL,
            input: `Text: ${combined}\n\nAvailable Categories:\n${categoryList}`,
            system_instruction: `Classify the university student request into one category ID from the available list.
Return strict JSON in ${getLangLabel(language)}:
- suggestedCategoryId: exact id from list (or empty string if totally unclear)
- topic: short 3-7 word request title in ${getLangLabel(language)}
- summary: concise 1-sentence summary of the student's issue in ${getLangLabel(language)}
- priority: one of "low", "normal", "high", "urgent"
- confidence: integer 0-98 reflecting honest certainty based ONLY on clarity of the input (0 if completely unclear)
- detectedKeywords: up to 5 actual keywords/phrases copied from the student's text
- reason: 1 short sentence explaining which words/intent matched
- missingDetailsTip: brief tip if helpful detail is missing, else empty string`,
            generation_config: { thinking_level: 'low' },
            store: false,
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: {
                type: 'object',
                properties: {
                  suggestedCategoryId: { type: 'string' },
                  topic: { type: 'string' },
                  summary: { type: 'string' },
                  priority: { type: 'string' },
                  confidence: { type: 'number' },
                  detectedKeywords: { type: 'array', items: { type: 'string' } },
                  reason: { type: 'string' },
                  missingDetailsTip: { type: 'string' },
                },
                required: ['suggestedCategoryId', 'topic', 'summary', 'priority', 'confidence', 'detectedKeywords', 'reason', 'missingDetailsTip'],
              },
            },
          },
          { timeout: 15000, maxRetries: 0 }
        )
      );

      const parsed = JSON.parse(interaction.output_text?.trim() || '{}') as {
        suggestedCategoryId?: string;
        topic?: string;
        summary?: string;
        priority?: string;
        confidence?: number;
        detectedKeywords?: string[];
        reason?: string;
        missingDetailsTip?: string;
      };
      const matched = categories.find((c) => c.id === parsed.suggestedCategoryId) || bestMatchCat;
      const numericConfidence =
        typeof parsed.confidence === 'number' && parsed.confidence > 0
          ? Math.max(10, Math.min(98, Math.round(parsed.confidence)))
          : fallbackConfidence;
      const finalKeywords =
        Array.isArray(parsed.detectedKeywords) && parsed.detectedKeywords.length > 0
          ? parsed.detectedKeywords.slice(0, 6)
          : allKeywords;
      const finalPriority =
        parsed.priority === 'low' || parsed.priority === 'normal' || parsed.priority === 'high' || parsed.priority === 'urgent'
          ? parsed.priority
          : suggestedPriority;

      const suggestPayload = {
        mode: 'gemini_live',
        suggestedCategoryId: matched?.id || '',
        suggestedDepartmentName: matched?.departmentName || '',
        topic: typeof parsed.topic === 'string' ? parsed.topic.trim().slice(0, 140) : '',
        summary: typeof parsed.summary === 'string' ? parsed.summary.trim().slice(0, 260) : '',
        priority: finalPriority,
        confidence: numericConfidence,
        detectedKeywords: finalKeywords,
        detectedLanguage: detectedLang,
        autoRoutable: typeof numericConfidence === 'number' && numericConfidence >= confidenceThreshold && Boolean(matched?.departmentId),
        needsHumanReview: numericConfidence === null || numericConfidence < confidenceThreshold,
        similarFaqQuestion: matchedFaq?.question || '',
        similarFaqAnswer: matchedFaq?.answer || '',
        reason: parsed.reason || '',
        missingDetailsTip: parsed.missingDetailsTip || missingTipFallback,
        isSuggestionOnly: true,
      };
      setCachedAiResponse(suggestCacheKey, suggestPayload);
      res.json(suggestPayload);
    } catch (err) {
      sendAiErrorResponse(res, err, 'AI category suggestion error', language, '/api/ai/suggest-category');
    }
  });

  // Leadership Analytics AI Summary & Q&A (admin only, grounded in computed database metrics)
  app.post('/api/ai/analytics-summary', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    let language: 'az' | 'en' | 'ru' = 'az';
    try {
      const callerRole = req.authUser ? await getCallerRoleWithUserToken(req.authUser) : 'student';
      if (callerRole !== 'admin') {
        res.status(403).json({ error: 'Administrator access required for leadership analytics AI' });
        return;
      }

      const question = typeof req.body?.question === 'string' ? req.body.question.trim().slice(0, 600) : '';
      const rawLanguage = req.body?.language;
      language = rawLanguage === 'en' || rawLanguage === 'ru' ? rawLanguage : 'az';
      const metrics = req.body?.metrics && typeof req.body.metrics === 'object' ? req.body.metrics : {};

      if (!question) {
        res.status(400).json({ error: 'Question is required' });
        return;
      }

      const total = Number(metrics.totalTickets || 0);
      const slaPct = Number(metrics.slaCompliancePct ?? 100);
      const avgHrs = Number(metrics.avgResolutionHours || 0);
      const autoPct = Number(metrics.autoRoutedPct || 0);
      const escalated = Number(metrics.escalatedCount || 0);
      const topDepts = Array.isArray(metrics.topDepartments) ? metrics.topDepartments : [];
      const topDeptText = topDepts.length
        ? topDepts.slice(0, 3).map((d: { name?: string; count?: number }) => `${d.name} (${d.count})`).join(', ')
        : '—';

      if (!aiClient) {
        const reply =
          language === 'en'
            ? `Live summary across ${total} recorded requests: SLA compliance is ${slaPct}%, average resolution is ${avgHrs}h, auto-routing is ${autoPct}%, and ${escalated} requests are escalated/overdue. Busiest departments: ${topDeptText}.`
            : language === 'ru'
            ? `Сводка по ${total} обращениям: соблюдение SLA — ${slaPct}%, среднее время ответа — ${avgHrs} ч., автомаршрутизация — ${autoPct}%, эскалировано/просрочено — ${escalated}. Наиболее загруженные отделы: ${topDeptText}.`
            : `Hazırkı ${total} müraciət üzrə canlı göstəricilər: SLA-ya uyğun cavab ${slaPct}%, orta cavab müddəti ${avgHrs} saat, avtomatik yönləndirmə ${autoPct}%, eskalasiya/gecikmə sayı ${escalated}. Ən çox yük düşən şöbələr: ${topDeptText}.`;
        res.json({
          mode: 'faq_fallback',
          reply,
          sourceLabel: language === 'en' ? 'Source: live analytics, last 8 weeks' : language === 'ru' ? 'Источник: аналитика, 8 недель' : 'Mənbə: analitika, son 8 həftə',
        });
        return;
      }

      const analyticsCacheKey = buildAiCacheKey('analytics-summary', [
        question.toLowerCase(),
        language,
        total,
        slaPct,
        avgHrs,
        autoPct,
        escalated,
      ]);
      const cachedAnalytics = getCachedAiResponse(analyticsCacheKey);
      if (cachedAnalytics) {
        recordAiUsage('/api/ai/analytics-summary', 'cache_hit', 0, { note: '5m TTL cache hit' });
        console.info(`[Gemini API] CACHE_HIT endpoint=/api/ai/analytics-summary model=${GEMINI_MODEL}`);
        res.json({ ...cachedAnalytics, cached: true });
        return;
      }

      const interaction = await withGeminiRetry('/api/ai/analytics-summary', () =>
        aiClient.interactions.create(
          {
            model: GEMINI_MODEL,
            input: `Metrics JSON:\n${JSON.stringify(metrics, null, 2)}\n\nLeadership Question:\n${question}`,
            system_instruction: `You are the BduFlow Leadership Analytics AI assistant. Respond strictly in ${getLangLabel(
              language
            )}. Explain insights and actionable staffing/SLA recommendations using ONLY the exact numbers provided in Metrics JSON. Never invent numbers or external facts. Keep the response concise (2-4 sentences).`,
            generation_config: { thinking_level: 'low' },
            store: false,
          },
          { timeout: 15000, maxRetries: 0 }
        )
      );

      const analyticsPayload = {
        mode: 'gemini_live',
        reply: interaction.output_text?.trim() || '',
        sourceLabel:
          language === 'en'
            ? 'Source: live analytics, last 8 weeks'
            : language === 'ru'
            ? 'Источник: аналитика, 8 недель'
            : 'Mənbə: analitika, son 8 həftə',
      };
      setCachedAiResponse(analyticsCacheKey, analyticsPayload);
      res.json(analyticsPayload);
    } catch (err) {
      sendAiErrorResponse(res, err, 'Analytics AI error', language, '/api/ai/analytics-summary');
    }
  });

  // Employee AI Assistant (staff/admin only: summarize, draft_response, missing_info, check_duplicates)
  app.post('/api/ai/employee-assistant', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    let language: 'az' | 'en' | 'ru' = 'az';
    try {
      const callerRole = req.authUser ? await getCallerRoleWithUserToken(req.authUser) : 'student';
      if (callerRole !== 'employee' && callerRole !== 'admin') {
        res.status(403).json({ error: 'University staff authorization required' });
        return;
      }

      const action = typeof req.body?.action === 'string' ? req.body.action : 'summarize';
      const allowedActions = new Set(['summarize', 'draft_response', 'missing_info', 'check_duplicates']);
      if (!allowedActions.has(action)) {
        res.status(400).json({ error: 'Unsupported assistant action' });
        return;
      }
      const rawLanguage = req.body?.language;
      language = rawLanguage === 'en' || rawLanguage === 'ru' ? rawLanguage : 'az';
      const ticket = req.body?.ticket && typeof req.body.ticket === 'object' ? req.body.ticket : null;
      const faqs = Array.isArray(req.body?.faqs) ? (req.body.faqs as FaqInput[]).slice(0, 20) : [];
      const recentTitles = Array.isArray(req.body?.recentTitles) ? req.body.recentTitles.slice(0, 25) : [];

      if (!ticket) {
        res.status(400).json({ error: 'Ticket context required' });
        return;
      }

      if (callerRole === 'employee' && typeof ticket.id === 'string' && ticket.id.trim()) {
        const hasTicketAccess = await verifyTicketReadAccessWithUserToken(
          ticket.id.trim(),
          req.authUser?.idToken || ''
        );
        if (!hasTicketAccess) {
          res.status(403).json({ error: 'Access denied for this request' });
          return;
        }
      }

      const matchedFaqs = findMatchingFaqs(`${ticket.title || ''} ${ticket.description || ''}`, faqs);

      if (!aiClient) {
        let output = '';
        if (action === 'summarize') {
          output =
            language === 'en'
              ? `Summary (Fallback): "${ticket.title}" — ${String(ticket.description || '').slice(0, 220)}...`
              : language === 'ru'
              ? `Краткое содержание: "${ticket.title}" — ${String(ticket.description || '').slice(0, 220)}...`
              : `Qısa xülasə: "${ticket.title}" — ${String(ticket.description || '').slice(0, 220)}...`;
        } else if (action === 'draft_response') {
          const faqHint = matchedFaqs[0]?.answer || '';
          output =
            language === 'en'
              ? `Dear ${ticket.studentName || 'Student'},\n\nThank you for your request (${ticket.ticketNumber}). ${faqHint || 'Our department is reviewing your inquiry and will update you shortly.'}\n\nBest regards,\n${ticket.departmentName || 'University Services'}`
              : language === 'ru'
              ? `Уважаемый(ая) ${ticket.studentName || 'студент'},\n\nБлагодарим за обращение (${ticket.ticketNumber}). ${faqHint || 'Ваш запрос принят в работу профильным отделом.'}\n\nС уважением,\n${ticket.departmentName || 'Университетская служба'}`
              : `Hörmətli ${ticket.studentName || 'tələbə'},\n\n${ticket.ticketNumber} nömrəli müraciətiniz üçün təşəkkür edirik. ${faqHint || 'Müraciətiniz şöbəmiz tərəfindən nəzərdən keçirilir və yaxın zamanda rəsmi cavab təqdim olunacaq.'}\n\nHörmətlə,\n${ticket.departmentName || 'Universitet Xidməti'}`;
        } else if (action === 'missing_info') {
          output =
            language === 'en'
              ? 'Check whether student ID, semester/academic period, and supporting receipt or official form are attached.'
              : language === 'ru'
              ? 'Проверьте наличие студенческого билета, семестра и подтверждающих документов.'
              : 'Tələbə bileti nömrəsi, semestr/tədris dövrü və təsdiqedici sənədin (qəbz/arayış) əlavə edilib-edilmədiyini yoxlayın.';
        } else {
          const words = String(ticket.title || '').toLowerCase().split(/\s+/).filter((w: string) => w.length > 3);
          const dupes = recentTitles.filter((t: { id?: string; ticketNumber?: string; title?: string }) =>
            t.id !== ticket.id && words.some((w: string) => String(t.title || '').toLowerCase().includes(w))
          );
          output = dupes.length
            ? dupes.map((d: { ticketNumber?: string; title?: string }) => `${d.ticketNumber}: ${d.title}`).join('\n')
            : language === 'en'
            ? 'No similar requests detected in current queue.'
            : language === 'ru'
            ? 'Похожие обращения в текущей очереди не найдены.'
            : 'Hazırkı növbədə oxşar müraciət aşkar edilmədi.';
        }

        res.json({
          mode: 'faq_fallback',
          output,
          matchedFaqs: matchedFaqs.map((f) => ({ id: f.id, title: f.title })),
          isSuggestionOnly: true,
        });
        return;
      }

      const faqContext = matchedFaqs.map((f) => `[FAQ:${f.id}] Q: ${f.question}\nA: ${f.answer}`).join('\n\n');
      const dupContext = recentTitles
        .filter((t: { id?: string }) => t.id !== ticket.id)
        .map((t: { ticketNumber?: string; title?: string }) => `${t.ticketNumber}: ${t.title}`)
        .join('\n');

      const empCacheKey = buildAiCacheKey('employee-assistant', [
        action,
        language,
        String(ticket.id || ticket.ticketNumber || ''),
        String(ticket.title || ''),
        String(ticket.description || '').slice(0, 600),
      ]);
      const cachedEmp = getCachedAiResponse(empCacheKey);
      if (cachedEmp) {
        recordAiUsage('/api/ai/employee-assistant', 'cache_hit', 0, { note: '5m TTL cache hit' });
        console.info(`[Gemini API] CACHE_HIT endpoint=/api/ai/employee-assistant model=${GEMINI_MODEL}`);
        res.json({ ...cachedEmp, cached: true });
        return;
      }

      const interaction = await withGeminiRetry('/api/ai/employee-assistant', () =>
        aiClient.interactions.create(
          {
            model: GEMINI_MODEL,
            input: `Action: ${action}\nTicket Number: ${ticket.ticketNumber}\nStudent: ${ticket.studentName}\nCategory: ${ticket.categoryName}\nDepartment: ${ticket.departmentName}\nTitle: ${ticket.title}\nDescription: ${String(ticket.description || '').slice(0, 1500)}\n\nMatched Approved FAQs:\n${faqContext || 'None'}\n\nOther Recent Tickets:\n${dupContext || 'None'}`,
            system_instruction: `You are an internal assistant for university employees in BduFlow. Respond in ${getLangLabel(
              language
            )}. Depending on the requested action (summarize, draft_response, missing_info, check_duplicates), provide a concise, professional draft or analysis. Never invent university regulations, fees, or deadlines. Clearly note that output is an AI suggestion requiring employee review before sending.`,
            generation_config: { thinking_level: 'low' },
            store: false,
          },
          { timeout: 15000, maxRetries: 0 }
        )
      );

      const empPayload = {
        mode: 'gemini_live',
        output: interaction.output_text || '',
        matchedFaqs: matchedFaqs.map((f) => ({ id: f.id, title: f.title })),
        isSuggestionOnly: true,
      };
      setCachedAiResponse(empCacheKey, empPayload);
      res.json(empPayload);
    } catch (err) {
      sendAiErrorResponse(res, err, 'Employee AI assistant error', language, '/api/ai/employee-assistant');
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`BduFlow server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start BduFlow server:', err);
  process.exit(1);
});
