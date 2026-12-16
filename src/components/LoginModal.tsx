import React, { useState } from 'react';
import {
  AlertCircle,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  LogIn,
  Mail,
  X,
} from 'lucide-react';

export interface AuthSessionUser {
  id: string;
  email: string;
  displayName: string;
}

interface LoginModalProps {
  onClose: () => void;
  onSuccess: (user: AuthSessionUser, token: string) => void;
}

export const LoginModal: React.FC<LoginModalProps> = ({ onClose, onSuccess }) => {
  const [email, setEmail] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = email.trim();
    if (!cleanEmail || !password) {
      setErrorMessage('Vui lòng nhập đầy đủ email và mật khẩu.');
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: cleanEmail, password }),
      });

      const payload = (await res.json().catch(() => ({}))) as {
        token?: string;
        user?: AuthSessionUser;
        error?: string;
      };

      if (!res.ok || !payload.token || !payload.user) {
        throw new Error(payload.error || 'Email hoặc mật khẩu chưa chính xác.');
      }

      onSuccess(payload.user, payload.token);
      onClose();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Lỗi kết nối máy chủ khi đăng nhập.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0A3F46]/45 p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="w-full max-w-md rounded-2xl border border-[#B8D2D6] bg-white p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#D6E7EA] pb-4">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#9ECAD0] bg-[#E3F5F7] text-[#0F4C54]">
              <LogIn className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-base font-extrabold text-[#0F4C54]">
                Đăng nhập hệ thống
              </h2>
              <p className="mt-0.5 text-xs font-medium text-[#274D54]">
                FOH Operations · Xếp ca
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-[#274D54] hover:bg-[#F3FAFB] hover:text-[#0F2C30]"
            aria-label="Đóng"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
          <div>
            <label
              htmlFor="login-email"
              className="block text-xs font-bold text-[#0F2C30]"
            >
              Email đăng nhập
            </label>
            <div className="relative mt-1.5">
              <Mail className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#3C6269]" />
              <input
                id="login-email"
                type="email"
                required
                autoFocus
                autoComplete="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (errorMessage) setErrorMessage(null);
                }}
                placeholder="Nhập email của bạn..."
                className="w-full rounded-xl border border-[#8FBAC0] bg-[#F8FCFD] py-2.5 pr-3.5 pl-10 text-sm font-semibold text-[#0F2C30] placeholder:font-normal placeholder:text-[#5B7C82] focus:border-[#0F4C54] focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="login-password"
              className="block text-xs font-bold text-[#0F2C30]"
            >
              Mật khẩu
            </label>
            <div className="relative mt-1.5">
              <Lock className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#3C6269]" />
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (errorMessage) setErrorMessage(null);
                }}
                placeholder="Nhập mật khẩu..."
                className="w-full rounded-xl border border-[#8FBAC0] bg-[#F8FCFD] py-2.5 pr-10 pl-10 text-sm font-semibold text-[#0F2C30] placeholder:font-normal placeholder:text-[#5B7C82] focus:border-[#0F4C54] focus:bg-white focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute top-1/2 right-3 -translate-y-1/2 rounded p-1 text-[#3C6269] hover:bg-[#E3F5F7] hover:text-[#0F4C54]"
                aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>

          {errorMessage && (
            <div className="flex items-start gap-2 rounded-xl border border-[#E2B4B0] bg-[#FDF2F2] px-3.5 py-2.5 text-xs font-semibold text-[#8F2420]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 border-t border-[#D6E7EA] pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-[#A6C9CE] bg-white px-4 py-2 text-xs font-bold text-[#0F2C30] transition-colors hover:bg-[#F3FAFB]"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#0F4C54] px-5 py-2 text-xs font-extrabold tracking-wide text-white shadow-xs transition-colors hover:bg-[#093338] disabled:cursor-not-allowed disabled:opacity-70"
            >
              {isSubmitting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <LogIn className="h-3.5 w-3.5" />
              )}
              <span>{isSubmitting ? 'Đang đăng nhập...' : 'Đăng nhập'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
