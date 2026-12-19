# BDUFLOW_SKILL.md — Master Engineering & Developer Guide

> **Qeyd (Platforma dəstəyi barədə):** Bu fayl BduFlow repozitoriyasının kökündə saxlanılan layihədaxili mühəndislik təlimatıdır. Google AI Studio mühiti native system skill-ləri yalnız öz daxili `/skills/system_skills/` qovluğundan yükləyir; bu fayl və `skills/bduflow-developer/SKILL.md` avtomatik native Skill quraşdırılması deyil, komanda və AI köməkçi üçün əsas layihə standartı sənədləridir.

---

## 1. Layihənin məqsədi və real arxitektura

**BduFlow** Bakı Dövlət Universitetinin tələbələri ilə məsul əməkdaşlar arasında müraciətlərin elektron formada qəbulu, avtomatik/əl ilə şöbəyə və məsul şəxsə yönləndirilməsi, cavablandırılması, SLA izlənməsi və real vaxt yazışması üçün vahid platformadır.

### Əsas texnologiyalar (mövcud, qorunmalı stack)
- **Frontend:** React 19, TypeScript 7, Vite 8, Tailwind CSS 4 (`@import "tailwindcss";`), `lucide-react`
- **Backend:** Express 4 (`server.ts`, `tsx server.ts` ilə dev rejimində port `3000`)
- **Authentication:** Firebase Authentication (Google `signInWithPopup` və Email/Password; `email_verified == true` məcburi qapısı)
- **Database:** Cloud Firestore Enterprise (`melodic-ruler-c7cvm`, DB ID: **`ai-studio-6a83718a-fff8-4df3-801b-56ccf5785e8e`**)
- **Server-side Token Verification:** `firebase-admin` yalnız `verifyIdToken()` üçün istifadə olunur (Starter Tier layihədə IAM/Admin Firestore icazəsi yoxdur)
- **AI:** `@google/genai` server tərəfdən (`server.ts`, model: `gemini-helium`), 5 dəqiqəlik in-memory cache, exponential backoff retry və daily quota cooldown ilə
- **Fayl yükləmə (cari vəziyyət):** Lokal server diski (`uploads/` + `uploads/_index.json`, `multer`, max 10 MB, PDF/DOCX/JPG/JPEG/PNG). **Firebase Storage SDK hələ inteqrasiya edilməyib** — istehsal/Cloud Run miqyasında miqrasiya planlaşdırılmalıdır.
- **Lokalizasiya:** `src/i18n/translations.ts` (`az`, `en`, `ru`)

### Əsas qovluq və fayl strukturu
- `src/App.tsx` — auth readiness gate, rol yönləndirməsi, sol naviqasiya, real-time bildiriş və çat listener-ləri
- `src/firebase.ts` — Firebase app, explicit `firestoreDatabaseId`, `auth`, `handleFirestoreError`, `testConnection`
- `src/types.ts` — bütün domen tipləri (`UserProfile`, `Ticket`, `Category`, `Department`, `Conversation`, `FaqArticle` və s.)
- `src/services/firestoreService.ts` — bütün Firestore CRUD, marşrutlaşdırma, `writeBatch`, real-time subscription və seed funksiyaları
- `src/constants/initialCatalog.ts` — 9 ilkin şöbə, 9 ilkin aktiv kateqoriya və 4 SLA siyasətinin idempotent seed planı
- `src/constants/knowledgeBase.ts` — ilkin bilik bazası (`INITIAL_KB_ARTICLES`) və yoxlama köməkçiləri
- `src/components/` — rol panelləri (`StudentOverviewDashboard`, `EmployeeOverview`, `AdminDashboard`, `TicketDetailPage`, `TicketListPanel`, `MessagesPanel`, `NotificationsPanel`, `ProfileSettingsPanel`, `AuthPages`, `LandingPage`, `NewRequestForm`, `ErrorBoundary`)
- `src/components/design-system/` — `RequestCreationCard`, `AIChatPanel`, `NavySidebar`, `EmployeeWidgets`, `AnalyticsWidgets`, `RequestWidgets`, `NavigationAndFeedback`
- `server.ts` — Express API route-ları (`/api/health`, `/api/notifications/email-status`, `/api/attachments*`, `/api/kb/search`, `/api/ai/*`)
- `firebase-blueprint.json` — 22 kolleksiya/subkolleksiya sxemi
- `firestore.rules` — sərtləşdirilmiş təhlükəsizlik qaydaları (`eslint.config.mjs` ilə `@firebase/eslint-plugin-security-rules`)
- `firestore.rules.test.ts` — 19 adversarial təhlükəsizlik ssenarisinin deklarativ spesifikasiyası
- `security_spec.md` — təhlükəsizlik spesifikasiyası

