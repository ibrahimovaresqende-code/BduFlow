import type { FaqArticle, KnowledgeArticleStatus, KnowledgeEntryType, Language } from '../types';

export interface KbCategoryDefinition {
  id: string;
  nameAz: string;
  nameEn: string;
  nameRu: string;
  linkedCategoryId: string;
  defaultDepartmentId: string;
}

export const KB_CATEGORIES: KbCategoryDefinition[] = [
  {
    id: 'kb_scholarship',
    nameAz: 'Təqaüd',
    nameEn: 'Scholarship',
    nameRu: 'Стипендии',
    linkedCategoryId: 'cat_scholarship',
    defaultDepartmentId: 'dept_scholarship',
  },
  {
    id: 'kb_academic_rules',
    nameAz: 'Təhsil və akademik qaydalar',
    nameEn: 'Education & Academic Rules',
    nameRu: 'Образование и академические правила',
    linkedCategoryId: 'cat_academic',
    defaultDepartmentId: 'dept_academic',
  },
  {
    id: 'kb_exams',
    nameAz: 'İmtahanlar',
    nameEn: 'Exams',
    nameRu: 'Экзамены',
    linkedCategoryId: 'cat_exam',
    defaultDepartmentId: 'dept_exam',
  },
  {
    id: 'kb_student_card',
    nameAz: 'Tələbə bileti',
    nameEn: 'Student ID Card',
    nameRu: 'Студенческий билет',
    linkedCategoryId: 'cat_student_card',
    defaultDepartmentId: 'dept_student_services',
  },
  {
    id: 'kb_documents',
    nameAz: 'Sənədlər və arayışlar',
    nameEn: 'Documents & Certificates',
    nameRu: 'Документы и справки',
    linkedCategoryId: 'cat_documents',
    defaultDepartmentId: 'dept_records',
  },
  {
    id: 'kb_faculties',
    nameAz: 'Fakültələr və ixtisaslar',
    nameEn: 'Faculties & Majors',
    nameRu: 'Факультеты и специальности',
    linkedCategoryId: 'cat_academic',
    defaultDepartmentId: 'dept_academic',
  },
  {
    id: 'kb_departments',
    nameAz: 'Universitet şöbələri',
    nameEn: 'University Departments',
    nameRu: 'Отделы университета',
    linkedCategoryId: 'cat_other',
    defaultDepartmentId: 'dept_general',
  },
  {
    id: 'kb_tuition',
    nameAz: 'Təhsil haqqı',
    nameEn: 'Tuition Fees',
    nameRu: 'Оплата обучения',
    linkedCategoryId: 'cat_tuition',
    defaultDepartmentId: 'dept_finance',
  },
  {
    id: 'kb_student_services',
    nameAz: 'Tələbə xidmətləri',
    nameEn: 'Student Services',
    nameRu: 'Студенческие услуги',
    linkedCategoryId: 'cat_dormitory',
    defaultDepartmentId: 'dept_student_services',
  },
  {
    id: 'kb_faq',
    nameAz: 'Tez-tez verilən suallar',
    nameEn: 'Frequently Asked Questions',
    nameRu: 'Часто задаваемые вопросы',
    linkedCategoryId: 'cat_other',
    defaultDepartmentId: 'dept_general',
  },
];

const LEGACY_CATEGORY_TO_KB: Record<string, string> = {
  cat_scholarship: 'kb_scholarship',
  cat_academic: 'kb_academic_rules',
  cat_exam: 'kb_exams',
  cat_student_card: 'kb_student_card',
  cat_documents: 'kb_documents',
  cat_tuition: 'kb_tuition',
  cat_dormitory: 'kb_student_services',
  cat_technical: 'kb_student_services',
  cat_other: 'kb_faq',
};

