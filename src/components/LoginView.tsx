import React, { useState } from 'react';
import { Eye, EyeOff, ArrowRight, CheckCircle2, Cloud, Loader2 } from 'lucide-react';
import { ASSETS, DEFAULT_USER, UserProfile } from '../data/agriData';
import { ResilientImage, SmartKisanLogo } from './BrandMark';
import { signInWithGoogleFirebase } from '../lib/firebase';

interface LoginViewProps {
  onLogin: (user: UserProfile) => void;
}

export function LoginView({ onLogin }: LoginViewProps) {
  const [mode, setMode] = useState<'login' | 'signup' | 'forgot'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [resetSent, setResetSent] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (mode === 'forgot') {
      if (!email.trim() || !email.includes('@')) {
        setErrorMsg('Please enter a valid farm email address.');
        return;
      }
      setResetSent(true);
      return;
    }

    if (!email.trim()) {
      setErrorMsg('Please enter an email address or use Google Cloud Sync below.');
      return;
    }

    if (!email.includes('@')) {
      setErrorMsg('Enter a valid email address.');
      return;
    }

    if (password.length > 0 && password.length < 4) {
      setErrorMsg('Password must be at least 4 characters.');
      return;
    }

    const derivedName =
      fullName.trim() ||
      email
        .split('@')[0]
        .replace(/[._-]+/g, ' ')
        .replace(/\b\w/g, (c) => c.toUpperCase());

    onLogin({
      ...DEFAULT_USER,
      name: derivedName || DEFAULT_USER.name,
      email: email.trim(),
      authMode: 'local',
    });
  };

  const handleGoogleFirebaseAuth = async () => {
    setErrorMsg(null);
    setAuthBusy(true);
    try {
      const fbUser = await signInWithGoogleFirebase();
      onLogin({
        uid: fbUser.uid,
        name: fbUser.displayName || DEFAULT_USER.name,
        email: fbUser.email || DEFAULT_USER.email,
        farmName: DEFAULT_USER.farmName,
        role: DEFAULT_USER.role,
        avatarUrl: fbUser.photoURL || DEFAULT_USER.avatarUrl,
        authMode: 'firebase',
        defaultLatitude: DEFAULT_USER.defaultLatitude,
        defaultLongitude: DEFAULT_USER.defaultLongitude,
        defaultLocationLabel: DEFAULT_USER.defaultLocationLabel,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Google sign-in was cancelled or blocked.';
      setErrorMsg(msg);
    } finally {
      setAuthBusy(false);
    }
  };

  const handleDemoWorkspace = () => {
    onLogin({ ...DEFAULT_USER, authMode: 'local' });
  };

  return (
    <div className="min-h-screen w-full relative flex items-center justify-center p-4 sm:p-8 bg-[#A3E8A8]">
      {/* Outer framed scenic field canvas matching Smart_Kisan_Login_Page.jpg */}
      <div className="relative w-full max-w-[1220px] min-h-[700px] rounded-2xl overflow-hidden shadow-2xl flex items-center justify-center p-4 sm:p-10">
        <ResilientImage
          src={ASSETS.loginBackdrop}
          alt="Aerial patchwork view of terraced emerald and golden agricultural fields"
          fallbackTitle="Smart Kisan Agricultural Fields"
          className="absolute inset-0 w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-black/15" aria-hidden="true" />

        {/* Centered Frosted White Auth Card */}
        <div className="relative z-10 w-full max-w-[430px] rounded-[28px] bg-white/94 backdrop-blur-md shadow-[0_24px_60px_rgba(6,38,18,0.28)] border border-white/80 px-7 py-8 sm:px-9 sm:py-9">
          <div className="flex flex-col items-center text-center mb-6">
            <SmartKisanLogo size={42} />
            <h1 className="mt-4 font-display text-[30px] font-bold tracking-tight text-[#111C14]">
              {mode === 'login' ? 'Log in' : mode === 'signup' ? 'Create account' : 'Reset password'}
            </h1>
          </div>

          {resetSent ? (
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 text-center space-y-3">
              <CheckCircle2 className="w-8 h-8 text-emerald-700 mx-auto" />
              <p className="text-sm text-emerald-950 font-medium">
                Password reset instructions have been prepared for <span className="font-semibold">{email}</span>.
              </p>
              <button
                type="button"
                onClick={() => {
                  setResetSent(false);
                  setMode('login');
                }}
                className="w-full py-2.5 px-4 rounded-lg bg-[#08710B] hover:bg-[#065A08] text-white text-sm font-semibold transition-colors cursor-pointer"
              >
                Back to Log in
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'signup' && (
                <div>
                  <label htmlFor="sk-name" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Farmer / Agronomist Name
                  </label>
                  <input
                    id="sk-name"
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Rajesh Kumar"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
                  />
                </div>
              )}

              <div>
                <label htmlFor="sk-email" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Email
                </label>
                <input
                  id="sk-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Enter email"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
                />
              </div>

              {mode !== 'forgot' && (
                <div>
                  <label htmlFor="sk-password" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Password
                  </label>
                  <div className="relative">
                    <input
                      id="sk-password"
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter password"
                      className="w-full px-3.5 py-2.5 pr-10 rounded-lg bg-white border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1 cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  <div className="mt-1.5 flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => {
                        setErrorMsg(null);
                        setMode('forgot');
                      }}
                      className="text-xs font-medium text-[#15803D] underline underline-offset-2 hover:text-[#0F5C2C] cursor-pointer"
                    >
                      Forgot password?
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEmail(DEFAULT_USER.email);
                        setPassword('kisan2026');
                        setErrorMsg(null);
                      }}
                      className="text-xs font-medium text-slate-500 hover:text-emerald-700 cursor-pointer"
                    >
                      Fill demo credentials
                    </button>
                  </div>
                </div>
              )}

              {errorMsg && (
                <p role="alert" className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  {errorMsg}
                </p>
              )}

              <button
                type="submit"
                className="w-full py-2.5 px-4 rounded-lg bg-[#08710B] hover:bg-[#065A08] active:scale-[0.99] text-white text-sm font-semibold shadow-sm transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>{mode === 'login' ? 'Log in' : mode === 'signup' ? 'Sign up' : 'Send reset link'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          )}

          {mode !== 'forgot' && (
            <>
              <div className="relative my-5 flex items-center">
                <div className="flex-grow border-t border-slate-200" />
                <span className="px-3 text-xs text-slate-400">or</span>
                <div className="flex-grow border-t border-slate-200" />
              </div>

              <div className="space-y-2.5">
                <button
                  type="button"
                  disabled={authBusy}
                  onClick={handleGoogleFirebaseAuth}
                  className="w-full py-2.5 px-4 rounded-lg bg-[#111315] hover:bg-[#1E2226] disabled:opacity-60 text-white text-sm font-medium transition-colors flex items-center justify-center gap-2.5 cursor-pointer"
                >
                  {authBusy ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="#EA4335"
                        d="M12 10.2v3.9h5.4c-.2 1.3-1.5 3.8-5.4 3.8-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.3 14.6 2.4 12 2.4 6.7 2.4 2.4 6.7 2.4 12S6.7 21.6 12 21.6c6.9 0 9.6-4.8 9.6-7.3 0-.5 0-.9-.1-1.3H12z"
                      />
                      <path
                        fill="#34A853"
                        d="M3.5 7.4l3.2 2.4C7.6 7.8 9.6 6.4 12 6.4c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.3 14.6 2.4 12 2.4c-3.7 0-6.9 2.1-8.5 5z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M12 21.6c2.5 0 4.6-.8 6.1-2.3l-2.8-2.3c-.8.5-1.8.9-3.3.9-3.8 0-5.1-2.5-5.4-3.7l-3.2 2.5C5 19.6 8.2 21.6 12 21.6z"
                      />
                      <path
                        fill="#4285F4"
                        d="M21.5 13H12v3.9h5.4c-.3 1.2-1 2.2-1.9 2.8l2.8 2.3c1.6-1.5 2.7-3.8 2.7-6.8 0-.8-.1-1.5-.2-2.2z"
                      />
                    </svg>
                  )}
                  <span>Sign in with Google (Cloud Sync)</span>
                </button>

                <button
                  type="button"
                  onClick={handleDemoWorkspace}
                  className="w-full py-2.5 px-4 rounded-lg bg-[#F1F5F2] hover:bg-[#E2ECE5] border border-emerald-200 text-emerald-950 text-sm font-medium transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Cloud className="w-4 h-4 text-emerald-700" />
                  <span>Explore Local Demo Workspace</span>
                </button>
              </div>
            </>
          )}

          <p className="mt-5 text-center text-xs text-slate-600">
            {mode === 'login' ? (
              <>
                Don&apos;t have an account?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg(null);
                    setMode('signup');
                  }}
                  className="font-semibold text-[#15803D] underline underline-offset-2 hover:text-[#0F5C2C] cursor-pointer"
                >
                  Sign up
                </button>
              </>
            ) : (
              <>
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg(null);
                    setMode('login');
                  }}
                  className="font-semibold text-[#15803D] underline underline-offset-2 hover:text-[#0F5C2C] cursor-pointer"
                >
                  Log in
                </button>
              </>
            )}
          </p>
        </div>
      </div>
    </div>
  );
}
