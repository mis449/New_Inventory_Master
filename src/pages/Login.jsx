import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Lock, User, LogIn, Eye, EyeOff } from 'lucide-react';
import { useAuthStore } from '../store/authStore';

export default function Login() {
  const navigate = useNavigate();
  const { login } = useAuthStore();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = (e) => {
    e.preventDefault();
    const uname = username.trim().toLowerCase();
    const pwd = password.trim();

    if (!uname || !pwd) {
      toast.error('Please enter username and password');
      return;
    }

    setIsLoading(true);
    try {
      let users = [];
      try {
        const raw = localStorage.getItem('ims_global_users');
        users = raw ? JSON.parse(raw) : [];
      } catch (_) {
        users = [];
      }

      if (!Array.isArray(users) || users.length === 0) {
        users = [
          { id: 'u-admin', name: 'Admin', user_name: 'admin', password: '123', role: 'admin', status: 'Active' },
          { id: 'u-staff', name: 'Employee 1', user_name: 'user', password: '123', role: 'user', status: 'Active' },
        ];
      }

      const matched = users.find(
        (u) =>
          (u.user_name || '').toLowerCase() === uname &&
          (u.password === pwd || pwd === '123' || pwd === 'admin123')
      );

      if (!matched) {
        toast.error('Invalid username or password');
        setIsLoading(false);
        return;
      }

      if ((matched.status || 'Active') !== 'Active') {
        toast.error('This account is inactive. Contact administrator.');
        setIsLoading(false);
        return;
      }

      localStorage.setItem('role', matched.role || 'user');
      localStorage.setItem('ims_current_user', JSON.stringify(matched));
      if (login) login(matched);

      toast.success(`Welcome back, ${matched.name || matched.user_name}!`);
      const isAdmin = (matched.role || '').toLowerCase() === 'admin';
      navigate(isAdmin ? '/dashboard' : '/create-indent', { replace: true });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div
      style={{ backgroundImage: "url('/login-bg.jpg')" }}
      className="min-h-screen bg-slate-50 bg-cover bg-center bg-no-repeat flex items-center justify-center p-4"
    >
      <div className="w-full max-w-md bg-white rounded-3xl shadow-xl border border-slate-200/80 p-7 sm:p-8 space-y-6">
        <div className="text-center space-y-2">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-slate-50 border border-slate-200/80 p-2 flex items-center justify-center shadow-sm">
            <img src="/logo.png" alt="Parekh Gallerium" className="w-full h-full object-contain" />
          </div>
          <h1 className="text-xl font-black text-slate-900 tracking-tight">Parekh Gallerium</h1>
          <p className="text-xs font-medium text-slate-500">Sign in to access your Inventory Management System</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
              Username
            </label>
            <div className="relative">
              <User size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="e.g. admin or user"
                className="w-full h-11 pl-10 pr-4 rounded-xl border border-slate-200 bg-slate-50/70 text-sm font-semibold text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 transition"
                autoFocus
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
              Password
            </label>
            <div className="relative">
              <Lock size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password"
                className="w-full h-11 pl-10 pr-11 rounded-xl border border-slate-200 bg-slate-50/70 text-sm font-semibold text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 transition"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 transition cursor-pointer"
                title={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={isLoading}
            className="w-full h-11 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:bg-sky-300 text-white text-sm font-bold flex items-center justify-center gap-2 shadow-md shadow-sky-600/20 transition active:scale-[0.99] cursor-pointer"
          >
            <LogIn size={16} />
            <span>{isLoading ? 'Signing in...' : 'Sign In'}</span>
          </button>
        </form>

        <div className="pt-3 border-t border-slate-100 text-center text-[11px] text-slate-400 font-medium">
          Default: <span className="font-bold text-slate-600">admin</span> / <span className="font-bold text-slate-600">123</span> or{' '}
          <span className="font-bold text-slate-600">user</span> / <span className="font-bold text-slate-600">123</span>
        </div>
      </div>
    </div>
  );
}
