import type { Category, Department, PriorityLevel, SlaPolicy } from '../types';

export interface CanonicalDepartmentSeed extends Omit<Department, 'createdAt' | 'updatedAt'> {}

export interface CanonicalCategorySeed extends Omit<Category, 'createdAt' | 'updatedAt' | 'departmentId'> {
  preferredDepartmentId: string;
  preferredDepartmentCode: string;
  /** Alternative historic or short names used only for idempotent duplicate detection */
  matchAliasesAz: string[];
  matchAliasesEn: string[];
}

export type CanonicalSlaPolicySeed = Omit<SlaPolicy, 'updatedAt'>;

export const INITIAL_DEPARTMENTS: CanonicalDepartmentSeed[] = [
  {
    id: 'dept_finance',
    code: 'FIN',
    nameAz: 'Maliyyə Şöbəsi',
    nameEn: 'Finance Department',
    nameRu: 'Финансовый отдел',
    descriptionAz: 'Təhsil haqqı, ödəniş qəbzləri və maliyyə məsələləri',
    descriptionEn: 'Tuition fees, payment verification, and billing',
    descriptionRu: 'Вопросы оплаты обучения и финансовых расчетов',
    contactEmail: 'finance@bdu.edu.az',
    contactPhone: '+994 12 539 01 12',
    officeLocation: 'Əsas bina, otaq 114',
    workingHours: 'B.e - Cümə, 09:00 - 18:00',
    isActive: true,
  },
  {
    id: 'dept_scholarship',
    code: 'SCH',
    nameAz: 'Təqaüd Şöbəsi',
    nameEn: 'Scholarship Department',
    nameRu: 'Отдел стипендий',
    descriptionAz: 'Dövlət və xüsusi təqaüd proqramları',
    descriptionEn: 'State and merit scholarship administration',
    descriptionRu: 'Назначение и выплата стипендий',
    contactEmail: 'scholarship@bdu.edu.az',
    contactPhone: '+994 12 539 02 18',
    officeLocation: 'Əsas bina, otaq 204',
    workingHours: 'B.e - Cümə, 09:00 - 18:00',
    isActive: true,
  },
  {
    id: 'dept_academic',
    code: 'ACA',
    nameAz: 'Akademik İşlər Şöbəsi',
    nameEn: 'Academic Affairs',
    nameRu: 'Учебный отдел',
    descriptionAz: 'Fənn qeydiyyatı, kreditlər və dərs cədvəli',
    descriptionEn: 'Course registration, credits, and curriculum',
    descriptionRu: 'Регистрация на дисциплины, кредиты и учебный план',
    contactEmail: 'academic@bdu.edu.az',
    contactPhone: '+994 12 539 03 40',
    officeLocation: 'Əsas bina, otaq 301',
    workingHours: 'B.e - Cümə, 09:00 - 18:00',
    isActive: true,
  },
  {
    id: 'dept_exam',
    code: 'EXM',
    nameAz: 'İmtahan Şöbəsi',
    nameEn: 'Examination Department',
    nameRu: 'Экзаменационный отдел',
    descriptionAz: 'İmtahan nəticələri, apelyasiya və kəsrlər',
    descriptionEn: 'Exam scores, grade appeals, and retakes',
    descriptionRu: 'Результаты экзаменов, апелляции и пересдачи',
    contactEmail: 'exams@bdu.edu.az',
    contactPhone: '+994 12 539 04 55',
    officeLocation: '2 saylı tədris korpusu, otaq 105',
    workingHours: 'B.e - Cümə, 09:00 - 18:00',
    isActive: true,
  },
  {
    id: 'dept_student_services',
    code: 'STS',
    nameAz: 'Tələbə Xidmətləri',
    nameEn: 'Student Services',
    nameRu: 'Студенческая служба',
    descriptionAz: 'Tələbə biletləri, kampus girişi və sosial dəstək',
    descriptionEn: 'Student ID cards, campus access, and support',
    descriptionRu: 'Студенческие билеты, пропуска и поддержка',
    contactEmail: 'students@bdu.edu.az',
    contactPhone: '+994 12 539 05 10',
    officeLocation: 'Tələbə mərkəzi, 1-ci mərtəbə',
    workingHours: 'B.e - Cümə, 09:00 - 18:00',
    isActive: true,
  },
  {
    id: 'dept_dormitory',
    code: 'DRM',
    nameAz: 'Yataqxana Şöbəsi',
    nameEn: 'Dormitory Department',
    nameRu: 'Отдел общежитий',
    descriptionAz: 'Yataqxana yerləşdirilməsi və məişət sorğuları',
    descriptionEn: 'Student housing allocation and maintenance',
    descriptionRu: 'Заселение в общежитие и бытовые вопросы',
    contactEmail: 'dormitory@bdu.edu.az',
    contactPhone: '+994 12 539 06 20',
    officeLocation: 'Tələbə şəhərciyi, inzibati bina',
    workingHours: 'B.e - Cümə, 09:00 - 17:30',
    isActive: true,
  },
  {
    id: 'dept_it',
    code: 'ITD',
    nameAz: 'İT Departamenti',
    nameEn: 'IT Department',
    nameRu: 'ИТ-отдел',
    descriptionAz: 'Tələbə portalı, Wi-Fi və korporativ e-poçt',
    descriptionEn: 'Campus portal access, Wi-Fi, and email accounts',
    descriptionRu: 'Доступ к порталу, Wi-Fi и университетской почте',
    contactEmail: 'ithelp@bdu.edu.az',
    contactPhone: '+994 12 539 07 77',
    officeLocation: '1 saylı korpus, otaq 412',
    workingHours: 'B.e - Şənbə, 09:00 - 18:00',
    isActive: true,
  },
  {
    id: 'dept_records',
    code: 'REC',
    nameAz: 'Qeydiyyat və Arxiv Şöbəsi',
    nameEn: 'Records Department',
    nameRu: 'Отдел документации и архива',
    descriptionAz: 'Rəsmi arayışlar, transkript və diplom əlavələri',
    descriptionEn: 'Official transcripts, enrollment certificates, and archives',
    descriptionRu: 'Официальные справки, транскрипты и архивные выписки',
    contactEmail: 'records@bdu.edu.az',
    contactPhone: '+994 12 539 08 15',
    officeLocation: 'Əsas bina, otaq 102',
    workingHours: 'B.e - Cümə, 09:00 - 18:00',
    isActive: true,
  },
  {
    id: 'dept_general',
    code: 'GEN',
    nameAz: 'Ümumi Müraciətlər Şöbəsi',
    nameEn: 'General Requests Department',
    nameRu: 'Отдел общих обращений',
    descriptionAz: 'Digər universitet sorğuları və ümumi məsləhət',
    descriptionEn: 'General university inquiries and coordination',
    descriptionRu: 'Прочие университетские запросы и консультации',
    contactEmail: 'info@bdu.edu.az',
    contactPhone: '+994 12 539 00 01',
    officeLocation: 'Əsas bina, məlumat masası',
    workingHours: 'B.e - Cümə, 09:00 - 18:00',
    isActive: true,
  },
];

