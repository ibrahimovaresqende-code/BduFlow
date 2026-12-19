import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCheck,
  Download,
  ExternalLink,
  MessageSquare,
  Paperclip,
  Search,
  Send,
  X,
} from 'lucide-react';
import { auth } from '../firebase';
import { getDeptName, STATUS_LABELS, t } from '../i18n/translations';
import {
  formatDateTime,
  getRemainingSlaInfo,
  markConversationRead,
  sendChatMessage,
  subscribeToTicketMessages,
  toMillis,
} from '../services/firestoreService';
import type {
  Conversation,
  Department,
  Language,
  ResponseTemplate,
  Ticket,
  TicketMessage,
  UserProfile,
} from '../types';
import { StatusBadge } from './design-system/RequestWidgets';

interface MessagesPanelProps {
  currentUser: UserProfile;
  conversations: Conversation[];
  tickets: Ticket[];
  departments: Department[];
  templates?: ResponseTemplate[];
  selectedTicketId?: string;
  onSelectTicketId: (ticketId: string) => void;
  onOpenTicket: (ticketId: string) => void;
  lang: Language;
}

export function MessagesPanel({
  currentUser,
  conversations,
  tickets,
  departments,
  templates = [],
  selectedTicketId,
  onSelectTicketId,
  onOpenTicket,
  lang,
}: MessagesPanelProps) {
  const [search, setSearch] = useState('');
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [mobileThreadOpen, setMobileThreadOpen] = useState(Boolean(selectedTicketId));

  const [messages, setMessages] = useState<TicketMessage[]>([]);
  const [msgsLoading, setMsgsLoading] = useState(false);
  const [draft, setDraft] = useState('');
  const [isInternal, setIsInternal] = useState(false);
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [uploadingFile, setUploadingFile] = useState(false);
  const [stagedAttachment, setStagedAttachment] = useState<{
    fileId: string;
    fileName: string;
    mimeType: string;
    sizeBytes: number;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  // Merge real conversation docs with any selected ticket lacking a conversation doc yet
  const mergedConversations = useMemo(() => {
    const map = new Map<string, Conversation>();
    for (const c of conversations) {
      map.set(c.ticketId, c);
    }
    if (selectedTicketId && !map.has(selectedTicketId)) {
      const tkt = tickets.find((tk) => tk.id === selectedTicketId);
      if (tkt) {
        map.set(tkt.id, {
          id: tkt.id,
          ticketId: tkt.id,
          ticketNumber: tkt.ticketNumber,
          ticketTitle: tkt.title,
          ticketStatus: tkt.status,
          studentUid: tkt.studentUid,
          studentName: tkt.studentName,
          departmentId: tkt.departmentId,
          departmentName: tkt.departmentName,
          assignedEmployeeUid: tkt.assignedEmployeeUid,
          assignedEmployeeName: tkt.assignedEmployeeName,
          lastMessageText: tkt.description.slice(0, 140),
          lastSenderUid: tkt.studentUid,
          lastSenderName: tkt.studentName,
          lastSenderRole: 'student',
          lastMessageAt: tkt.updatedAt || tkt.createdAt,
          unreadForStudent: 0,
          unreadForStaff: 0,
          isActive: tkt.status !== 'resolved' && tkt.status !== 'rejected',
          createdAt: tkt.createdAt,
          updatedAt: tkt.updatedAt,
        });
      }
    }
    return Array.from(map.values()).sort(
      (a, b) =>
        (toMillis(b.lastMessageAt) || toMillis(b.updatedAt)) -
        (toMillis(a.lastMessageAt) || toMillis(a.updatedAt))
    );
  }, [conversations, tickets, selectedTicketId]);

  const filteredConversations = useMemo(() => {
    const q = search.trim().toLowerCase();
    return mergedConversations.filter((c) => {
      const unread = currentUser.role === 'student' ? c.unreadForStudent : c.unreadForStaff;
      if (unreadOnly && (!unread || unread <= 0)) return false;
      if (!q) return true;
      return (
        c.ticketNumber.toLowerCase().includes(q) ||
        c.ticketTitle.toLowerCase().includes(q) ||
        c.studentName.toLowerCase().includes(q) ||
        (c.departmentName || '').toLowerCase().includes(q) ||
        (c.assignedEmployeeName || '').toLowerCase().includes(q) ||
        c.lastMessageText.toLowerCase().includes(q)
      );
    });
  }, [mergedConversations, search, unreadOnly, currentUser.role]);

  const activeTicketId =
    selectedTicketId && mergedConversations.some((c) => c.ticketId === selectedTicketId)
      ? selectedTicketId
      : filteredConversations[0]?.ticketId || '';

  const activeConversation = mergedConversations.find((c) => c.ticketId === activeTicketId) || null;
  const activeTicket = tickets.find((tk) => tk.id === activeTicketId) || null;

  useEffect(() => {
    if (selectedTicketId) {
      setMobileThreadOpen(true);
    }
  }, [selectedTicketId]);

  // Subscribe to real-time messages for active conversation
  useEffect(() => {
    if (!activeTicketId) {
      setMessages([]);
      return;
    }
    setMsgsLoading(true);
    const includeInternal = currentUser.role !== 'student';
    const unsub = subscribeToTicketMessages(
      activeTicketId,
      includeInternal,
      (list) => {
        setMessages(list);
        setMsgsLoading(false);
      },
      () => setMsgsLoading(false)
    );
    return () => unsub();
  }, [activeTicketId, currentUser.role]);

  // Auto-mark conversation read when viewed
  useEffect(() => {
    if (!activeConversation) return;
    const realConv = conversations.find((c) => c.id === activeConversation.id);
    if (!realConv) return;
    const unread = currentUser.role === 'student' ? realConv.unreadForStudent : realConv.unreadForStaff;
    if (unread > 0) {
      void markConversationRead(realConv, currentUser.role);
    }
  }, [activeConversation, conversations, currentUser.role]);

  // Scroll to newest message when thread updates
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, activeTicketId]);

  const handleSelectConv = (ticketId: string) => {
    onSelectTicketId(ticketId);
    setMobileThreadOpen(true);
    setErrorMsg('');
  };

  const handleFileUpload = async (file: File) => {
    if (!activeTicketId) return;
    setErrorMsg('');
    setUploadingFile(true);
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) throw new Error('Authentication token unavailable');
      const formData = new FormData();
      formData.append('file', file);
      formData.append('ticketId', activeTicketId);

      const res = await fetch('/api/attachments', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'File upload failed');

      setStagedAttachment({
        fileId: data.fileId,
        fileName: data.fileName,
        mimeType: data.mimeType,
        sizeBytes: data.sizeBytes,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Upload error');
    } finally {
      setUploadingFile(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleDownloadAttachment = async (fileId: string, fileName: string) => {
    if (!activeTicketId) return;
    setErrorMsg('');
    try {
      const token = await auth.currentUser?.getIdToken();
      const res = await fetch(`/api/attachments/${fileId}?ticketId=${encodeURIComponent(activeTicketId)}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || 'Unable to download attachment.');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to download attachment.');
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if ((!draft.trim() && !stagedAttachment) || !activeConversation) return;
    setSending(true);
    setErrorMsg('');
    try {
      const fallbackTicket: Ticket = activeTicket || {
        id: activeConversation.ticketId,
        ticketNumber: activeConversation.ticketNumber,
        studentUid: activeConversation.studentUid,
        studentName: activeConversation.studentName,
        isConfidential: false,
        title: activeConversation.ticketTitle,
        description: activeConversation.lastMessageText || activeConversation.ticketTitle,
        categoryId: '',
        departmentId: activeConversation.departmentId,
        departmentName: activeConversation.departmentName,
        assignedEmployeeUid: activeConversation.assignedEmployeeUid,
        assignedEmployeeName: activeConversation.assignedEmployeeName,
        urgency: 'normal',
        priority: 'normal',
        status: activeConversation.ticketStatus,
        slaTargetHours: 48,
        slaDeadlineAt: null,
        createdAt: activeConversation.createdAt,
        updatedAt: activeConversation.updatedAt,
      };

      const realConv = conversations.find((c) => c.id === activeConversation.id) || null;
      await sendChatMessage({
        ticket: fallbackTicket,
        conversation: realConv,
        sender: currentUser,
        body: draft.trim() || stagedAttachment?.fileName || '',
        messageType:
          currentUser.role === 'student'
            ? 'student_reply'
            : isInternal
            ? 'internal_note'
            : 'employee_response',
        isInternal: currentUser.role !== 'student' && isInternal,
        attachment: stagedAttachment,
      });

      setDraft('');
      setStagedAttachment(null);
      setIsInternal(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Send failed');
    } finally {
      setSending(false);
    }
  };

  const deptForConv = (conv: Conversation) => {
    const found = departments.find((d) => d.id === conv.departmentId);
    return found ? getDeptName(found, lang) : conv.departmentName || conv.departmentId;
  };

  const counterpartReadMs = activeConversation
    ? currentUser.role === 'student'
      ? toMillis(activeConversation.staffLastReadAt)
      : toMillis(activeConversation.studentLastReadAt)
    : 0;

  const staffTemplates = useMemo(() => {
    if (currentUser.role === 'student') return [];
    const deptMatch = templates.filter(
      (tpl) =>
        !activeConversation?.departmentId ||
        tpl.departmentId === activeConversation.departmentId ||
        tpl.language === lang
    );
    return deptMatch.length > 0 ? deptMatch : templates;
  }, [templates, currentUser.role, activeConversation?.departmentId, lang]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-[22px] font-bold text-[#0F172A]">{t(lang, 'messagesTitle')}</h1>
          <p className="text-[13px] text-[#64748B]">{t(lang, 'messagesSubtitle')}</p>
        </div>
      </div>

      <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden flex flex-col md:flex-row h-[calc(100dvh-210px)] min-h-[500px]">
        {/* Left: Conversation List */}
        <div
          className={`${
            mobileThreadOpen ? 'hidden md:flex' : 'flex'
          } w-full md:w-[310px] lg:w-[330px] shrink-0 border-r border-[#E2E8F0] flex-col bg-[#F8FAFC]`}
        >
          <div className="p-3 border-b border-[#E2E8F0] space-y-2.5 bg-white">
            <div className="relative">
              <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t(lang, 'searchConversationsPlaceholder')}
                className="w-full pl-9 pr-3 py-1.5 text-[12px] bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg focus:outline-none focus:border-[#0E7490]"
              />
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setUnreadOnly(false)}
                className={`flex-1 py-1 text-[11px] font-semibold rounded-md border transition-colors ${
                  !unreadOnly
                    ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                    : 'bg-white text-[#64748B] border-[#E2E8F0] hover:text-[#0F172A]'
                }`}
              >
                {t(lang, 'filterAll')} ({mergedConversations.length})
              </button>
              <button
                type="button"
                onClick={() => setUnreadOnly(true)}
                className={`flex-1 py-1 text-[11px] font-semibold rounded-md border transition-colors ${
                  unreadOnly
                    ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                    : 'bg-white text-[#64748B] border-[#E2E8F0] hover:text-[#0F172A]'
                }`}
              >
                {t(lang, 'filterUnread')} (
                {
                  mergedConversations.filter(
                    (c) => (currentUser.role === 'student' ? c.unreadForStudent : c.unreadForStaff) > 0
                  ).length
                }
                )
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-[#E2E8F0]">
            {filteredConversations.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#64748B]">{t(lang, 'noConversations')}</div>
            ) : (
              filteredConversations.map((conv) => {
                const isSelected = conv.ticketId === activeTicketId;
                const unread = currentUser.role === 'student' ? conv.unreadForStudent : conv.unreadForStaff;
                return (
                  <button
                    key={conv.id}
                    type="button"
                    onClick={() => handleSelectConv(conv.ticketId)}
                    className={`w-full text-left px-3.5 py-3 transition-colors ${
                      isSelected ? 'bg-[#ECFEFF]/65 border-l-2 border-l-[#0E7490]' : 'bg-white hover:bg-[#F7F4EE]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono-tabular text-[11px] font-bold text-[#0B1F3A]">
                        {conv.ticketNumber}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <span className="text-[10px] text-[#64748B] font-mono-tabular">
                          {formatDateTime(conv.lastMessageAt || conv.updatedAt, lang)}
                        </span>
                        {unread > 0 && (
                          <span className="px-1.5 py-0.5 text-[10px] font-bold rounded-full bg-[#0E7490] text-white font-mono-tabular">
                            {unread}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="text-[13px] font-semibold text-[#0F172A] truncate mt-0.5">
                      {conv.ticketTitle}
                    </div>

                    <div className="flex items-center justify-between gap-2 mt-1">
                      <span className="text-[11px] text-[#64748B] truncate">
                        {currentUser.role === 'student'
                          ? conv.assignedEmployeeName || deptForConv(conv)
                          : conv.studentName}
                      </span>
                      <span
                        className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full ${
                          conv.isActive ? 'bg-[#ECFDF5] text-[#22663D]' : 'bg-[#EEECE6] text-[#64748B]'
                        }`}
                      >
                        {conv.isActive ? t(lang, 'chatStatusActive') : t(lang, 'chatStatusClosed')}
                      </span>
                    </div>

                    <p className="text-[11px] text-[#64748B] truncate mt-1">
                      {conv.lastSenderName ? `${conv.lastSenderName}: ` : ''}
                      {conv.lastMessageText}
                    </p>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Center/Right: Selected Thread */}
        <div className={`${mobileThreadOpen ? 'flex' : 'hidden md:flex'} flex-1 flex-col min-w-0 bg-white`}>
          {!activeConversation ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-[#64748B]">
              <MessageSquare className="w-8 h-8 mb-2 text-[#B8B0A0]" />
              <p className="text-xs">{t(lang, 'selectConversationPrompt')}</p>
            </div>
          ) : (
            <>
              {/* Thread Header */}
              <div className="px-4 py-3 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3 bg-white">
                <div className="flex items-center gap-2.5 min-w-0">
                  <button
                    type="button"
                    onClick={() => setMobileThreadOpen(false)}
                    className="md:hidden p-1.5 rounded-lg border border-[#E2E8F0] text-[#0F172A]"
                    aria-label={t(lang, 'backToList')}
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono-tabular text-xs font-bold text-[#0B1F3A]">
                        {activeConversation.ticketNumber}
                      </span>
                      <StatusBadge
                        status={activeConversation.ticketStatus}
                        lang={lang}
                      />
                      {activeTicket && !getRemainingSlaInfo(activeTicket, lang).isResolved && (
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                            getRemainingSlaInfo(activeTicket, lang).isOverdue
                              ? 'bg-[#FEF2F2] text-[#9E2A2A]'
                              : getRemainingSlaInfo(activeTicket, lang).isWarning
                              ? 'bg-[#FEF3C7] text-[#B85C14]'
                              : 'bg-[#ECFEFF] text-[#0E7490]'
                          }`}
                        >
                          {getRemainingSlaInfo(activeTicket, lang).label}
                        </span>
                      )}
                    </div>
                    <h2 className="text-[14px] font-bold text-[#0F172A] truncate mt-0.5">
                      {activeConversation.ticketTitle}
                    </h2>
                    <p className="text-[11px] text-[#64748B] truncate">
                      {currentUser.role === 'student'
                        ? `${deptForConv(activeConversation)}${
                            activeConversation.assignedEmployeeName
                              ? ` · ${activeConversation.assignedEmployeeName}`
                              : ''
                          }`
                        : `${activeConversation.studentName}${
                            activeTicket?.studentFaculty ? ` · ${activeTicket.studentFaculty}` : ''
                          } · ${deptForConv(activeConversation)}`}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onOpenTicket(activeConversation.ticketId)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E2E8F0] text-xs font-semibold text-[#0B1F3A] hover:bg-[#F7F4EE]"
                >
                  <span>{t(lang, 'openRequestDetailsBtn')}</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Message History */}
              <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3 bg-[#F8FAFC]/60">
                {msgsLoading ? (
                  <p className="text-xs text-[#64748B]">{t(lang, 'loadingText')}</p>
                ) : messages.length === 0 ? (
                  <div className="text-center py-8 text-xs text-[#64748B]">
                    {activeConversation.lastMessageText || t(lang, 'noConversations')}
                  </div>
                ) : (
                  messages.map((msg) => {
                    const isMine = msg.senderUid === currentUser.uid;
                    const isStudentMsg = msg.senderRole === 'student';
                    const alignRight = currentUser.role === 'student' ? isStudentMsg : !isStudentMsg;
                    const msgMs = toMillis(msg.createdAt);
                    const isReadByOther = isMine && counterpartReadMs > 0 && msgMs > 0 && counterpartReadMs >= msgMs;

                    return (
                      <div key={msg.id} className={`flex ${alignRight ? 'justify-end' : 'justify-start'}`}>
                        <div
                          className={`max-w-[82%] sm:max-w-[70%] rounded-2xl px-3.5 py-2.5 text-[13px] ${
                            msg.isInternal
                              ? 'bg-[#FEF3C7] text-[#0F172A] border border-[#FDE68A]'
                              : isStudentMsg
                              ? 'bg-[#0B1F3A] text-white'
                              : 'bg-white text-[#0F172A] border border-[#E2E8F0]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-3 mb-1">
                            <span
                              className={`text-[11px] font-semibold ${
                                msg.isInternal
                                  ? 'text-[#92400E]'
                                  : isStudentMsg
                                  ? 'text-white/85'
                                  : 'text-[#0B1F3A]'
                              }`}
                            >
                              {msg.senderName}
                              {msg.isInternal ? ` · ${t(lang, 'internalNoteLabel')}` : ''}
                            </span>
                            <span
                              className={`text-[10px] font-mono-tabular ${
                                isStudentMsg && !msg.isInternal ? 'text-white/70' : 'text-[#64748B]'
                              }`}
                            >
                              {formatDateTime(msg.createdAt, lang)}
                            </span>
                          </div>

                          <p className="whitespace-pre-wrap leading-relaxed break-words">{msg.body}</p>

                          {msg.attachmentFileId && msg.attachmentName && (
                            <button
                              type="button"
                              onClick={() => void handleDownloadAttachment(msg.attachmentFileId!, msg.attachmentName!)}
                              className={`mt-2 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold border ${
                                isStudentMsg && !msg.isInternal
                                  ? 'bg-white/15 text-white border-white/25 hover:bg-white/25'
                                  : 'bg-[#F4F7FA] text-[#0B1F3A] border-[#E2E8F0] hover:bg-[#E9E3D6]'
                              }`}
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span className="truncate max-w-[200px]">{msg.attachmentName}</span>
                            </button>
                          )}

                          {isMine && !msg.isInternal && (
                            <div
                              className={`mt-1 flex items-center justify-end gap-1 text-[10px] ${
                                isStudentMsg ? 'text-white/75' : 'text-[#64748B]'
                              }`}
                            >
                              {isReadByOther ? (
                                <>
                                  <CheckCheck className="w-3 h-3" />
                                  <span>{t(lang, 'readLabel')}</span>
                                </>
                              ) : (
                                <>
                                  <Check className="w-3 h-3" />
                                  <span>{t(lang, 'sentLabel')}</span>
                                </>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Composer */}
              <form onSubmit={handleSend} className="p-3 border-t border-[#E2E8F0] bg-white space-y-2">
                {errorMsg && <div className="text-[11px] text-[#9E2A2A]">{errorMsg}</div>}

                {stagedAttachment && (
                  <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg bg-[#ECFEFF] text-[#0B1F3A] text-xs">
                    <Paperclip className="w-3.5 h-3.5" />
                    <span className="font-medium truncate max-w-[240px]">{stagedAttachment.fileName}</span>
                    <button
                      type="button"
                      onClick={() => setStagedAttachment(null)}
                      aria-label="Remove attachment"
                      className="text-[#64748B] hover:text-[#0F172A]"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {currentUser.role !== 'student' && (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-1.5 text-[11px] text-[#64748B]">
                      <input
                        type="checkbox"
                        checked={isInternal}
                        onChange={(e) => setIsInternal(e.target.checked)}
                      />
                      <span>{t(lang, 'internalNoteLabel')}</span>
                    </label>

                    {staffTemplates.length > 0 && (
                      <select
                        value=""
                        onChange={(e) => {
                          const tpl = staffTemplates.find((x) => x.id === e.target.value);
                          if (tpl) setDraft((prev) => (prev ? `${prev}\n${tpl.body}` : tpl.body));
                        }}
                        className="px-2.5 py-1 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-[11px] text-[#0F172A]"
                      >
                        <option value="">{t(lang, 'insertTemplateLabel')}</option>
                        {staffTemplates.map((tpl) => (
                          <option key={tpl.id} value={tpl.id}>
                            {tpl.title}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                )}

                <div className="flex items-end gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".pdf,.docx,.jpg,.jpeg,.png"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleFileUpload(f);
                    }}
                  />
                  <button
                    type="button"
                    disabled={uploadingFile}
                    onClick={() => fileInputRef.current?.click()}
                    title={t(lang, 'attachFileBtn')}
                    className="p-2.5 rounded-lg border border-[#E2E8F0] text-[#0F172A] hover:bg-[#F4F7FA] disabled:opacity-50 shrink-0"
                  >
                    <Paperclip className="w-4 h-4" />
                  </button>

                  <input
                    type="text"
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    placeholder={t(lang, 'writeMessagePlaceholder')}
                    className="flex-1 px-3.5 py-2 rounded-lg border border-[#E2E8F0] text-[13px] focus:outline-none focus:border-[#0E7490]"
                  />

                  <button
                    type="submit"
                    disabled={sending || uploadingFile || (!draft.trim() && !stagedAttachment)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0E7490] hover:bg-[#2963B8] text-white text-xs font-semibold disabled:opacity-50 shrink-0"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{t(lang, 'sendBtn')}</span>
                  </button>
                </div>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