---

## 2. Kod yazma standartları (React & TypeScript)

1. Strict TypeScript istifadə et; yeni `any` tiplərindən çəkin.
2. Yalnız funksional komponentlər və React hook-ları istifadə et.
3. Styling yalnız Tailwind CSS ilə; ayrı CSS faylı və ya inline style yazma.
4. `window.alert`, `window.confirm`, `window.open` istifadə etmə — UI modal/banner göstər.
5. Bütün istifadəçi görünüşlərində `loading`, `empty` və `error` vəziyyətlərini açıq idarə et.
6. Böyük fayllarda (`firestoreService.ts`, `AdminDashboard.tsx`, `server.ts`) dəyişiklik edərkən yalnız tələb olunan hissəyə cərrahi düzəliş et; yeni böyük məntiq əlavə edərkən ayrıca modul yaratmağı nəzərdən keçir.
7. İstifadəçiyə heç vaxt xam JSON və ya daxili stack trace göstərmə — `formatTicketSubmitError()` kimi lokallaşdırılmış (AZ/EN/RU) mesajlardan istifadə et.
8. Test əməkdaş e-poçtlarını və ya şifrələri mənbə kodda hardcode etmə.

---

## 3. Firebase & Firestore qaydaları

1. Həmişə `getFirestore(app, firebaseConfig.firestoreDatabaseId)` istifadə et — `(default)` bazasına güvənmə.
2. Bütün Firestore `try/catch` bloklarında və `onSnapshot` error callback-lərində `handleFirestoreError(error, OperationType.*, path)` istifadə et.
3. Siyahı sorğularını həmişə `limit(...)` ilə məhdudlaşdır; sonsuz `onSnapshot` və ya `setInterval` polling yaratma.
4. Tarixləri həmişə `serverTimestamp()` və ya `Timestamp.fromDate(...)` formatında saxla.
5. Müraciət yaratma kimi çoxsənədli əməliyyatları atomik `writeBatch(db)` ilə icra et (`tickets` + `history` + `attachments` + `conversations` + `notifications`).
6. Yeni bir kolleksiya və ya sahə əlavə edərkən sinxron yenilə:
   1. `src/types.ts`
   2. `firebase-blueprint.json`
   3. `firestore.rules` (həm `hasAll`/`hasOnly`, həm də tip/uzunluq yoxlamaları)
   4. `src/services/firestoreService.ts` (payload sanitizasiyası)
7. `firestore.rules` dəyişikliyindən sonra mütləq:
   - `npx eslint firestore.rules` (0 xəta olmalıdır)
   - Rules deploy (`fax.DeployRules` və ya Firebase CLI)
8. **Starter Tier məhdudiyyəti:** Serverdən `firebase-admin` ilə Firestore-a yazmaq/oxumaq və ya Auth user yaratmaq IAM tələb etdiyi üçün mümkün deyil. İlkin seed və rol təyinatı adminin klient sessiyası vasitəsilə icra edilməlidir.
9. **Kvota səmərəliliyi:** Birbaşa `getDoc`/`getDocs` üstünlük ver; `onSnapshot` yalnız real vaxt çat, bildiriş və aktiv söhbət siyahısı üçün saxlanılmalıdır. Açıq snapshot listener-ləri `useEffect` cleanup-ında unsubscribe et.

---

## 4. Database dizaynı və kolleksiya xəritəsi

Mövcud BduFlow strukturunda təkrarlanan kolleksiyalar yaradılmır. İstənilən konseptual modelin real Firestore qarşılığı:

