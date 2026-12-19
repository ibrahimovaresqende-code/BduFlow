import { useState } from 'react';
import {
  browserLocalPersistence,
  browserSessionPersistence,
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  sendEmailVerification,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
} from 'firebase/auth';
import { ArrowLeft, Eye, EyeOff } from 'lucide-react';
import { auth } from '../firebase';
import { BrandLogo } from './BrandLogo';
import { LanguageSwitcher } from './design-system/NavySidebar';
import { FACULTIES_BY_LANG, t } from '../i18n/translations';
import { ensureAuthenticatedUserProfile } from '../services/firestoreService';
import type { Language } from '../types';

interface AuthPagesProps {
  mode: 'login' | 'register';
  lang: Language;
  onChangeLang: (l: Language) => void;
  onSwitchMode: (mode: 'login' | 'register') => void;
  onBackHome: () => void;
  onAuthComplete: () => void;
}

export function AuthPages({
  mode,
  lang,
  onChangeLang,
  onSwitchMode,
  onBackHome,
  onAuthComplete,
}: AuthPagesProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [fullName, setFullName] = useState('');
  const [studentId, setStudentId] = useState('');
  const [faculty, setFaculty] = useState(FACULTIES_BY_LANG[lang][0]);
  const [specialization, setSpecialization] = useState('');
  const [studyYear, setStudyYear] = useState('1');
  const [agreedTerms, setAgreedTerms] = useState(false);

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  const [resetMode, setResetMode] = useState(false);

  const mapAuthError = (err: unknown): string => {
    const code = (err as { code?: string })?.code || '';
    if (code === 'auth/operation-not-allowed' || code === 'auth/admin-restricted-operation') {
      return lang === 'az'
        ? 'E-poçt/Şifrə girişi Firebase Konsolunda hələ aktiv edilməyib. Zəhmət olmasa "Google ilə davam et" düyməsini istifadə edin.'
        : lang === 'ru'
        ? 'Вход по эл. почте и паролю еще не включен в Firebase Console. Используйте «Войти через Google».'
        : 'Email/Password sign-in is not yet enabled in Firebase Console. Please use "Continue with Google".';
    }
    if (code === 'auth/email-already-in-use') {
      return lang === 'az' ? 'Bu e-poçt ünvanı artıq qeydiyyatdan keçib.' : lang === 'ru' ? 'Этот email уже зарегистрирован.' : 'An account with this email already exists.';
    }
    if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
      return lang === 'az' ? 'E-poçt və ya şifrə yanlışdır.' : lang === 'ru' ? 'Неверный email или пароль.' : 'Invalid email or password.';
    }
    if (code === 'auth/popup-closed-by-user') {
      return lang === 'az' ? 'Google giriş pəncərəsi bağlandı.' : lang === 'ru' ? 'Окно входа Google закрыто.' : 'Google sign-in window was closed.';
    }
    return err instanceof Error ? err.message : 'Authentication failed.';
  };

  const handleGoogleAuth = async () => {
    setErrorMsg('');
    setInfoMsg('');
    setLoading(true);
    try {
      await setPersistence(auth, rememberMe ? browserLocalPersistence : browserSessionPersistence);
      const provider = new GoogleAuthProvider();
      await signInWithPopup(auth, provider);
      await ensureAuthenticatedUserProfile(
        mode === 'register'
          ? {
              fullName: fullName.trim() || undefined,
              studentId: studentId.trim() || undefined,
              faculty,
              specialization: specialization.trim() || undefined,
              studyYear,
              preferredLang: lang,
            }
          : { preferredLang: lang }
      );
      onAuthComplete();
    } catch (err) {
      setErrorMsg(mapAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');
    if (!email.trim() || !password) {
      setErrorMsg(lang === 'az' ? 'E-poçt və şifrə daxil edin.' : lang === 'ru' ? 'Введите email и пароль.' : 'Please enter email and password.');
      return;
    }
    setLoading(true);
    try {
      await setPersistence(auth, rememberMe ? browserLocalPersistence : browserSessionPersistence);
      await signInWithEmailAndPassword(auth, email.trim(), password);
      await ensureAuthenticatedUserProfile({ preferredLang: lang });
      onAuthComplete();
    } catch (err) {
      setErrorMsg(mapAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');
    if (!fullName.trim() || !email.trim() || !studentId.trim() || !specialization.trim()) {
      setErrorMsg(
        lang === 'az'
          ? 'Zəhmət olmasa bütün tələb olunan sahələri doldurun.'
          : lang === 'ru'
          ? 'Пожалуйста, заполните все обязательные поля.'
          : 'Please complete all required fields.'
      );
      return;
    }
    if (password.length < 6) {
      setErrorMsg(
        lang === 'az'
          ? 'Şifrə ən azı 6 simvoldan ibarət olmalıdır.'
          : lang === 'ru'
          ? 'Пароль должен содержать не менее 6 символов.'
          : 'Password must be at least 6 characters.'
      );
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg(
        lang === 'az' ? 'Şifrələr uyğun gəlmir.' : lang === 'ru' ? 'Пароли не совпадают.' : 'Passwords do not match.'
      );
      return;
    }
    if (!agreedTerms) {
      setErrorMsg(
        lang === 'az'
          ? 'Davam etmək üçün şərtləri qəbul etməlisiniz.'
          : lang === 'ru'
          ? 'Необходимо принять условия использования.'
          : 'You must agree to the terms to register.'
      );
      return;
    }

    setLoading(true);
    try {
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      await updateProfile(cred.user, { displayName: fullName.trim() });
      try {
        const regPayload = JSON.stringify({
          uid: cred.user.uid,
          fullName: fullName.trim(),
          studentId: studentId.trim(),
          faculty,
          specialization: specialization.trim(),
          studyYear,
          preferredLang: lang,
        });
        sessionStorage.setItem('bduflow_pending_reg', regPayload);
        localStorage.setItem(`bduflow_pending_reg_${cred.user.uid}`, regPayload);
      } catch {
        // Ignore storage unavailable
      }
      await sendEmailVerification(cred.user);
      setInfoMsg(
        lang === 'az'
          ? 'Hesab yaradıldı. Zəhmət olmasa e-poçtunuza göndərilən təsdiq linkinə klikləyin.'
          : lang === 'ru'
          ? 'Аккаунт создан. Перейдите по ссылке подтверждения в отправленном письме.'
          : 'Account created. Please check your inbox and click the verification link before signing in.'
      );
    } catch (err) {
      setErrorMsg(mapAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');
    if (!email.trim()) {
      setErrorMsg(lang === 'az' ? 'E-poçt ünvanınızı daxil edin.' : lang === 'ru' ? 'Введите email.' : 'Enter your email address.');
      return;
    }
    setLoading(true);
    try {
      await sendPasswordResetEmail(auth, email.trim());
      setInfoMsg(
        lang === 'az'
          ? 'Şifrə bərpa linki e-poçtunuza göndərildi.'
          : lang === 'ru'
          ? 'Ссылка для сброса пароля отправлена на почту.'
          : 'Password reset link sent to your email.'
      );
      setResetMode(false);
    } catch (err) {
      setErrorMsg(mapAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F7FA] flex flex-col justify-between p-4 sm:p-8 text-[#0F172A]">
      <div className="max-w-5xl w-full mx-auto flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBackHome}
          className="inline-flex items-center gap-2 text-sm font-medium text-[#64748B] hover:text-[#0B1F3A]"
        >
          <ArrowLeft className="w-4 h-4" />
          <BrandLogo size="sm" />
        </button>

        <LanguageSwitcher lang={lang} onChangeLang={onChangeLang} variant="light" />
      </div>

      <div className="max-w-lg w-full mx-auto my-8 bg-white border border-[#E2E8F0] rounded-xl p-6 sm:p-8">
        <h1 className="text-[22px] font-bold text-[#0F172A] mb-1">
          {mode === 'login' ? t(lang, 'loginTitle') : t(lang, 'registerTitle')}
        </h1>
        <p className="text-sm text-[#64748B] mb-6">
          {mode === 'login' ? t(lang, 'loginSubtitle') : t(lang, 'registerSubtitle')}
        </p>

        {errorMsg && (
          <div className="mb-4 p-3 rounded-lg bg-[#FEF2F2] text-xs text-[#B91C1C]">
            {errorMsg}
          </div>
        )}
        {infoMsg && (
          <div className="mb-4 p-3 rounded-lg bg-[#ECFDF5] text-xs text-[#0F766E]">
            {infoMsg}
          </div>
        )}

        <button
          type="button"
          disabled={loading}
          onClick={handleGoogleAuth}
          className="w-full flex items-center justify-center gap-2.5 px-4 py-2.5 text-sm font-semibold border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A] hover:bg-[#F8FAFC] transition-colors mb-5 disabled:opacity-60"
        >
          <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
            <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
            <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
            <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
            <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
          </svg>
          <span>{t(lang, 'googleSignInButton')}</span>
        </button>

        <div className="relative flex items-center justify-center my-4">
          <div className="border-t border-[#E2E8F0] w-full" />
          <span className="bg-white px-3 text-xs text-[#64748B]">
            {lang === 'az' ? 'və ya' : lang === 'ru' ? 'или' : 'or'}
          </span>
          <div className="border-t border-[#E2E8F0] w-full" />
        </div>

        {resetMode ? (
          <form onSubmit={handleResetPassword} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-[#0F172A] mb-1">
                {t(lang, 'emailLabel')}
              </label>
              <input
                type="email"
                required
                maxLength={200}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg bg-white"
              />
            </div>
            <div className="flex items-center gap-3">
              <button
                type="submit"
                disabled={loading}
                className="flex-1 py-2.5 text-sm font-semibold text-white bg-[#0B1F3A] rounded-lg hover:bg-[#102A4C]"
              >
                {t(lang, 'forgotPassword')}
              </button>
              <button
                type="button"
                onClick={() => setResetMode(false)}
                className="px-4 py-2.5 text-sm border border-[#E2E8F0] rounded-lg"
              >
                {t(lang, 'cancel')}
              </button>
            </div>
          </form>
        ) : mode === 'login' ? (
          <form onSubmit={handleLoginSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-[#0F172A] mb-1">
                {t(lang, 'emailLabel')}
              </label>
              <input
                type="email"
                required
                maxLength={200}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@bsu.edu.az"
                className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg bg-white focus:outline-none focus:border-[#0E7490]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#0F172A] mb-1">
                {t(lang, 'passwordLabel')}
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full px-3 py-2 pr-10 text-sm border border-[#E2E8F0] rounded-lg bg-white focus:outline-none focus:border-[#0E7490]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label="Toggle password visibility"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#0F172A]"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between text-xs">
              <label className="inline-flex items-center gap-2 text-[#64748B]">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="rounded border-[#E2E8F0]"
                />
                <span>{t(lang, 'rememberMe')}</span>
              </label>
              <button
                type="button"
                onClick={() => setResetMode(true)}
                className="text-[#0E7490] hover:underline"
              >
                {t(lang, 'forgotPassword')}
              </button>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 text-sm font-semibold text-white bg-[#0B1F3A] rounded-lg hover:bg-[#102A4C] transition-colors disabled:opacity-60"
            >
              {t(lang, 'loginButton')}
            </button>
          </form>
        ) : (
          <form onSubmit={handleRegisterSubmit} className="space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-[#0F172A] mb-1">
                  {t(lang, 'fullNameLabel')}
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg bg-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0F172A] mb-1">
                  {t(lang, 'studentIdLabel')}
                </label>
                <input
                  type="text"
                  required
                  maxLength={40}
                  value={studentId}
                  onChange={(e) => setStudentId(e.target.value)}
                  placeholder="BDU-2026-0142"
                  className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg bg-white"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#0F172A] mb-1">
                {t(lang, 'emailLabel')}
              </label>
              <input
                type="email"
                required
                maxLength={200}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg bg-white"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-[#0F172A] mb-1">
                  {t(lang, 'facultyLabel')}
                </label>
                <select
                  value={faculty}
                  onChange={(e) => setFaculty(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg bg-white"
                >
                  {FACULTIES_BY_LANG[lang].map((f) => (
                    <option key={f} value={f}>{f}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0F172A] mb-1">
                  {t(lang, 'studyYearLabel')}
                </label>
                <select
                  value={studyYear}
                  onChange={(e) => setStudyYear(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg bg-white"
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

            <div>
              <label className="block text-xs font-medium text-[#0F172A] mb-1">
                {t(lang, 'specializationLabel')}
              </label>
              <input
                type="text"
                required
                maxLength={120}
                value={specialization}
                onChange={(e) => setSpecialization(e.target.value)}
                placeholder="Computer Science"
                className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg bg-white"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-[#0F172A] mb-1">
                  {t(lang, 'passwordLabel')}
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full px-3 py-2 pr-9 text-sm border border-[#E2E8F0] rounded-lg bg-white"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label="Toggle password"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#64748B]"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0F172A] mb-1">
                  {t(lang, 'confirmPasswordLabel')}
                </label>
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg bg-white"
                />
              </div>
            </div>

            <label className="flex items-start gap-2 text-xs text-[#64748B] pt-1">
              <input
                type="checkbox"
                checked={agreedTerms}
                onChange={(e) => setAgreedTerms(e.target.checked)}
                className="mt-0.5 rounded border-[#E2E8F0]"
              />
              <span>{t(lang, 'agreeTerms')}</span>
            </label>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 text-sm font-semibold text-white bg-[#0B1F3A] rounded-lg hover:bg-[#102A4C] transition-colors disabled:opacity-60"
            >
              {t(lang, 'registerButton')}
            </button>
          </form>
        )}

        <div className="mt-6 pt-5 border-t border-[#E2E8F0] text-center text-xs text-[#64748B]">
          {mode === 'login' ? (
            <>
              {t(lang, 'noAccount')}{' '}
              <button type="button" onClick={() => onSwitchMode('register')} className="text-[#0E7490] font-semibold hover:underline">
                {t(lang, 'navRegister')}
              </button>
            </>
          ) : (
            <>
              {t(lang, 'haveAccount')}{' '}
              <button type="button" onClick={() => onSwitchMode('login')} className="text-[#0E7490] font-semibold hover:underline">
                {t(lang, 'navLogin')}
              </button>
            </>
          )}
        </div>
      </div>

      <div className="text-center text-xs text-[#64748B]">
        © {new Date().getFullYear()} BduFlow
      </div>
    </div>
  );
}
