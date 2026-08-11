'use client';

import { useState, type FormEvent } from 'react';
import { useAuth } from '@/lib/auth-context';

export default function AdminLoginPage() {
  const { login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      await login(email, password);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#FDFAF6]">
      <div className="w-full max-w-md p-8 bg-white rounded-xl shadow-lg border border-[#F5ECE0]">
        {/* Logo area */}
        <div className="text-center mb-8">
          <img src="/logo.png" alt="দেখুন টিভি" className="h-16 w-16 rounded-xl mx-auto mb-2" />
          <p className="text-sm text-[#6B4A28] mt-1">
            CMS Admin Panel
          </p>
        </div>

        {/* Error message */}
        {error && (
          <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label
              htmlFor="email"
              className="block text-sm font-medium text-[#3D2A10] mb-1"
            >
              Email
            </label>
            <input
              id="email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-4 py-2.5 border border-[#F5ECE0] rounded-lg bg-[#FDFAF6] text-[#1A1108] focus:outline-none focus:ring-2 focus:ring-[#D56001] focus:border-transparent transition"
              placeholder="editor@dekhuntv.com"
            />
          </div>

          <div>
            <label
              htmlFor="password"
              className="block text-sm font-medium text-[#3D2A10] mb-1"
            >
              Password
            </label>
            <input
              id="password"
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-4 py-2.5 border border-[#F5ECE0] rounded-lg bg-[#FDFAF6] text-[#1A1108] focus:outline-none focus:ring-2 focus:ring-[#D56001] focus:border-transparent transition"
              placeholder="••••••••"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 bg-[#D56001] hover:bg-[#A84A01] text-white font-semibold rounded-lg transition disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loading ? 'Signing in...' : 'Sign In'}
          </button>
        </form>

        <div className="mt-6 text-center">
          <a
            href="/admin/forgot-password"
            className="text-sm text-[#D56001] hover:text-[#A84A01] transition"
          >
            Forgot password?
          </a>
        </div>
      </div>
    </div>
  );
}
