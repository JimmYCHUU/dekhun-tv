'use client';

import { useState, useEffect } from 'react';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api';

/**
 * Push notification opt-in prompt.
 * Shows a slide-up banner after 10 seconds on first visit.
 * On accept → requests browser Notification permission → gets FCM token → subscribes.
 */
export default function PushNotificationPrompt() {
  const [visible, setVisible] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    // Don't show if already subscribed or dismissed
    if (typeof window === 'undefined') return;
    const dismissed = localStorage.getItem('dekhun_push_dismissed');
    const subscribed = localStorage.getItem('dekhun_push_subscribed');

    if (dismissed || subscribed) return;

    // Don't show if notifications not supported
    if (!('Notification' in window) || !('serviceWorker' in navigator)) return;

    // Already granted — auto-subscribe silently
    if (Notification.permission === 'granted') {
      handleSubscribe(true);
      return;
    }

    // Denied — don't bother
    if (Notification.permission === 'denied') return;

    // Show prompt after 10 seconds
    const timer = setTimeout(() => setVisible(true), 10_000);
    return () => clearTimeout(timer);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleSubscribe(silent = false) {
    setLoading(true);
    try {
      // Request browser notification permission
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        if (!silent) dismiss();
        setLoading(false);
        return;
      }

      // Dynamically import firebase to keep initial bundle small
      const { requestFcmToken } = await import('@/lib/firebase');
      const token = await requestFcmToken();

      if (token) {
        // Send to backend
        await fetch(`${API_BASE}/push/subscribe`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ fcmToken: token, deviceType: 'WEB' }),
        });

        localStorage.setItem('dekhun_push_subscribed', 'true');
        localStorage.setItem('dekhun_fcm_token', token);
      }
    } catch (err) {
      console.error('Push subscription failed:', err);
    } finally {
      setLoading(false);
      setVisible(false);
    }
  }

  function dismiss() {
    localStorage.setItem('dekhun_push_dismissed', 'true');
    setVisible(false);
  }

  if (!visible) return null;

  return (
    <div className="fixed bottom-4 left-4 right-4 z-50 sm:left-auto sm:right-4 sm:max-w-sm animate-slide-up">
      <div className="bg-ink text-white rounded-xl shadow-2xl p-5 border border-white/10">
        {/* Bell icon + message */}
        <div className="flex items-start gap-3">
          <div className="shrink-0 w-10 h-10 rounded-full bg-brand flex items-center justify-center text-lg">
            🔔
          </div>
          <div className="flex-1">
            <h3 className="font-bn-serif text-base font-bold mb-1">
              ব্রেকিং নিউজ আপডেট পান
            </h3>
            <p className="text-sm text-white/60 font-bn-sans leading-relaxed">
              গুরুত্বপূর্ণ খবর সবার আগে পেতে পুশ নোটিফিকেশন চালু করুন।
            </p>
          </div>
        </div>

        {/* Action buttons */}
        <div className="flex items-center gap-3 mt-4">
          <button
            onClick={() => handleSubscribe(false)}
            disabled={loading}
            className="flex-1 py-2.5 bg-brand hover:bg-brand-dark text-white text-sm font-semibold rounded-lg transition disabled:opacity-50 font-ui"
          >
            {loading ? 'অপেক্ষা করুন...' : 'হ্যাঁ, চালু করুন'}
          </button>
          <button
            onClick={dismiss}
            className="px-4 py-2.5 text-white/50 hover:text-white text-sm transition font-ui"
          >
            পরে
          </button>
        </div>
      </div>
    </div>
  );
}
