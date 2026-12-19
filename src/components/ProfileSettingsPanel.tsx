import { useState } from 'react';
import { updatePassword } from 'firebase/auth';
import { auth } from '../firebase';
import { FACULTIES_BY_LANG, t } from '../i18n/translations';
import { updateOwnUserProfile } from '../services/firestoreService';
import type { Language, NotificationPrefs, UserProfile } from '../types';

interface ProfileSettingsPanelProps {
  user: UserProfile;
  lang: Language;
  onChangeLang: (l: Language) => void;
  onSaved: () => Promise<void>;
}

const DEFAULT_NOTIF_PREFS: NotificationPrefs = {
  inAppMessages: true,
  statusUpdates: true,
  slaWarnings: true,
  emailAlerts: false,
};

export function ProfileSettingsPanel({ user, lang, onChangeLang, onSaved }: ProfileSettingsPanelProps) {
  const [fullName, setFullName] = useState(user.fullName);
  const [studentId, setStudentId] = useState(user.studentId || '');
  const [faculty, setFaculty] = useState(user.faculty || FACULTIES_BY_LANG[lang][0]);
  const [specialization, setSpecialization] = useState(user.specialization || '');
  const [studyYear, setStudyYear] = useState(user.studyYear || '1');
  const [jobTitle, setJobTitle] = useState(user.jobTitle || '');
  const [phone, setPhone] = useState(user.phone || '');
  const [preferredLang, setPreferredLang] = useState<Language>(user.preferredLang || lang);
  const [themePref, setThemePref] = useState<'warm' | 'crisp'>(user.themePref || 'warm');
  const [notifPrefs, setNotifPrefs] = useState<NotificationPrefs>({
    ...DEFAULT_NOTIF_PREFS,
    ...(user.notificationPrefs || {}),
  });

  const [newPassword, setNewPassword] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setStatusMsg('');
    setErrorMsg('');
    try {
      await updateOwnUserProfile(user.uid, {
        fullName: fullName.trim(),
        ...(user.role === 'student'
          ? {
              studentId: studentId.trim(),
              faculty,
              specialization: specialization.trim(),
              studyYear,
            }
          : {
              jobTitle: jobTitle.trim(),
            }),
        phone: phone.trim(),
        preferredLang,
        themePref,
        notificationPrefs: {
          inAppMessages: Boolean(notifPrefs.inAppMessages),
          statusUpdates: Boolean(notifPrefs.statusUpdates),
          slaWarnings: Boolean(notifPrefs.slaWarnings),
          emailAlerts: Boolean(notifPrefs.emailAlerts),
        },
      });
      onChangeLang(preferredLang);
      await onSaved();
      setStatusMsg('Profile & preferences saved.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update profile');
    } finally {
      setSaving(false);
    }
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg('');
    setErrorMsg('');
    if (newPassword.length < 6) {
      setErrorMsg('Password must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirmPw) {
      setErrorMsg('Passwords do not match.');
      return;
    }
    try {
      if (!auth.currentUser) return;
      await updatePassword(auth.currentUser, newPassword);
      setNewPassword('');
      setConfirmPw('');
      setStatusMsg('Password updated successfully.');
    } catch (err: any) {
      if (err?.code === 'auth/requires-recent-login') {
        setErrorMsg('For security, please log out and sign in again before changing your password.');
      } else {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : 'Password change requires a recent sign-in or an email/password account.'
        );
      }
    }
  };

  const isPasswordProvider = auth.currentUser?.providerData.some((p) => p.providerId === 'password');

  return (
    <div className="max-w-2xl space-y-5">
      {statusMsg && (
        <div className="p-3.5 rounded-xl bg-[#ECFDF5] text-xs text-[#0F766E] font-medium">
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-[#FEF2F2] text-xs text-[#B91C1C]">
          {errorMsg}
        </div>
      )}

      <form
        onSubmit={handleSaveProfile}
        className="bg-white border border-[#E2E8F0] rounded-xl p-6 space-y-5"
      >
        <h2 className="text-[18px] font-bold text-[#0F172A]">{t(lang, 'sidebarProfile')}</h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs text-[#64748B] mb-1">{t(lang, 'fullNameLabel')}</label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A]"
            />
          </div>
          <div>
            <label className="block text-xs text-[#64748B] mb-1">{t(lang, 'emailLabel')}</label>
            <input
              type="email"
              disabled
              value={user.email}
              className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg bg-[#F8FAFC] text-[#64748B]"
            />
          </div>
        </div>

        {user.role === 'student' ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-[#64748B] mb-1">{t(lang, 'studentIdLabel')}</label>
              <input
                type="text"
                value={studentId}
                onChange={(e) => setStudentId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A]"
              />
            </div>
            <div>
              <label className="block text-xs text-[#64748B] mb-1">{t(lang, 'facultyLabel')}</label>
              <select
                value={faculty}
                onChange={(e) => setFaculty(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A]"
              >
                {FACULTIES_BY_LANG[lang].map((f) => (
                  <option key={f} value={f}>{f}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-[#64748B] mb-1">{t(lang, 'specializationLabel')}</label>
              <input
                type="text"
                value={specialization}
                onChange={(e) => setSpecialization(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A]"
              />
            </div>
            <div>
              <label className="block text-xs text-[#64748B] mb-1">{t(lang, 'studyYearLabel')}</label>
              <select
                value={studyYear}
                onChange={(e) => setStudyYear(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A]"
              >
                <option value="1">1</option>
                <option value="2">2</option>
                <option value="3">3</option>
                <option value="4">4</option>
                <option value="M1">Master 1</option>
                <option value="M2">Master 2</option>
              </select>
            </div>
          </div>
        ) : (
          <div>
            <label className="block text-xs text-[#64748B] mb-1">{t(lang, 'jobTitleLabel')}</label>
            <input
              type="text"
              value={jobTitle}
              onChange={(e) => setJobTitle(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A]"
            />
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs text-[#64748B] mb-1">{t(lang, 'phoneLabel')}</label>
            <input
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A]"
            />
          </div>
          <div>
            <label className="block text-xs text-[#64748B] mb-1">Language</label>
            <select
              value={preferredLang}
              onChange={(e) => setPreferredLang(e.target.value as Language)}
              className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A]"
            >
              <option value="az">Azərbaycan</option>
              <option value="en">English</option>
              <option value="ru">Русский</option>
            </select>
          </div>
          <div>
            <label className="block text-xs text-[#64748B] mb-1">{t(lang, 'themePrefLabel')}</label>
            <select
              value={themePref}
              onChange={(e) => setThemePref(e.target.value as 'warm' | 'crisp')}
              className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A]"
            >
              <option value="warm">{t(lang, 'themeWarm')}</option>
              <option value="crisp">{t(lang, 'themeCrisp')}</option>
            </select>
          </div>
        </div>

        {/* Notification Preferences */}
        <div className="pt-4 border-t border-[#E2E8F0] space-y-2.5">
          <h3 className="text-xs font-bold uppercase tracking-wide text-[#64748B]">
            {t(lang, 'notifPrefsTitle')}
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs text-[#0F172A]">
            <label className="flex items-center gap-2 p-2.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC]/50">
              <input
                type="checkbox"
                checked={notifPrefs.inAppMessages}
                onChange={(e) => setNotifPrefs((p) => ({ ...p, inAppMessages: e.target.checked }))}
              />
              <span>{t(lang, 'prefInAppMessages')}</span>
            </label>
            <label className="flex items-center gap-2 p-2.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC]/50">
              <input
                type="checkbox"
                checked={notifPrefs.statusUpdates}
                onChange={(e) => setNotifPrefs((p) => ({ ...p, statusUpdates: e.target.checked }))}
              />
              <span>{t(lang, 'prefStatusUpdates')}</span>
            </label>
            <label className="flex items-center gap-2 p-2.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC]/50">
              <input
                type="checkbox"
                checked={notifPrefs.slaWarnings}
                onChange={(e) => setNotifPrefs((p) => ({ ...p, slaWarnings: e.target.checked }))}
              />
              <span>{t(lang, 'prefSlaWarnings')}</span>
            </label>
            <label className="flex items-center gap-2 p-2.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC]/50">
              <input
                type="checkbox"
                checked={notifPrefs.emailAlerts}
                onChange={(e) => setNotifPrefs((p) => ({ ...p, emailAlerts: e.target.checked }))}
              />
              <span>{t(lang, 'prefEmailAlerts')}</span>
            </label>
          </div>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="px-5 py-2.5 text-xs font-semibold text-white bg-[#0B1F3A] rounded-lg hover:bg-[#102A4C] disabled:opacity-50"
        >
          {t(lang, 'saveChanges')}
        </button>
      </form>

      {isPasswordProvider && (
        <form
          onSubmit={handlePasswordChange}
          className="bg-white border border-[#E2E8F0] rounded-xl p-6 space-y-4"
        >
          <h3 className="text-sm font-bold text-[#0F172A]">{t(lang, 'changePasswordTitle')}</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder={t(lang, 'newPasswordLabel')}
              className="px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A]"
            />
            <input
              type="password"
              value={confirmPw}
              onChange={(e) => setConfirmPw(e.target.value)}
              placeholder={t(lang, 'confirmPasswordLabel')}
              className="px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A]"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 text-xs font-semibold text-white bg-[#0E7490] rounded-lg hover:bg-[#0891B2]"
          >
            {t(lang, 'updatePasswordBtn')}
          </button>
        </form>
      )}
    </div>
  );
}