| Konseptual model | Real Firestore yolu | Qeyd |
|---|---|---|
| `users` | `users/{uid}` | Profil, rol (`student`/`employee`/`admin`), `assignedCategories` |
| `employees` | `employees/{uid}` | Aktiv əməkdaş icazəsi və `departmentId` (RBAC mənbəyi) |
| `employeeInvites` | `employee_invites/{emailLower}` | Müvəqqəti və ya real əməkdaş dəvətləri (hardcode yoxdur) |
| `admins` | `admins/{uid}` | Administrator icazə qeydləri |
| `departments` | `departments/{id}` | Universitet şöbələri (public read) |
| `categories` | `categories/{id}` | Müraciət kateqoriyaları + `defaultAssigneeUid` (public read) |
| `slaPolicies` | `sla_policies/{id}` | Prioritet/kateqoriya SLA hədəfləri |
| `tickets` | `tickets/{ticketId}` | Unikal `ticketNumber` (`BDU-YYYY-XXXXXXXX`), `studentUid`, `assignedEmployeeUid`, `status` |
| `ticketMessages` | `tickets/{ticketId}/messages/{messageId}` | Subkolleksiya; `isInternal` daxili qeydləri tələbədən gizlədir |
| `attachments` | `tickets/{ticketId}/attachments/{attachmentId}` | Metadata subkolleksiyası; fayl baytları hələ lokal `uploads/`-dadır |
| `ticketHistory` | `tickets/{ticketId}/history/{historyId}` | Hər status və yönləndirmə dəyişikliyinin dəyişməz tarixçəsi |
| `conversations` | `conversations/{ticketId}` | Real vaxt çat başlığı və oxunmamış sayğacları |
| `notifications` | `notifications/{id}` | Daxili bildirişlər (`isRead`, 3 dildə başlıq/mətn) |
| `ratings` | `ratings/{ticketId}` | Yalnız `resolved` müraciətə 1 dəfə 1–5 bal |
| `faq` / `knowledgeBase` | `faq_articles/{id}` | Vahid təsdiqlənmiş bilik bazası (`status`, `isPublished`, `verifiedBy`) |
| `auditLogs` | `audit_logs/{id}` | Dəyişməz əməliyyat jurnalı |
| Əlavə | `announcements/{id}`, `response_templates/{id}`, `ai_suggestions/{id}`, `ai_chat_sessions/{id}`, `ai_chat_sessions/{id}/messages/{id}`, `platform_meta/{public_stats\|settings}` | Sistem konfiqurasiyası və AI söhbət tarixçəsi |

### Müraciət statusları (standart snake_case enum)
`submitted` → `received` → `in_progress` → `additional_info_required` → `forwarded` → `answered` → `resolved` / `rejected`.

Hər status dəyişikliyində `tickets/{id}/history` qeydi və uyğun `notifications` sənədi yazılmalıdır.

---

## 5. Authentication, Authorization & Təhlükəsizlik