export function resolveKbCategoryKey(article: Pick<FaqArticle, 'category' | 'categoryId'>): string {
  const raw = (article.category || '').trim();
  if (raw) {
    const byId = KB_CATEGORIES.find((c) => c.id === raw);
    if (byId) return byId.id;
    const lower = raw.toLowerCase();
    const byLabel = KB_CATEGORIES.find(
      (c) =>
        c.nameAz.toLowerCase() === lower ||
        c.nameEn.toLowerCase() === lower ||
        c.nameRu.toLowerCase() === lower
    );
    if (byLabel) return byLabel.id;
  }
  return LEGACY_CATEGORY_TO_KB[article.categoryId] || 'kb_faq';
}

export function getKbCategoryLabel(categoryKey: string, lang: Language): string {
  const found = KB_CATEGORIES.find((c) => c.id === categoryKey);
  if (!found) return categoryKey || '—';
  if (lang === 'en') return found.nameEn;
  if (lang === 'ru') return found.nameRu;
  return found.nameAz;
}

export function getKbArticleStatus(article: Pick<FaqArticle, 'status' | 'isPublished'>): KnowledgeArticleStatus {
  if (article.status === 'draft' || article.status === 'published' || article.status === 'archived') {
    return article.status;
  }
  return article.isPublished ? 'published' : 'draft';
}

export function getKbArticleContent(article: Pick<FaqArticle, 'content' | 'answer'>): string {
  return (article.content && article.content.trim()) || article.answer || '';
}

export function isKbArticlePublished(article: Pick<FaqArticle, 'status' | 'isPublished'>): boolean {
  return article.isPublished === true && getKbArticleStatus(article) === 'published';
}

export function isKbArticleVerified(article: Pick<FaqArticle, 'verifiedBy'>): boolean {
  return Boolean(article.verifiedBy && String(article.verifiedBy).trim().length > 0);
}

/** Strict chatbot gate: only published AND admin-verified entries may be used as official university facts. */
export function isKbArticleEligibleForChatbot(
  article: Pick<FaqArticle, 'status' | 'isPublished' | 'verifiedBy'>
): boolean {
  return isKbArticlePublished(article) && isKbArticleVerified(article);
}

export function normalizeKeywords(input: string | string[] | undefined): string[] {
  const rawList = Array.isArray(input)
    ? input
    : typeof input === 'string'
    ? input.split(/[,\n;]+/)
    : [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of rawList) {
    const clean = item.trim().toLowerCase().slice(0, 60);
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= 20) break;
  }
  return out;
}