export const INITIAL_CATEGORIES: CanonicalCategorySeed[] = [
  {
    id: 'cat_scholarship',
    nameAz: 'Təqaüd və maliyyə məsələləri',
    nameEn: 'Scholarship and financial aid',
    nameRu: 'Стипендии и финансовые вопросы',
    descriptionAz: 'Dövlət, sosial və adlı təqaüdlərin təyin edilməsi, ödəniş gecikmələri və maliyyə yardımı sorğuları.',
    descriptionEn: 'State, social, and merit scholarships, payout delays, and financial aid inquiries.',
    descriptionRu: 'Назначение государственных, социальных и именных стипендий, задержки выплат и материальная помощь.',
    preferredDepartmentId: 'dept_scholarship',
    preferredDepartmentCode: 'SCH',
    keywords: ['təqaüd', 'teqaud', 'stipendiya', 'maliyyə', 'scholarship', 'stipend', 'financial aid', 'стипендия', 'выплата'],
    defaultPriority: 'normal',
    slaHours: 48,
    isActive: true,
    matchAliasesAz: ['Təqaüd məsələləri', 'Təqaüd və maliyyə məsələləri'],
    matchAliasesEn: ['Scholarship issues', 'Scholarship and financial aid'],
  },
  {
    id: 'cat_exam',
    nameAz: 'İmtahan və qiymətləndirmə',
    nameEn: 'Exams and grading',
    nameRu: 'Экзамены и оценивание',
    descriptionAz: 'İmtahan cədvəli, nəticələr, bal yoxlanılması, apelyasiya və təkrar imtahan sorğuları.',
    descriptionEn: 'Exam schedules, grades, score verification, appeals, and retake requests.',
    descriptionRu: 'Расписание экзаменов, оценки, проверка баллов, апелляции и пересдачи.',
    preferredDepartmentId: 'dept_exam',
    preferredDepartmentCode: 'EXM',
    keywords: ['imtahan', 'qiymət', 'qiymet', 'apelyasiya', 'bal', 'kəsr', 'exam', 'grade', 'appeal', 'retake', 'экзамен', 'оценка', 'апелляция'],
    defaultPriority: 'high',
    slaHours: 24,
    isActive: true,
    matchAliasesAz: ['İmtahan nəticələri və apelyasiya', 'İmtahan və qiymətləndirmə'],
    matchAliasesEn: ['Exam results', 'Exams and grading'],
  },
  {
    id: 'cat_academic',
    nameAz: 'Akademik məsələlər',
    nameEn: 'Academic matters',
    nameRu: 'Академические вопросы',
    descriptionAz: 'Fənn seçimi, kreditlər, dərs cədvəli, akademik məzuniyyət və ixtisas qaydaları.',
    descriptionEn: 'Course enrollment, credits, timetables, academic leave, and curriculum rules.',
    descriptionRu: 'Выбор дисциплин, кредиты, расписание занятий, академический отпуск и учебный план.',
    preferredDepartmentId: 'dept_academic',
    preferredDepartmentCode: 'ACA',
    keywords: ['akademik', 'fənn', 'fenn', 'kredit', 'cədvəl', 'dekanat', 'məzuniyyət', 'academic', 'course', 'credit', 'timetable', 'академический', 'предмет', 'кредит'],
    defaultPriority: 'normal',
    slaHours: 48,
    isActive: true,
    matchAliasesAz: ['Akademik suallar', 'Akademik məsələlər'],
    matchAliasesEn: ['Academic questions', 'Academic matters'],
  },
  {
    id: 'cat_student_card',
    nameAz: 'Tələbə bileti',
    nameEn: 'Student ID card',
    nameRu: 'Студенческий билет',
    descriptionAz: 'Yeni tələbə biletinin alınması, itirilmiş biletin bərpası və kampus giriş kartları.',
    descriptionEn: 'Issuing a new student ID card, replacing a lost card, and campus access.',
    descriptionRu: 'Получение нового студенческого билета, восстановление утерянного и пропуск в кампус.',
    preferredDepartmentId: 'dept_student_services',
    preferredDepartmentCode: 'STS',
    keywords: ['tələbə bileti', 'telebe bileti', 'bilet', 'kart', 'itirilmiş', 'bərpa', 'student card', 'id card', 'campus card', 'студенческий', 'билет', 'карта'],
    defaultPriority: 'normal',
    slaHours: 48,
    isActive: true,
    matchAliasesAz: ['Tələbə bileti məsələləri', 'Tələbə bileti'],
    matchAliasesEn: ['Student card issues', 'Student ID card'],
  },
  {
    id: 'cat_documents',
    nameAz: 'Arayış və sənədlər',
    nameEn: 'Certificates and documents',
    nameRu: 'Справки и документы',
    descriptionAz: 'Təhsil haqqında rəsmi arayış, transkript, diplom əlavəsi və arxiv sənədləri.',
    descriptionEn: 'Official enrollment certificates, transcripts, diploma supplements, and archives.',
    descriptionRu: 'Официальные справки об обучении, транскрипты, приложения к диплому и архив.',
    preferredDepartmentId: 'dept_records',
    preferredDepartmentCode: 'REC',
    keywords: ['arayış', 'arayis', 'sənəd', 'sened', 'transkript', 'diplom', 'arxiv', 'certificate', 'transcript', 'document', 'справка', 'документ', 'транскрипт'],
    defaultPriority: 'normal',
    slaHours: 48,
    isActive: true,
    matchAliasesAz: ['Rəsmi sənədlər və arayışlar', 'Arayış və sənədlər'],
    matchAliasesEn: ['Official documents', 'Certificates and documents'],
  },
  {
    id: 'cat_tuition',
    nameAz: 'Təhsil haqqı',
    nameEn: 'Tuition fee',
    nameRu: 'Оплата обучения',
    descriptionAz: 'Təhsil haqqı ödənişləri, ödəniş qəbzlərinin təsdiqi, borclar və hissəli ödəniş.',
    descriptionEn: 'Tuition payments, receipt verification, balances, and installment requests.',
    descriptionRu: 'Оплата обучения, подтверждение квитанций, задолженности и рассрочка платежа.',
    preferredDepartmentId: 'dept_finance',
    preferredDepartmentCode: 'FIN',
    keywords: ['təhsil haqqı', 'tehsil haqqi', 'ödəniş', 'odenis', 'qəbz', 'borc', 'mühasibat', 'tuition', 'payment', 'fee', 'receipt', 'оплата', 'обучение', 'квитанция'],
    defaultPriority: 'high',
    slaHours: 24,
    isActive: true,
    matchAliasesAz: ['Təhsil haqqı və ödəniş məsələləri', 'Təhsil haqqı'],
    matchAliasesEn: ['Tuition and payment issues', 'Tuition fee'],
  },
  {
    id: 'cat_dormitory',
    nameAz: 'Yataqxana',
    nameEn: 'Dormitory',
    nameRu: 'Общежитие',
    descriptionAz: 'Yataqxanaya yerləşmə, otaq dəyişikliyi və məişət/təmir müraciətləri.',
    descriptionEn: 'Dormitory placement, room transfers, and housing maintenance requests.',
    descriptionRu: 'Заселение в общежитие, смена комнаты и бытовые/ремонтные заявки.',
    preferredDepartmentId: 'dept_dormitory',
    preferredDepartmentCode: 'DRM',
    keywords: ['yataqxana', 'otaq', 'yerləşmə', 'təmir', 'kampus', 'dorm', 'dormitory', 'room', 'housing', 'общежитие', 'комната', 'заселение'],
    defaultPriority: 'high',
    slaHours: 36,
    isActive: true,
    matchAliasesAz: ['Yataqxana məsələləri', 'Yataqxana'],
    matchAliasesEn: ['Dormitory issues', 'Dormitory'],
  },
  {
    id: 'cat_technical',
    nameAz: 'Texniki dəstək',
    nameEn: 'Technical support',
    nameRu: 'Техническая поддержка',
    descriptionAz: 'Tələbə portalına giriş, şifrə bərpası, korporativ e-poçt və Eduroam/Wi-Fi problemləri.',
    descriptionEn: 'Portal login issues, password resets, corporate email, and campus Wi-Fi support.',
    descriptionRu: 'Вход в портал, сброс пароля, корпоративная почта и проблемы с Wi-Fi.',
    preferredDepartmentId: 'dept_it',
    preferredDepartmentCode: 'ITD',
    keywords: ['texniki', 'portal', 'şifrə', 'sifre', 'giriş', 'wifi', 'eduroam', 'e-poçt', 'login', 'password', 'email', 'technical', 'технический', 'пароль', 'портал'],
    defaultPriority: 'urgent',
    slaHours: 12,
    isActive: true,
    matchAliasesAz: ['Texniki problemlər', 'Texniki dəstək'],
    matchAliasesEn: ['Technical problems', 'Technical support'],
  },
  {
    id: 'cat_other',
    nameAz: 'Digər müraciətlər',
    nameEn: 'Other requests',
    nameRu: 'Другие обращения',
    descriptionAz: 'Yuxarıdakı kateqoriyalara uyğun gəlməyən ümumi universitet sualları və təkliflər.',
    descriptionEn: 'General university questions and suggestions not covered by other categories.',
    descriptionRu: 'Общие университетские вопросы и предложения, не входящие в другие категории.',
    preferredDepartmentId: 'dept_general',
    preferredDepartmentCode: 'GEN',
    keywords: ['digər', 'diger', 'ümumi', 'təklif', 'sual', 'other', 'general', 'feedback', 'другое', 'общее', 'предложение'],
    defaultPriority: 'low',
    slaHours: 72,
    isActive: true,
    matchAliasesAz: ['Digər müraciətlər'],
    matchAliasesEn: ['Other requests'],
  },
];

