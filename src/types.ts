export type Language = 'az' | 'en' | 'ru';

export type UserRole = 'student' | 'employee' | 'admin';

export type PriorityLevel = 'low' | 'normal' | 'high' | 'urgent';

export type TicketStatus =
  | 'submitted'
  | 'received'
  | 'in_progress'
  | 'additional_info_required'
  | 'forwarded'
  | 'answered'
  | 'resolved'
  | 'rejected';

export interface NotificationPrefs {
  inAppMessages: boolean;
  statusUpdates: boolean;
  slaWarnings: boolean;
  emailAlerts: boolean;
}

export interface UserProfile {
  uid: string;
  email: string;
  fullName: string;
  role: UserRole;
  isActive: boolean;
  studentId?: string;
  faculty?: string;
  specialization?: string;
  studyYear?: string;
  departmentId?: string;
  assignedCategories?: string[];
  jobTitle?: string;
  phone?: string;
  preferredLang: Language;
  notificationPrefs?: NotificationPrefs;
  themePref?: 'warm' | 'crisp';
  createdAt: any;
  updatedAt: any;
}

export interface StudentProfile {
  uid: string;
  email: string;
  fullName: string;
  studentId?: string;
  faculty?: string;
  specialization?: string;
  studyYear?: string;
  phone?: string;
  preferredLang: Language;
  isActive: boolean;
  createdAt: any;
  updatedAt: any;
}

export interface EmployeeRecord {
  uid: string;
  email: string;
  fullName: string;
  departmentId: string;
  departmentName?: string;
  assignedCategories?: string[];
  jobTitle?: string;
  isActive: boolean;
  createdAt: any;
  updatedAt: any;
}

export interface AdminRecord {
  uid: string;
  email: string;
  fullName?: string;
  isActive: boolean;
  createdAt: any;
}

export interface EmployeeInvite {
  email: string;
  fullName: string;
  departmentId: string;
  departmentName?: string;
  assignedCategories?: string[];
  jobTitle?: string;
  isActive: boolean;
  createdAt: any;
  updatedAt: any;
}

export interface Department {
  id: string;
  code: string;
  nameAz: string;
  nameEn: string;
  nameRu: string;
  descriptionAz?: string;
  descriptionEn?: string;
  descriptionRu?: string;
  contactEmail?: string;
  contactPhone?: string;
  officeLocation?: string;
  workingHours?: string;
  isActive: boolean;
  createdAt: any;
  updatedAt: any;
}

export interface Category {
  id: string;
  nameAz: string;
  nameEn: string;
  nameRu: string;
  descriptionAz?: string;
  descriptionEn?: string;
  descriptionRu?: string;
  departmentId: string;
  defaultAssigneeUid?: string;
  defaultAssigneeName?: string;
  keywords?: string[];
  defaultPriority: PriorityLevel;
  slaHours: number;
  isActive: boolean;
  createdAt: any;
  updatedAt: any;
}

export interface DepartmentCategoryMapping {
  categoryId: string;
  departmentId: string;
  defaultPriority: PriorityLevel;
  slaHours: number;
  isActive: boolean;
}

export interface SlaPolicy {
  id: string;
  priority: PriorityLevel;
  categoryId: string;
  targetHours: number;
  warningThresholdPercent: number;
  description?: string;
  isActive: boolean;
  updatedAt: any;
}

export interface Ticket {
  id: string;
  ticketNumber: string;
  studentUid: string;
  studentName: string;
  studentEmail?: string;
  studentNumber?: string;
  studentFaculty?: string;
  contactEmail?: string;
  contactPhone?: string;
  additionalFields?: Record<string, string>;
  isConfidential: boolean;
  title: string;
  description: string;
  categoryId: string;
  categoryName?: string;
  departmentId: string;
  departmentName?: string;
  assignedEmployeeUid: string;
  assignedEmployeeName?: string;
  urgency: PriorityLevel;
  priority: PriorityLevel;
  status: TicketStatus;
  slaTargetHours: number;
  slaDeadlineAt: any;
  resolvedAt?: any;
  ratingScore?: number | null;
  ratingComment?: string | null;
  ratedAt?: any;
  aiSuggestedCategoryId?: string;
  autoRouted?: boolean;
  needsHumanReview?: boolean;
  aiConfidence?: number | null;
  detectedKeywords?: string[];
  routingReason?: string;
  isDemo?: boolean;
  createdAt: any;
  updatedAt: any;
}

export interface TicketMessage {
  id: string;
  ticketId: string;
  senderUid: string;
  senderName: string;
  senderRole: UserRole;
  messageType: 'student_reply' | 'employee_response' | 'info_request' | 'internal_note';
  body: string;
  isInternal: boolean;
  attachmentFileId?: string;
  attachmentName?: string;
  attachmentMimeType?: string;
  attachmentSizeBytes?: number;
  createdAt: any;
}

export interface Conversation {
  id: string;
  ticketId: string;
  ticketNumber: string;
  ticketTitle: string;
  ticketStatus: TicketStatus;
  studentUid: string;
  studentName: string;
  departmentId: string;
  departmentName?: string;
  assignedEmployeeUid: string;
  assignedEmployeeName?: string;
  lastMessageText: string;
  lastSenderUid: string;
  lastSenderName: string;
  lastSenderRole: UserRole;
  lastMessageAt: any;
  unreadForStudent: number;
  unreadForStaff: number;
  studentLastReadAt?: any;
  staffLastReadAt?: any;
  isActive: boolean;
  createdAt: any;
  updatedAt: any;
}