1. Bütün autentifikasiyalı əməliyyatlar `email_verified == true` tələb edir (həm `firestore.rules`, həm `server.ts` `requireAuth`).
2. Rol əsaslı giriş (`STUDENT`, `EMPLOYEE`, `ADMIN`) **həm frontend-də, həm Express backend-də, həm də `firestore.rules`-da** qorunur.
3. Heç bir istifadəçi öz `role`, `isActive`, `departmentId` və ya başqa tələbənin müraciətini dəyişə bilməz.
4. `isInternal: true` olan mesajlar tələbə üçün həm sorğuda, həm `firestore.rules`-da bloklanır.
5. `resolved` və ya `rejected` statuslu müraciətlərdə əməkdaş tərəfindən yenidən dəyişiklik bloklanır (yalnız admin/qiymətləndirmə axını).
6. **Fayl təhlükəsizliyi:** Yalnız `.pdf`, `.docx`, `.jpg`, `.jpeg`, `.png`, max 10 MB; yükləmə və endirmə `requireAuth` + `verifyTicketReadAccessWithUserToken` + attachment membership yoxlamasından keçir.
7. **API açarları:** `GEMINI_API_KEY` yalnız server mühitində (`process.env`) saxlanılır; heç vaxt `VITE_*` prefiksi ilə klientə ötürülmür.
8. **XSS qorunması:** `dangerouslySetInnerHTML` istifadə etmə; React-ın təhlükəsiz text binding-indən istifadə et.
9. **E-poçt:** SMTP env dəyişənləri (`SMTP_HOST`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`) olmadıqda saxta "e-poçt göndərildi" mesajı göstərmə; `/api/notifications/email-status` vasitəsilə real vəziyyəti bildir.

---

## 6. Müvəqqəti əməkdaş komandası (4 nəfərlik pilot)

- Test/pilot əməkdaş e-poçtlarını kod daxilində saxlama.
- Admin panelindən `employee_invites/{emailLower}` yaradılır (`fullName`, `departmentId`, `assignedCategories`, `jobTitle`, `isActive`).
- Əməkdaş həmin təsdiqlənmiş e-poçtla daxil olduqda `ensureAuthenticatedUserProfile()` avtomatik `employees/{uid}` və `users/{uid}` qeydlərini sinxronlaşdırır.
- Gələcəkdə real BDU əməkdaşları əlavə ediləndə yalnız Admin panelindən dəvətlər/şöbələr və `syncCategoryAssigneesAdmin()` yenilənir — kod dəyişikliyi tələb olunmur.
- Uyğun məsul şəxs təyin edilməyibsə, müraciət itirilmir: `assignedEmployeeUid: ''` ilə şöbə/kateqoriya növbəsinə və ya şöbə yoxdursa `ADMIN_REVIEW_QUEUE`-ya düşür.

---

## 7. UI/UX standartları

- Palitra: Ağ (`#FFFFFF`), isti açıq fon (`#FAF8F4`/`#F8F6F1`), tünd navy (`#173F70`), mavi/cyan vurğu (`#3476D3`), neytral sərhəd (`#E4DED2`).
- Responsive dizayn: mobil (`<768px`) və desktop ekranlarda üfüqi overflow olmamalıdır.
- Tələbə əsas səhifəsi (`StudentOverviewDashboard`) məlumatlandırıcı xülasədir; müraciət yaratma forması yalnız sol menyudakı **"Yeni müraciət"** (`new_request`) bölməsində açılır.
- AI chatbot açıldıqda Gemini API-dən asılı olmadan ilkin salamlaşma və sürətli suallar görünməlidir.

---

## 8. AI inteqrasiyası (Gemini)

- Model: `gemini-helium` (server-only, `server.ts`).
- `ai_chat_sessions` və `messages` Firestore-da saxlanılır.
- **Sərhəd:** AI rəsmi universitet qərarı vermir, müraciəti özbaşına rədd etmir, icazəsiz status dəyişmir və yalnız tələbə təsdiqlədikdən sonra qaralamanı `createStudentTicket()` ilə göndərir.
- **429 / Quota handling:** `dailyQuotaCooldownUntil` (5 dəq), exponential backoff retry, 5 dəq cavab keşləməsi və lokal deterministik fallback. AI dayandıqda platformanın əsas müraciət/cavab axını tam işlək qalmalıdır.
- **Anonim sui-istifadəyə qarşı:** `/api/ai/student-assistant` hazırda açıqdır — per-IP rate limiting əlavə edilməsi tövsiyə olunur.

---

## 9. Test, Debugging və Deployment

### Hər dəyişiklikdən sonra minimum yoxlama
1. `npm run lint` (`tsc --noEmit`)
2. `npm run build` (`vite build`)
3. `firestore.rules` dəyişibsə: `npx eslint firestore.rules` və Rules deploy
4. Tələbə → Firestore → Əməkdaş → Cavab → Tələbə əsas ssenarisi üzrə real brauzer testi (heç vaxt unit testi canlı auth testi kimi təqdim etmə).

### Deployment qeydləri
- Dev server: `tsx server.ts` (port `3000`, platforma idarə edir — `run_command` ilə uzunömürlü server başlatma).
- Prod build: `npm run build` (`dist/`).
- **Diqqət:** `package.json` `"start": "node server.ts"` Node.js versiyasının TypeScript icrasından asılıdır; Cloud Run prod deploy-dan əvvəl `esbuild` və ya `tsc` ilə `server.js` build addımı və ya `tsx` runtime yoxlanılmalıdır.
- **Diqqət:** `uploads/` lokal qovluğu stateless konteyner restartlarında sıfırlana bilər — real istifadədən əvvəl Firebase Storage / Cloud Storage miqrasiyası tələb olunur.

---

## 10. Mövcud funksiyaların qorunması və yeni funksiya əlavə etmə

1. İşləyən Firebase bağlantısını, `metadata.json` adını və mövcud Firestore məlumatlarını heç vaxt silmə/sıfırlama.
2. Eyni məqsədli dublikat kolleksiya və ya dublikat müraciət yaratma funksiyası yazma — mövcud `createStudentTicket()` və `updateTicketWorkflow()` funksiyalarından istifadə et.
3. Hər dəyişiklikdən əvvəl təsir olunan faylları yoxla, dəyişiklikləri kiçik və izahlı mərhələlərlə et.
4. Firebase Console, Google Cloud Console, SMTP/billing və ya istifadəçi təsdiqi tələb edən addımları həmişə açıq və dürüst şəkildə qeyd et.