const KB_SYNONYM_GROUPS: string[][] = [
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

export interface VerifiedKbSearchHit {
  article: FaqArticle;
  score: number;
  matchedTerms: string[];
}

export function searchVerifiedKnowledgeBase(
  queryText: string,
  articles: FaqArticle[],
  maxResults = 4
): VerifiedKbSearchHit[] {
  const eligible = articles.filter(isKbArticleEligibleForChatbot);
  const lower = queryText.trim().toLowerCase();
  if (!lower || eligible.length === 0) return [];

  const words = lower
    .split(/[^a-zəöüğçşıа-яё0-9]+/i)
    .filter((w) => w.length >= 3);

  const expanded = new Set<string>(words);
  for (const w of words) {
    for (const group of KB_SYNONYM_GROUPS) {
      if (group.some((g) => w.includes(g) || g.includes(w))) {
        group.forEach((s) => expanded.add(s.toLowerCase()));
      }
    }
  }

  const hits: VerifiedKbSearchHit[] = [];
  for (const article of eligible) {
    const title = (article.title || '').toLowerCase();
    const question = (article.question || '').toLowerCase();
    const body = getKbArticleContent(article).toLowerCase();
    const categoryText = `${article.category || ''} ${getKbCategoryLabel(resolveKbCategoryKey(article), 'az')} ${getKbCategoryLabel(resolveKbCategoryKey(article), 'en')} ${getKbCategoryLabel(resolveKbCategoryKey(article), 'ru')}`.toLowerCase();
    const docs = (article.requiredDocuments || '').toLowerCase();
    const kwList = (article.keywords || []).map((k) => k.toLowerCase());

    let score = 0;
    const matchedTerms: string[] = [];

    if (lower.length >= 4 && (title.includes(lower) || question.includes(lower))) {
      score += 10;
    }

    for (const term of expanded) {
      const isDirect = words.includes(term);
      const kwMatch = kwList.some((k) => k === term || k.includes(term) || term.includes(k));
      if (kwMatch) {
        score += isDirect ? 5 : 3;
        matchedTerms.push(term);
      } else if (title.includes(term) || question.includes(term)) {
        score += isDirect ? 4 : 2;
        matchedTerms.push(term);
      } else if (categoryText.includes(term)) {
        score += isDirect ? 3 : 2;
        matchedTerms.push(term);
      } else if (body.includes(term) || docs.includes(term)) {
        score += isDirect ? 2 : 1;
        matchedTerms.push(term);
      }
    }

    if (score >= 2) {
      hits.push({
        article,
        score,
        matchedTerms: Array.from(new Set(matchedTerms)).slice(0, 6),
      });
    }
  }

  hits.sort((a, b) => b.score - a.score);
  return hits.slice(0, maxResults);
}

export interface InitialKbArticleSeed {
  id: string;
  title: string;
  question: string;
  content: string;
  category: string;
  categoryId: string;
  keywords: string[];
  language: Language;
  entryType: KnowledgeEntryType;
  requiredDocuments?: string;
  deadlineNote?: string;
  departmentId: string;
  officialSource: string;
  status: KnowledgeArticleStatus;
}

/** Curated starter Knowledge Base covering all 10 BduFlow categories (seeded only via explicit Admin action). */
export const INITIAL_KB_ARTICLES: InitialKbArticleSeed[] = [
  {
    id: 'kb_seed_scholarship_az',
    title: 'Akademik təqaüd növləri və təyin edilmə qaydaları',
    question: 'Təqaüd siyahısına düşmək və ya təqaüd məbləğini dəqiqləşdirmək üçün hansı qaydalar tətbiq olunur?',
    content: 'Bakı Dövlət Universitetində akademik təqaüd semestr imtahan nəticələrinə (ÜOMG və fənlər üzrə ballara) əsasən təyin olunur. Əlaçı, həvəsləndirici və adi təqaüd növləri üzrə siyahılar hər semestrin əvvəlində Təqaüd Şöbəsi tərəfindən yenilənir. Siyahıda uyğunsuzluq gördükdə BduFlow-da "Təqaüd məsələləri" kateqoriyası üzrə müraciət yaradın.',
    category: 'kb_scholarship',
    categoryId: 'cat_scholarship',
    keywords: ['təqaüd', 'stipendiya', 'əlaçı', 'üomg', 'siyahı', 'scholarship', 'стипендия'],
    language: 'az',
    entryType: 'procedure',
    requiredDocuments: 'Tələbə ID nömrəsi, fakültə və qrup məlumatı',
    deadlineNote: 'Semestr nəticələri təsdiqləndikdən sonra 10 iş günü ərzində',
    departmentId: 'dept_scholarship',
    officialSource: 'BDU Təqaüd Şöbəsi',
    status: 'published',
  },
  {
    id: 'kb_seed_academic_az',
    title: 'Akademik borc (kəsr) və kredit sistemi qaydaları',
    question: 'Fənn üzrə akademik borc yarandıqda təkrar qeydiyyat və kredit bərpası necə aparılır?',
    content: 'Bolonya kredit sisteminə əsasən tələbə fənni mənimsəmədikdə alt qrup və ya yay semestri vasitəsilə həmin fənni yenidən dinləyə bilər. Akademik məzuniyyət, köçürülmə və fənn seçimi sualları üçün Akademik İşlər Şöbəsinə müraciət göndərilməlidir.',
    category: 'kb_academic_rules',
    categoryId: 'cat_academic',
    keywords: ['akademik', 'kredit', 'kəsr', 'fənn', 'yay semestri', 'academic', 'академический'],
    language: 'az',
    entryType: 'procedure',
    requiredDocuments: 'Tələbə ID nömrəsi və müvafiq fənnin adı',
    departmentId: 'dept_academic',
    officialSource: 'BDU Tədrisin Təşkili və Akademik İşlər Şöbəsi',
    status: 'published',
  },
  {
    id: 'kb_seed_exams_az',
    title: 'İmtahan nəticələrinə apelyasiya müraciəti',
    question: 'İmtahan nəticəm ilə razılaşmadıqda apelyasiya sorğusunu necə və nə vaxt göndərməliyəm?',
    content: 'İmtahan nəticəsi rəsmi olaraq elan edildikdən sonra müəyyən edilmiş müddət ərzində "İmtahan nəticələri və apelyasiya" kateqoriyası ilə müraciət yaradın. Fənnin adını, imtahan tarixini və əsaslandırılmış izahatınızı qeyd edin; sorğu birbaşa İmtahan Şöbəsinə yönləndirilir.',
    category: 'kb_exams',
    categoryId: 'cat_exam',
    keywords: ['imtahan', 'apelyasiya', 'qiymət', 'bal', 'sessiya', 'exam', 'appeal', 'экзамен'],
    language: 'az',
    entryType: 'deadline',
    requiredDocuments: 'Fənnin adı, imtahan tarixi və əsaslandırılmış izahat',
    deadlineNote: 'Nəticələr elan edildikdən sonra 24 saat ərzində',
    departmentId: 'dept_exam',
    officialSource: 'BDU İmtahan Şöbəsi',
    status: 'published',
  },
  {
    id: 'kb_seed_card_az',
    title: 'Tələbə biletinin alınması və bərpası',
    question: 'Tələbə biletimi itirdikdə və ya zədələndikdə yenisini almaq üçün nə etməliyəm?',
    content: 'BduFlow kabinetindən "Tələbə bileti məsələləri" kateqoriyasını seçərək müraciət göndərin və şəxsiyyət vəsiqənizin surətini əlavə edin. Tələbə Xidmətləri Mərkəzi biletin hazır olma tarixini müraciət yazışmasında bildirəcək.',
    category: 'kb_student_card',
    categoryId: 'cat_student_card',
    keywords: ['tələbə bileti', 'bilet', 'kart', 'itirmək', 'bərpa', 'student card', 'студенческий билет'],
    language: 'az',
    entryType: 'document_guide',
    requiredDocuments: 'Şəxsiyyət vəsiqəsinin surəti və 3x4 fotoşəkil',
    deadlineNote: 'Standart hazırlıq müddəti: 3–5 iş günü',
    departmentId: 'dept_student_services',
    officialSource: 'Tələbə Xidmətləri Mərkəzi',
    status: 'published',
  },
  {
    id: 'kb_seed_documents_az',
    title: 'Təhsil haqqında arayış və akademik transkript sifarişi',
    question: 'Rəsmi təhsil arayışı və ya transkript əldə etmək üçün müraciət qaydası necədir?',
    content: 'BduFlow-da "Rəsmi sənədlər və arayışlar" kateqoriyasını seçib sənədin növünü (arayış, transkript, diplom əlavəsi), dilini (AZ/EN/RU) və təqdim olunacaq qurumu qeyd edin. Sənəd Qeydiyyat və Arxiv Şöbəsi tərəfindən hazırlanır.',
    category: 'kb_documents',
    categoryId: 'cat_documents',
    keywords: ['arayış', 'transkript', 'sənəd', 'diplom', 'möhür', 'certificate', 'transcript', 'справка'],
    language: 'az',
    entryType: 'document_guide',
    requiredDocuments: 'Şəxsiyyət vəsiqəsi məlumatı və təqdim olunacaq qurumun adı',
    deadlineNote: 'Standart SLA icra müddəti: 48 saat',
    departmentId: 'dept_records',
    officialSource: 'BDU Qeydiyyat və Arxiv Şöbəsi',
    status: 'published',
  },
  {
    id: 'kb_seed_faculties_az',
    title: 'Fakültələr, ixtisaslar və dekanat koordinasiyası',
    question: 'Fakültə üzrə ixtisas dəyişikliyi və ya dekanat arayışları üçün hara müraciət edilir?',
    content: 'BDU-da Tətbiqi riyaziyyat və kibernetika, Fizika, Kimya, Biologiya, Hüquq, Tarix, Filologiya, Jurnalistika, Beynəlxalq münasibətlər və iqtisadiyyat və digər fakültələr fəaliyyət göstərir. İxtisas üzrə akademik sənədlər və fakültəarası köçürülmə sorğuları Akademik İşlər Şöbəsi vasitəsilə müvafiq dekanatla razılaşdırılır.',
    category: 'kb_faculties',
    categoryId: 'cat_academic',
    keywords: ['fakültə', 'ixtisas', 'dekanat', 'köçürülmə', 'faculty', 'major', 'факультет'],
    language: 'az',
    entryType: 'faq',
    departmentId: 'dept_academic',
    officialSource: 'BDU Tədris Hissəsi',
    status: 'published',
  },
  {
    id: 'kb_seed_departments_az',
    title: 'Universitetin əsas xidmət şöbələri və müraciət kanalları',
    question: 'BduFlow vasitəsilə hansı universitet şöbələrinə müraciət etmək mümkündür?',
    content: 'BduFlow-da Maliyyə, Təqaüd, Akademik İşlər, İmtahan, Tələbə Xidmətləri, Yataqxana, İT Departamenti, Qeydiyyat və Arxiv, eləcə də Ümumi Müraciətlər şöbələri birbaşa inteqrasiya olunub. Hər bir şöbənin otaq nömrəsi, e-poçtu və iş saatları Bilik Bazası bölməsindəki "Şöbə kataloqu" düyməsi ilə görünür.',
    category: 'kb_departments',
    categoryId: 'cat_other',
    keywords: ['şöbə', 'əlaqə', 'otaq', 'iş saatı', 'dekanat', 'department', 'contact', 'отдел'],
    language: 'az',
    entryType: 'faq',
    departmentId: 'dept_general',
    officialSource: 'BDU Rəsmi Xidmət Kataloqu',
    status: 'published',
  },
  {
    id: 'kb_seed_tuition_az',
    title: 'Təhsil haqqı ödənişinin yoxlanılması və qəbz təsdiqi',
    question: 'Təhsil haqqını ödədikdən sonra ödəniş portalda nə vaxt əks olunur?',
    content: 'Bank və ya onlayn ödənişdən sonra maliyyə balansının yenilənməsi adətən 1–2 iş günü çəkir. Ödəniş 48 saat ərzində əks olunmazsa, qəbzi (PDF/JPG) əlavə edərək "Təhsil haqqı və ödəniş məsələləri" kateqoriyası ilə Maliyyə Şöbəsinə müraciət göndərin.',
    category: 'kb_tuition',
    categoryId: 'cat_tuition',
    keywords: ['təhsil haqqı', 'ödəniş', 'qəbz', 'balans', 'bank', 'tuition', 'payment', 'оплата'],
    language: 'az',
    entryType: 'procedure',
    requiredDocuments: 'Ödəniş qəbzi (PDF/JPG) və tələbə ID nömrəsi',
    deadlineNote: 'Semestr qeydiyyatı bağlanmazdan ən azı 2 iş günü əvvəl',
    departmentId: 'dept_finance',
    officialSource: 'BDU Maliyyə Şöbəsi',
    status: 'published',
  },
  {
    id: 'kb_seed_services_az',
    title: 'Yataqxana, Wi-Fi və tələbə portalı xidmətləri',
    question: 'Tələbə yataqxanasına yerləşmə və ya eduroam Wi-Fi şifrəsi üçün necə müraciət edim?',
    content: 'Yataqxana yerləşdirilməsi və məişət sorğuları "Yataqxana məsələləri" kateqoriyası ilə Yataqxana Şöbəsinə, eduroam Wi-Fi və portal giriş şifrəsinin bərpası isə "Texniki problemlər" kateqoriyası ilə İT Departamentinə yönləndirilir.',
    category: 'kb_student_services',
    categoryId: 'cat_dormitory',
    keywords: ['yataqxana', 'wi-fi', 'eduroam', 'portal', 'şifrə', 'xidmət', 'dormitory', 'общежитие'],
    language: 'az',
    entryType: 'procedure',
    departmentId: 'dept_student_services',
    officialSource: 'Tələbə Xidmətləri və İT Departamenti',
    status: 'published',
  },
  {
    id: 'kb_seed_faq_az',
    title: 'BduFlow müraciət izləmə və qiymətləndirmə qaydaları',
    question: 'Göndərdiyim müraciətin statusunu necə izləyirəm və həll olunduqdan sonra necə qiymətləndirirəm?',
    content: 'Hər bir müraciətə unikal izləmə nömrəsi (məs. BDU-2026-XXXXXX) verilir. "Müraciətlərim" bölməsindən statusu (Göndərildi, İcradadır, Əlavə məlumat tələb olunur, Həll edildi) real vaxtda izləyə, sənəd əlavə edə və yekunda xidməti 1–5 ulduzla qiymətləndirə bilərsiniz.',
    category: 'kb_faq',
    categoryId: 'cat_other',
    keywords: ['status', 'izləmə', 'müraciət', 'qiymətləndirmə', 'sla', 'faq', 'track', 'обращение'],
    language: 'az',
    entryType: 'faq',
    departmentId: 'dept_general',
    officialSource: 'BduFlow Platforma Təlimatı',
    status: 'published',
  },
  {
    id: 'kb_seed_documents_en',
    title: 'Requesting an Official Enrollment Certificate (EN)',
    question: 'How do I request an official enrollment verification or academic transcript in English?',
    content: 'Submit a request under "Official documents" specifying the language (EN/AZ/RU), target institution, and student ID. Records Department processes verified requests within the standard 48-hour SLA window.',
    category: 'kb_documents',
    categoryId: 'cat_documents',
    keywords: ['certificate', 'transcript', 'enrollment', 'official', 'document', 'arayış'],
    language: 'en',
    entryType: 'document_guide',
    requiredDocuments: 'Student ID and target institution details',
    deadlineNote: 'Standard SLA: 48 hours',
    departmentId: 'dept_records',
    officialSource: 'BSU Records Department',
    status: 'published',
  },
  {
    id: 'kb_seed_documents_ru',
    title: 'Получение официальной справки об обучении (RU)',
    question: 'Как заказать официальную справку с места учебы или транскрипт на русском языке?',
    content: 'Создайте обращение в категории «Официальные документы и справки», указав язык документа, место предъявления и номер студенческого билета. Отдел документации рассмотрит заявку в стандартный срок SLA (48 часов).',
    category: 'kb_documents',
    categoryId: 'cat_documents',
    keywords: ['справка', 'транскрипт', 'документ', 'обучение', 'certificate', 'arayış'],
    language: 'ru',
    entryType: 'document_guide',
    requiredDocuments: 'Номер студенческого билета и место предъявления',
    deadlineNote: 'Стандартный срок SLA: 48 часов',
    departmentId: 'dept_records',
    officialSource: 'Отдел документации БГУ',
    status: 'published',
  },
];