export interface TicketAttachment {
  id: string;
  ticketId: string;
  uploaderUid: string;
  uploaderName: string;
  uploaderRole: UserRole;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  fileId: string;
  createdAt: any;
}

export interface TicketHistory {
  id: string;
  ticketId: string;
  previousStatus: string;
  newStatus: string;
  changedByUid: string;
  changedByName: string;
  changedByRole: UserRole;
  note?: string;
  forwardedToDepartmentId?: string;
  forwardedToDepartmentName?: string;
  createdAt: any;
}

export interface NotificationItem {
  id: string;
  recipientUid: string;
  actorUid: string;
  ticketId?: string;
  ticketNumber?: string;
  type: string;
  titleAz: string;
  titleEn: string;
  titleRu: string;
  bodyAz: string;
  bodyEn: string;
  bodyRu: string;
  isRead: boolean;
  createdAt: any;
}

export interface RatingRecord {
  id: string;
  ticketId: string;
  ticketNumber: string;
  studentUid: string;
  departmentId: string;
  departmentName?: string;
  score: number;
  comment?: string;
  createdAt: any;
}

export type KnowledgeEntryType = 'faq' | 'procedure' | 'document_guide' | 'deadline';
export type KnowledgeArticleStatus = 'draft' | 'published' | 'archived';

export interface FaqArticle {
  id: string;
  title: string;
  question: string;
  answer: string;
  content?: string;
  category?: string;
  categoryId: string;
  keywords?: string[];
  language: Language;
  status?: KnowledgeArticleStatus;
  entryType?: KnowledgeEntryType;
  requiredDocuments?: string;
  deadlineNote?: string;
  departmentId?: string;
  officialSource?: string;
  isPublished: boolean;
  createdBy?: string;
  verifiedBy?: string | null;
  verifiedAt?: any;
  createdAt: any;
  updatedAt: any;
}

export interface AuditLog {
  id: string;
  actorUid: string;
  actorName: string;
  actorRole: UserRole;
  action: string;
  targetType: string;
  targetId: string;
  details?: string;
  createdAt: any;
}

export interface Announcement {
  id: string;
  titleAz: string;
  titleEn: string;
  titleRu: string;
  bodyAz: string;
  bodyEn: string;
  bodyRu: string;
  targetRole: 'all' | 'student' | 'employee';
  severity: 'info' | 'warning';
  isActive: boolean;
  createdAt: any;
}

export interface PublicStats {
  totalRequests: number;
  resolvedRequests: number;
  activeDepartments: number;
  isDemoSeeded?: boolean;
  updatedAt?: any;
}

export interface PlatformSettings {
  id: string;
  autoRouteConfidenceThreshold: number;
  defaultSlaHours: number;
  enableDuplicateDetection: boolean;
  enableAiDrafts: boolean;
  updatedAt?: any;
}

export interface ResponseTemplate {
  id: string;
  title: string;
  departmentId: string;
  categoryId?: string;
  language: Language;
  body: string;
  createdByUid: string;
  createdAt: any;
  updatedAt: any;
}

export interface AiSuggestion {
  id: string;
  userUid: string;
  ticketId?: string;
  suggestionType: 'category' | 'draft' | 'summary' | 'faq';
  inputExcerpt?: string;
  outputText: string;
  suggestedCategoryId?: string;
  createdAt: any;
}

export type AiChatTopic =
  | 'scholarship_payment'
  | 'exam_grading'
  | 'student_card'
  | 'certificates_documents'
  | 'academic_affairs'
  | 'departments'
  | 'request_tracking'
  | 'technical_support'
  | 'general_info';

export type AiChatIntent =
  | 'faq_answer'
  | 'track_request'
  | 'prepare_request'
  | 'department_info'
  | 'unverified_fallback';

export type AiChatFeedback = 'helpful' | 'unhelpful';

export interface AiChatRequestDraft {
  title: string;
  description: string;
  categoryId: string;
  departmentId?: string;
  departmentName?: string;
  priority: PriorityLevel;
  missingInfoQuestions?: string[];
}

export interface AiChatSession {
  id: string;
  userUid: string;
  title: string;
  language: Language;
  lastMessagePreview: string;
  messageCount: number;
  createdAt: any;
  updatedAt: any;
}

export interface AiChatMessageRecord {
  id: string;
  sessionId: string;
  userUid: string;
  role: 'user' | 'assistant';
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
  submittedTicketId?: string;
  submittedTicketNumber?: string;
  feedback?: AiChatFeedback | null;
  createdAt: any;
}

export interface AiUsageEndpointStats {
  endpoint: string;
  totalRequests: number;
  liveGeminiCalls: number;
  cacheHits: number;
  rateLimitErrors: number;
  otherErrors: number;
  lastCalledAt: string | null;
}

export interface AiUsageRecentEvent {
  timestamp: string;
  endpoint: string;
  outcome: 'success' | 'cache_hit' | 'rate_limit' | 'error';
  durationMs: number;
  note?: string;
}

export interface AiUsageStatsSnapshot {
  date: string;
  model: string;
  aiConfigured: boolean;
  dailyQuotaLimitEstimate: number;
  totalRequests: number;
  liveGeminiCalls: number;
  successCount: number;
  cacheHits: number;
  rateLimitErrors: number;
  dailyQuotaHits: number;
  temporaryRateLimitHits: number;
  otherErrors: number;
  cooldownActive: boolean;
  cooldownRemainingSeconds: number;
  lastErrorMessage: string | null;
  lastErrorAt: string | null;
  byEndpoint: AiUsageEndpointStats[];
  recentEvents: AiUsageRecentEvent[];
}
