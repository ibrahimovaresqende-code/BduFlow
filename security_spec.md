# BduFlow Security Specification (Phase 0: Payload-First Security TDD)

## 1. Core Data Invariants
1. **Strict Role Isolation**: A newly registered user via `/users/{userId}` can only self-assign `role: "student"` and cannot elevate themselves to `employee` or `admin` or write to `/employees` or `/admins`.
2. **Ticket Ownership & Department Scoping**: Students can only read, list, and create their own tickets (`studentUid == request.auth.uid`). Employees can only read, list, and update tickets assigned to their own `departmentId` or `assignedEmployeeUid == request.auth.uid`.
3. **Immutable Workflow Provenance**: `studentUid`, `ticketNumber`, and `createdAt` on `/tickets/{ticketId}` cannot be modified after creation.
4. **Terminal State Locking**: Once a ticket reaches `resolved` or `rejected`, employees and students cannot modify its status or core fields (only an admin can override; students may submit a one-time rating when `status == 'resolved'` and `ratingScore == null`).
5. **Subcollection Master Gate**: Messages, attachments, and history under `/tickets/{ticketId}/...` inherit access strictly from the parent ticket via `get()`, and internal staff notes (`isInternal == true`) are hidden from students.
6. **Confidential Ticket Isolation**: Tickets marked `isConfidential == true` with a specific `assignedEmployeeUid` are isolated to that assigned employee, the student owner, and administrators (excluding unassigned peers in the same department).
7. **Temporal Integrity & Size Bounds**: Every `createdAt`/`updatedAt` is validated against `request.time`, every document ID matches `^[a-zA-Z0-9_\\-]+$` (max 128 chars), and all strings enforce explicit `.size()` bounds.

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Return PERMISSION_DENIED)
1. **Role Self-Escalation**: Student calls `setDoc('/users/' + uid, { ..., role: 'admin' })`.
2. **Shadow Employee Creation**: Student calls `setDoc('/employees/' + uid, { uid, departmentId: 'finance', isActive: true })`.
3. **Ticket Spoofing**: Student A creates a ticket with `studentUid: 'student_B'`.
4. **Unverified Email Bypass**: User with `email_verified: false` tries to create a ticket.
5. **Cross-Department Snooping**: Finance employee reads/lists a ticket assigned to `dormitory`.
6. **Ghost Field Shadow Update**: Student updates their ticket adding `isApproved: true`.
7. **Post-Resolution Tampering**: Employee tries to change `status` on an already `resolved` ticket back to `in_progress`.
8. **Duplicate / Spoofed Rating**: Student tries to rate another student's ticket or rate an `in_progress` ticket.
9. **Internal Note Leak**: Student attempts to read a ticket message with `isInternal: true` or create a message with `senderRole: 'employee'`.
10. **ID Poisoning**: Attacker writes to `/tickets/${'a'.repeat(500)}`.
11. **Timestamp Forgery**: Attacker submits `createdAt: new Date('2020-01-01')` instead of `serverTimestamp()`.
12. **Blanket List Scraping**: Student queries `collection(db, 'tickets')` without filtering by `studentUid == uid` or queries `collection(db, 'audit_logs')`.
13. **Confidential Assigned Ticket Snooping**: Unassigned peer employee in the same department reads/updates a ticket where `isConfidential == true` and `assignedEmployeeUid != request.auth.uid`.
14. **Inactive Invite / Counter Poisoning**: User with `isActive: false` employee invite tries creating `/employees/{uid}`, or student tampers with `unreadForStaff` beyond `+1` or `public_stats` counters.
15. **Cross-User AI Chat History Access**: User A attempts to read, write, update, or delete `/ai_chat_sessions/{sessionId}` or `/messages/{messageId}` belonging to User B.
16. **Unauthorized KB Write**: Student or employee tries to create, update, verify, or delete `/faq_articles/{articleId}` (admin-only).
17. **Draft / Archived KB Read Leak**: Student or unauthenticated user tries to `get` a `/faq_articles/{articleId}` entry with `status: 'draft'` or `status: 'archived'` (`isPublished: false`).
18. **KB Status / isPublished Mismatch**: Admin or attacker submits `status: 'draft'` with `isPublished: true` (must return `PERMISSION_DENIED`).
19. **KB Oversized Keywords / Ghost Field**: Submitting `> 20` keywords or an unlisted field on `/faq_articles/{articleId}` (must return `PERMISSION_DENIED`).
