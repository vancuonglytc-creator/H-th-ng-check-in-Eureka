import React, { useState } from 'react';
import { Eye, EyeOff, Lock, ShieldAlert, ShieldCheck } from 'lucide-react';
import { ADMIN_PASSWORD_SHA256, sha256Hex } from '../data/routes';

interface AdminPasswordGateProps {
  onSuccess: () => void;
  title?: string;
  subtitle?: string;
}

export const AdminPasswordGate: React.FC<AdminPasswordGateProps> = ({
  onSuccess,
  title = 'Đăng nhập Quản trị BTC',
  subtitle = 'Vui lòng nhập mật khẩu quản trị để truy cập bảng điều khiển thống kê và cấu hình hệ thống VCK Euréka 28.',
}) => {
  const [password, setPassword] = useState<string>('');
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [isChecking, setIsChecking] = useState<boolean>(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password) {
      setErrorMsg('Vui lòng nhập mật khẩu quản trị.');
      return;
    }
    setIsChecking(true);
    setErrorMsg('');

    try {
      const digest = await sha256Hex(password);
      if (digest === ADMIN_PASSWORD_SHA256) {
        onSuccess();
      } else {
        setErrorMsg('Mật khẩu không chính xác. Vui lòng thử lại.');
      }
    } finally {
      setIsChecking(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-56px)] flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 sm:p-8">
        <div className="w-11 h-11 rounded-xl bg-sky-50 border border-sky-200 text-[#0B3D78] flex items-center justify-center mb-4">
          <Lock className="w-5 h-5" />
        </div>

        <h1 className="text-xl font-bold text-slate-900">{title}</h1>
        <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">{subtitle}</p>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-6 space-y-4">
          <div>
            <label
              htmlFor="admin-password-input"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Mật khẩu quản trị
            </label>
            <div className="relative">
              <input
                id="admin-password-input"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (errorMsg) setErrorMsg('');
                }}
                autoFocus
                autoComplete="current-password"
                placeholder="Nhập mật khẩu..."
                className="w-full pl-3.5 pr-11 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-xl bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0B3D78]/20 focus:border-[#0B3D78]"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                className="absolute right-2 top-1/2 -translate-y-1/2 w-9 h-9 flex items-center justify-center text-slate-500 hover:text-slate-800 rounded-lg cursor-pointer"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {errorMsg && (
            <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs font-medium text-red-800">
              {errorMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={isChecking}
            className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#0B3D78] hover:bg-[#082D5A] text-white text-sm font-semibold transition-colors cursor-pointer disabled:opacity-60"
          >
            {isChecking ? 'Đang xác thực...' : 'Xác nhận đăng nhập'}
          </button>
        </form>
      </div>
    </div>
  );
};

interface RootGateViewProps {
  onAdminAuthenticated: () => void;
}

export const RootGateView: React.FC<RootGateViewProps> = ({ onAdminAuthenticated }) => {
  const [showAdminLogin, setShowAdminLogin] = useState<boolean>(false);

  if (showAdminLogin) {
    return (
      <AdminPasswordGate
        onSuccess={onAdminAuthenticated}
        title="Đăng nhập Quản trị BTC"
        subtitle="Sau khi đăng nhập, bạn có thể truy cập quản trị, xem thử các trang và lấy 3 đường link phân quyền chính xác."
      />
    );
  }

  return (
    <div className="min-h-[calc(100vh-56px)] flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-lg bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 text-center">
        <div className="w-12 h-12 rounded-xl bg-sky-50 border border-sky-200 text-[#0B3D78] flex items-center justify-center mx-auto mb-4">
          <ShieldCheck className="w-6 h-6" />
        </div>
        <p className="text-xs font-medium text-slate-500">
          Vòng Chung kết Giải thưởng SVNCKH Euréka lần thứ 28 — 2026
        </p>
        <h1 className="text-2xl font-bold text-slate-900 mt-1.5">
          Hệ thống Quản lý & Điểm danh thí sinh
        </h1>
        <p className="text-sm text-slate-600 mt-2.5 leading-relaxed">
          Hệ thống phân quyền chặt chẽ theo từng đường dẫn riêng biệt cho Cán bộ điểm danh, Thí sinh
          dự thi và Quản trị viên. Vui lòng mở đúng đường dẫn do Ban Tổ chức cung cấp.
        </p>

        <div className="mt-6 pt-5 border-t border-slate-100">
          <button
            type="button"
            onClick={() => setShowAdminLogin(true)}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] rounded-xl bg-[#0B3D78] hover:bg-[#082D5A] text-white text-sm font-semibold transition-colors cursor-pointer"
          >
            <Lock className="w-4 h-4" />
            Đăng nhập Quản trị BTC
          </button>
        </div>
      </div>
    </div>
  );
};

export const InvalidRouteView: React.FC = () => {
  return (
    <div className="min-h-[calc(100vh-56px)] flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-md bg-white border border-red-200 rounded-2xl p-6 sm:p-8 text-center">
        <div className="w-12 h-12 rounded-xl bg-red-50 border border-red-200 text-red-600 flex items-center justify-center mx-auto mb-4">
          <ShieldAlert className="w-6 h-6" />
        </div>
        <h1 className="text-xl font-bold text-slate-900">
          Đường dẫn không hợp lệ
        </h1>
        <p className="text-sm text-slate-600 mt-2 leading-relaxed">
          Địa chỉ bạn vừa truy cập không tồn tại hoặc đã nhập sai ký tự. Hệ thống chỉ cho phép truy
          cập khi nhập chính xác tuyệt đối đường link do Ban Tổ chức cung cấp.
        </p>
      </div>
    </div>
  );
};