export const INITIAL_SLA_POLICIES: CanonicalSlaPolicySeed[] = [
  { id: 'sla_low', priority: 'low', categoryId: 'all', targetHours: 72, warningThresholdPercent: 75, description: 'Low urgency standard queue', isActive: true },
  { id: 'sla_normal', priority: 'normal', categoryId: 'all', targetHours: 48, warningThresholdPercent: 75, description: 'Standard university service SLA', isActive: true },
  { id: 'sla_high', priority: 'high', categoryId: 'all', targetHours: 24, warningThresholdPercent: 75, description: 'High priority exam, dorm, and tuition cases', isActive: true },
  { id: 'sla_urgent', priority: 'urgent', categoryId: 'all', targetHours: 12, warningThresholdPercent: 75, description: 'Urgent IT outages and critical access blocks', isActive: true },
];

export function normalizeCatalogLabel(value: string | undefined | null): string {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function findMatchingDepartment(
  seed: CanonicalDepartmentSeed,
  departments: Array<Pick<Department, 'id' | 'code' | 'nameAz' | 'nameEn'>>
): Pick<Department, 'id' | 'code' | 'nameAz' | 'nameEn'> | undefined {
  const targetCode = normalizeCatalogLabel(seed.code);
  const targetAz = normalizeCatalogLabel(seed.nameAz);
  const targetEn = normalizeCatalogLabel(seed.nameEn);
  return departments.find(
    (d) =>
      d.id === seed.id ||
      normalizeCatalogLabel(d.code) === targetCode ||
      normalizeCatalogLabel(d.nameAz) === targetAz ||
      normalizeCatalogLabel(d.nameEn) === targetEn
  );
}

function resolveRealDepartmentId(
  catSeed: CanonicalCategorySeed,
  verifiedDepartments: Array<Pick<Department, 'id' | 'code' | 'nameAz' | 'nameEn' | 'isActive'>>
): string {
  const prefCode = normalizeCatalogLabel(catSeed.preferredDepartmentCode);
  const byId = verifiedDepartments.find((d) => d.id === catSeed.preferredDepartmentId);
  if (byId) return byId.id;
  const byCode = verifiedDepartments.find((d) => normalizeCatalogLabel(d.code) === prefCode);
  if (byCode) return byCode.id;
  const generalDept = verifiedDepartments.find(
    (d) => (d.id === 'dept_general' || normalizeCatalogLabel(d.code) === 'gen') && d.isActive
  );
  if (generalDept) return generalDept.id;
  // Never invent a fake departmentId; empty string explicitly routes to Admin Review Queue
  return '';
}

function isCategoryAlreadyPresent(
  catSeed: CanonicalCategorySeed,
  existingCategories: Array<Pick<Category, 'id' | 'nameAz' | 'nameEn'>>
): boolean {
  const azSet = new Set(catSeed.matchAliasesAz.concat(catSeed.nameAz).map(normalizeCatalogLabel));
  const enSet = new Set(catSeed.matchAliasesEn.concat(catSeed.nameEn).map(normalizeCatalogLabel));
  return existingCategories.some(
    (c) =>
      c.id === catSeed.id ||
      azSet.has(normalizeCatalogLabel(c.nameAz)) ||
      enSet.has(normalizeCatalogLabel(c.nameEn))
  );
}

export interface CatalogSeedPlan {
  departmentsToCreate: CanonicalDepartmentSeed[];
  categoriesToCreate: Array<Omit<Category, 'createdAt' | 'updatedAt'>>;
  slaPoliciesToCreate: CanonicalSlaPolicySeed[];
  skippedDepartments: number;
  skippedCategories: number;
  skippedSlaPolicies: number;
  inactiveExistingCategories: number;
}

export interface CatalogSeedResult {
  departmentsCreated: number;
  categoriesCreated: number;
  slaPoliciesCreated: number;
  skippedDepartments: number;
  skippedCategories: number;
  skippedSlaPolicies: number;
  inactiveExistingCategories: number;
  publicStatsCreated?: boolean;
}

/**
 * Computes a strictly idempotent seed plan that:
 * 1. Never duplicates existing departments, categories, or SLA policies.
 * 2. Resolves every new category's `departmentId` strictly against real existing
 *    or simultaneously created departments (never inventing fake IDs).
 */
export function planInitialCatalogSeed(
  existingDepartments: Array<Pick<Department, 'id' | 'code' | 'nameAz' | 'nameEn' | 'isActive'>>,
  existingCategories: Array<Pick<Category, 'id' | 'nameAz' | 'nameEn' | 'isActive'>>,
  existingSlaPolicies: Array<Pick<SlaPolicy, 'id' | 'priority' | 'categoryId'>>,
  options?: { createMissingDepartments?: boolean }
): CatalogSeedPlan {
  const createMissingDepartments = options?.createMissingDepartments ?? true;

  const departmentsToCreate: CanonicalDepartmentSeed[] = [];
  let skippedDepartments = 0;

  if (createMissingDepartments) {
    for (const dept of INITIAL_DEPARTMENTS) {
      if (findMatchingDepartment(dept, existingDepartments)) {
        skippedDepartments += 1;
      } else {
        departmentsToCreate.push(dept);
      }
    }
  } else {
    skippedDepartments = INITIAL_DEPARTMENTS.length;
  }

  // Verified pool strictly contains existing real departments + newly planned real departments
  const verifiedDepartments = [
    ...existingDepartments,
    ...departmentsToCreate.map((d) => ({
      id: d.id,
      code: d.code,
      nameAz: d.nameAz,
      nameEn: d.nameEn,
      isActive: d.isActive,
    })),
  ];

  const categoriesToCreate: Array<Omit<Category, 'createdAt' | 'updatedAt'>> = [];
  let skippedCategories = 0;
  for (const cat of INITIAL_CATEGORIES) {
    if (isCategoryAlreadyPresent(cat, existingCategories)) {
      skippedCategories += 1;
    } else {
      const departmentId = resolveRealDepartmentId(cat, verifiedDepartments);
      categoriesToCreate.push({
        id: cat.id,
        nameAz: cat.nameAz,
        nameEn: cat.nameEn,
        nameRu: cat.nameRu,
        descriptionAz: cat.descriptionAz,
        descriptionEn: cat.descriptionEn,
        descriptionRu: cat.descriptionRu,
        departmentId,
        keywords: (cat.keywords || []).slice(0, 25).map((k) => k.trim().slice(0, 40)).filter(Boolean),
        defaultPriority: cat.defaultPriority as PriorityLevel,
        slaHours: cat.slaHours,
        isActive: true,
      });
    }
  }

  const existingSlaIds = new Set(existingSlaPolicies.map((p) => p.id));
  const existingDefaultPriorities = new Set(
    existingSlaPolicies.filter((p) => p.categoryId === 'all').map((p) => p.priority)
  );
  const slaPoliciesToCreate: CanonicalSlaPolicySeed[] = [];
  let skippedSlaPolicies = 0;
  for (const pol of INITIAL_SLA_POLICIES) {
    if (existingSlaIds.has(pol.id) || existingDefaultPriorities.has(pol.priority)) {
      skippedSlaPolicies += 1;
    } else {
      slaPoliciesToCreate.push(pol);
    }
  }

  const inactiveExistingCategories = existingCategories.filter((c) => !c.isActive).length;

  return {
    departmentsToCreate,
    categoriesToCreate,
    slaPoliciesToCreate,
    skippedDepartments,
    skippedCategories,
    skippedSlaPolicies,
    inactiveExistingCategories,
  };
}
