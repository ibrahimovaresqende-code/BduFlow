import { AlertTriangle, CheckCircle2, Clock, Info, XCircle } from 'lucide-react';
import { PRIORITY_LABELS, STATUS_LABELS } from '../i18n/translations';
import type { Language, PriorityLevel, TicketStatus } from '../types';

export function StatusIndicator({ status, lang }: { status: TicketStatus; lang: Language }) {
  const label = STATUS_LABELS[lang]?.[status] || status;
  const styles: Record<TicketStatus, string> = {
    submitted: 'bg-[#ECFEFF] text-[#0E7490] border border-[#CFFAFE]',
    received: 'bg-[#ECFEFF] text-[#0E7490] border border-[#CFFAFE]',
    forwarded: 'bg-[#F0F9FF] text-[#0369A1] border border-[#BAE6FD]',
    in_progress: 'bg-[#FFFBEB] text-[#B45309] border border-[#FDE68A]',
    additional_info_required: 'bg-[#FFFBEB] text-[#92400E] border border-[#FCD34D]',
    answered: 'bg-[#ECFDF5] text-[#0F766E] border border-[#A7F3D0]',
    resolved: 'bg-[#ECFDF5] text-[#15803D] border border-[#BBF7D0]',
    rejected: 'bg-[#FEF2F2] text-[#B91C1C] border border-[#FECACA]',
  };

  const Icon =
    status === 'resolved' || status === 'answered'
      ? CheckCircle2
      : status === 'rejected'
      ? XCircle
      : status === 'additional_info_required'
      ? AlertTriangle
      : status === 'in_progress' || status === 'forwarded'
      ? Clock
      : Info;

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-[11px] font-semibold whitespace-nowrap ${
        styles[status] || 'bg-[#ECFEFF] text-[#0E7490] border border-[#CFFAFE]'
      }`}
    >
      <Icon className="w-3 h-3 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

export function PriorityText({ priority, lang }: { priority: PriorityLevel; lang: Language }) {
  const label = PRIORITY_LABELS[lang]?.[priority] || priority;
  const cls: Record<PriorityLevel, string> = {
    low: 'text-[#0E7490]',
    normal: 'text-[#B45309]',
    high: 'text-[#B91C1C]',
    urgent: 'text-[#991B1B]',
  };
  const dotCls: Record<PriorityLevel, string> = {
    low: 'bg-[#0891B2]',
    normal: 'bg-[#D97706]',
    high: 'bg-[#DC2626]',
    urgent: 'bg-[#991B1B]',
  };
  return (
    <span className={`inline-flex items-center gap-1.5 text-[11px] font-semibold whitespace-nowrap ${cls[priority]}`}>
      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dotCls[priority]}`} aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

export function ConfirmModal({
  open,
  title,
  message,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onCancel,
  danger = false,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
  danger?: boolean;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1F3A]/55 backdrop-blur-[2px] p-4">
      <div className="w-full max-w-md bg-white border border-[#E2E8F0] rounded-2xl p-6 shadow-xl">
        <h3 className="text-lg font-bold text-[#0F172A] mb-2">{title}</h3>
        <p className="text-sm text-[#475569] leading-relaxed mb-6">{message}</p>
        <div className="flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 text-sm font-medium text-[#334155] bg-[#F1F5F9] rounded-lg hover:bg-[#E2E8F0] transition-colors"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`px-4 py-2 text-sm font-semibold text-white rounded-lg transition-colors ${
              danger ? 'bg-[#DC2626] hover:bg-[#B91C1C]' : 'bg-[#0B1F3A] hover:bg-[#102A4C]'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
