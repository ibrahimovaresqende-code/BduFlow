---
name: bduflow-developer
description: Project-level engineering standards for BduFlow (React + TypeScript + Express + Firebase Auth + Cloud Firestore + Gemini). Note: Repository-local reference guide; not auto-loaded as a native Google AI Studio platform skill.
---

# BduFlow Developer Skill

> **Platform qeydi:** Bu fayl `skills/bduflow-developer/SKILL.md` olaraq layihə repozitoriyasında saxlanılır. Google AI Studio mühiti yalnız `/skills/system_skills/` altındakı native sistem skill-lərini avtomatik yükləyir; bu sənəd layihədaxili əsas təlimat kimi istifadə olunmalıdır.

Tam və ətraflı texniki standartlar üçün kök qovluqdakı [`BDUFLOW_SKILL.md`](../../BDUFLOW_SKILL.md) faylına istinad et.

## Qısa İcra Qaydaları

1. **Stack və Bağlantı:** React 19 + TS 7 + Vite 8 + Tailwind 4 + Express (`server.ts`) + Firebase Auth + Cloud Firestore (`melodic-ruler-c7cvm`, DB: `ai-studio-6a83718a-fff8-4df3-801b-56ccf5785e8e`) + server-side Gemini (`gemini-helium`).
2. **Məlumatların qorunması:** Mövcud kolleksiyaları və sənədləri silmə; təkrarlanan kolleksiya yaratma (`tickets/{id}/messages`, `tickets/{id}/history`, `tickets/{id}/attachments`, `faq_articles` istifadə et).
3. **Təhlükəsizlik & RBAC:** `email_verified == true` məcburi qapısı; frontend + backend + `firestore.rules` üçqat icazə yoxlaması; test əməkdaş e-poçtlarını hardcode etmə; `firestore.rules` dəyişikliyindən sonra `npx eslint firestore.rules` və deploy et.
4. **Müraciət axını:** Yeni müraciətlər yalnız `createStudentTicket()` ilə atomik `writeBatch` daxilində yazılır; canlı kateqoriya/şöbə yoxlaması, təkrar göndərmə kilidi, `BDU-YYYY-XXXXXXXX` nömrə formatı və `ADMIN_REVIEW_QUEUE` fallback-ı qorunur.
5. **Müvəqqəti 4 nəfərlik komanda:** Bütün əməkdaşlar Admin panelində `employee_invites` → `employees` → `assignedCategories` / `defaultAssigneeUid` ilə idarə olunur.
6. **AI sərhədləri:** Gemini rəsmi qərar vermir və icazəsiz status dəyişmir; 429/quota zamanı cooldown, cache və lokal fallback işləyir.
7. **Dürüstlük və Test:** Real `firebase-storage`, SMTP və canlı auth brauzer testi tamamlanmayıbsa bunu açıq qeyd et; hər dəyişiklikdə `npm run lint` və `npm run build` yoxla.
8. **Əsas sınaq ssenarisi:** Tələbə `"Y fənnindən aldığım qiymətə apellyasiya vermək istəyirəm"` → `cat_exam` → `dept_exam` / məsul əməkdaş → əməkdaş qəbul edib cavab yazır → tələbə cavabı, tarixçəni və bildirişi görür.
