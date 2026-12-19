import React from 'react';
import {
  BarChart3,
  Bell,
  BookOpen,
  Bot,
  Building2,
  ClipboardList,
  FileText,
  Home,
  Inbox,
  Layers,
  LogOut,
  MessageSquare,
  PlusCircle,
  Settings,
  ShieldAlert,
  Tags,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { BrandLogo } from '../BrandLogo';
import { getDeptName, t } from '../../i18n/translations';
import type { Department, Language, UserProfile } from '../../types';

export interface SidebarNavEntry {
  id: string;
  label: string;
  badgeCount?: number;
}

function getNavIcon(id: string) {
  const key = id.toLowerCase();
  if (key.includes('overview') || key === 'home' || key === 'dashboard') return Home;
  if (key.includes('new_request') || key.includes('create')) return PlusCircle;
  if (key.includes('message') || key.includes('chat_list') || key.includes('conversations')) return MessageSquare;
  if (key.includes('ai') || key.includes('assistant') || key === 'chatbot') return Bot;
  if (key.includes('notif') || key.includes('alert') || key.includes('announce')) return Bell;
  if (key.includes('faq') || key.includes('kb') || key.includes('knowledge')) return BookOpen;
  if (key.includes('department')) return Building2;
  if (key.includes('categor')) return Tags;
  if (key.includes('employee')) return UserCheck;
  if (key.includes('user')) return Users;
  if (key.includes('report') || key.includes('analytic') || key.includes('stat')) return BarChart3;
  if (key.includes('setting') || key.includes('sla') || key.includes('config')) return Settings;
  if (key.includes('audit') || key.includes('log') || key.includes('escalat')) return ShieldAlert;
  if (key.includes('assigned') || key.includes('queue') || key.includes('inbox')) return Inbox;
  if (key.includes('request') || key.includes('ticket')) return FileText;
  if (key.includes('team') || key.includes('role')) return Layers;
  return ClipboardList;
}

export function LanguageSwitcher({
  lang,
  onChangeLang,
  variant = 'sidebar',
}: {
  lang: Language;
  onChangeLang: (l: Language) => void;
  variant?: 'sidebar' | 'light' | 'navy';
}) {
  const options: Language[] = ['az', 'ru', 'en'];
  return (
    <div className="flex items-center gap-1" role="group" aria-label="Language selector">
      {options.map((code) => {
        const active = lang === code;
        if (variant === 'light') {
          return (
            <button
              key={code}
              type="button"
              onClick={() => onChangeLang(code)}
              className={`px-2.5 py-1 text-[11px] font-semibold rounded-md border transition-colors ${
                active
                  ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                  : 'bg-white text-[#334155] border-[#E2E8F0] hover:bg-[#F1F5F9]'
              }`}
            >
              {code.toUpperCase()}
            </button>
          );
        }
        if (variant === 'navy') {
          return (
            <button
              key={code}
              type="button"
              onClick={() => onChangeLang(code)}
              className={`px-2 py-1 text-[11px] font-semibold rounded-md transition-colors ${
                active
                  ? 'bg-[#22D3EE]/20 text-[#22D3EE] ring-1 ring-[#22D3EE]/40'
                  : 'text-white/75 hover:text-white hover:bg-white/10'
              }`}
            >
              {code.toUpperCase()}
            </button>
          );
        }
        return (
          <button
            key={code}
            type="button"
            onClick={() => onChangeLang(code)}
            className={`flex-1 py-1 text-[11px] font-semibold rounded-md border transition-colors ${
              active
                ? 'bg-[#0891B2] text-white border-[#0891B2]'
                : 'bg-white/5 text-white/80 border-white/15 hover:bg-white/10 hover:text-white'
            }`}
          >
            {code.toUpperCase()}
          </button>
        );
      })}
    </div>
  );
}

export function SidebarNavigationItem({
  id,
  label,
  active,
  badgeCount,
  onClick,
}: {
  id: string;
  label: string;
  active: boolean;
  badgeCount?: number;
  onClick: () => void;
}) {
  const Icon = getNavIcon(id);
  return (
    <button
      type="button"
      onClick={onClick}
      className={`group w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-lg text-[13px] font-medium text-left transition-all ${
        active
          ? 'bg-[#163A63] text-white shadow-xs'
          : 'text-white/75 hover:bg-white/8 hover:text-white'
      }`}
    >
      <span className="flex items-center gap-2.5 min-w-0">
        <Icon
          className={`w-4 h-4 shrink-0 transition-colors ${
            active ? 'text-[#22D3EE]' : 'text-white/55 group-hover:text-white/90'
          }`}
          aria-hidden="true"
        />
        <span className="truncate">{label}</span>
      </span>
      {typeof badgeCount === 'number' && badgeCount > 0 && (
        <span
          className={`px-1.5 py-0.5 text-[10px] font-mono-tabular font-bold rounded shrink-0 ${
            active ? 'bg-[#22D3EE] text-[#0B1F3A]' : 'bg-[#0891B2] text-white'
          }`}
        >
          {badgeCount}
        </span>
      )}
    </button>
  );
}

interface NavySidebarProps {
  user: UserProfile;
  departments: Department[];
  lang: Language;
  onChangeLang: (l: Language) => void;
  navItems: SidebarNavEntry[];
  secondaryItems?: SidebarNavEntry[];
  secondarySectionLabel?: string;
  roleBadgeLabel?: string;
  activeId: string;
  onSelect: (id: string) => void;
  onOpenProfile: () => void;
  onLogout: () => void;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
}

export function NavySidebar({
  user,
  departments,
  lang,
  onChangeLang,
  navItems,
  secondaryItems,
  secondarySectionLabel,
  roleBadgeLabel,
  activeId,
  onSelect,
  onOpenProfile,
  onLogout,
  mobileOpen = false,
  onCloseMobile,
}: NavySidebarProps) {
  const empDept = user.departmentId
    ? departments.find((d) => d.id === user.departmentId)
    : undefined;

  const initials = (user.fullName || 'B')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');

  const roleSubtitle =
    user.role === 'student'
      ? [user.faculty, user.studyYear ? (lang === 'az' ? `${user.studyYear} kurs` : lang === 'ru' ? `${user.studyYear} курс` : `Year ${user.studyYear}`) : '']
          .filter(Boolean)
          .join(' · ') || 'BDU'
      : user.role === 'employee'
      ? empDept
        ? getDeptName(empDept, lang)
        : user.departmentId || t(lang, 'sidebarDepartmentQueue')
      : roleBadgeLabel
      ? `${roleBadgeLabel} · ${t(lang, 'leadershipViewLabel')}`
      : t(lang, 'leadershipViewLabel');

  const sidebarBody = (
    <aside className="w-[240px] shrink-0 bg-[#0B1F3A] text-white flex flex-col h-full min-h-screen select-none border-r border-white/10">
      {/* Brand Header */}
      <div className="px-4 pt-5 pb-4 border-b border-white/10 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <BrandLogo lightText size="md" />
          <p className="text-[11px] text-white/55 mt-1.5 leading-snug">
            Universitet xidmətləri bir platformada.
          </p>
          {roleBadgeLabel && (
            <div className="mt-2.5 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#22D3EE]/15 border border-[#22D3EE]/35 text-[10px] font-bold uppercase tracking-wider text-[#22D3EE]">
              <span className="w-1.5 h-1.5 rounded-full bg-[#22D3EE]" aria-hidden="true" />
              <span>{roleBadgeLabel}</span>
            </div>
          )}
        </div>
        {onCloseMobile && (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation"
            className="md:hidden p-1.5 rounded-lg text-white/75 hover:text-white hover:bg-white/10"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Primary Navigation */}
      <nav className="flex-1 px-3 py-3 space-y-0.5 overflow-y-auto">
        {navItems.map((item) => (
          <SidebarNavigationItem
            key={item.id}
            id={item.id}
            label={item.label}
            active={activeId === item.id}
            badgeCount={item.badgeCount}
            onClick={() => {
              onSelect(item.id);
              onCloseMobile?.();
            }}
          />
        ))}

        {secondaryItems && secondaryItems.length > 0 && (
          <div className="pt-3 mt-3 border-t border-white/10 space-y-0.5">
            {secondarySectionLabel && (
              <p className="px-3 pb-1 text-[10px] font-bold uppercase tracking-wider text-white/45">
                {secondarySectionLabel}
              </p>
            )}
            {secondaryItems.map((item) => (
              <SidebarNavigationItem
                key={item.id}
                id={item.id}
                label={item.label}
                active={activeId === item.id}
                badgeCount={item.badgeCount}
                onClick={() => {
                  onSelect(item.id);
                  onCloseMobile?.();
                }}
              />
            ))}
          </div>
        )}
      </nav>

      {/* Bottom Controls & Account */}
      <div className="px-3.5 py-4 space-y-3 border-t border-white/10 bg-[#091930]/60">
        <LanguageSwitcher lang={lang} onChangeLang={onChangeLang} />

        <button
          type="button"
          onClick={() => {
            onOpenProfile();
            onCloseMobile?.();
          }}
          className="w-full flex items-center gap-2.5 p-2 rounded-lg hover:bg-white/8 transition-colors text-left"
          title={t(lang, 'sidebarProfile')}
        >
          <span className="w-8 h-8 rounded-lg bg-[#163A63] border border-[#22D3EE]/30 flex items-center justify-center text-[11px] font-bold text-[#22D3EE] shrink-0">
            {initials || 'BF'}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[12px] font-semibold text-white truncate">
              {user.fullName}
            </span>
            <span className="block text-[10px] text-white/60 truncate">
              {roleSubtitle}
            </span>
          </span>
        </button>

        <div className="flex items-center justify-between gap-2 pt-0.5 px-1 text-[11px]">
          <button
            type="button"
            onClick={() => {
              onOpenProfile();
              onCloseMobile?.();
            }}
            className="inline-flex items-center gap-1.5 text-white/70 hover:text-white transition-colors"
          >
            <UserCheck className="w-3.5 h-3.5" />
            <span>{t(lang, 'sidebarProfile').split(' ')[0]}</span>
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-1.5 text-white/70 hover:text-[#FCA5A5] transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>{t(lang, 'logout')}</span>
          </button>
        </div>
      </div>
    </aside>
  );

  return (
    <>
      <div className="hidden md:block shrink-0 sticky top-0 h-screen">{sidebarBody}</div>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div
            className="fixed inset-0 bg-[#0B1F3A]/60 backdrop-blur-[2px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full shadow-2xl">{sidebarBody}</div>
        </div>
      )}
    </>
  );
}
