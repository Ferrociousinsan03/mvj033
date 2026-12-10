import React, { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';

interface Notification {
  id: string;
  title: string;
  message: string;
  type: 'info' | 'warning' | 'alert';
  is_read: boolean;
  created_at: string;
}

const TYPE_DOT: Record<string, string> = {
  info: 'bg-blue-500',
  warning: 'bg-amber-500',
  alert: 'bg-red-500',
};

export function NotificationBell() {
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  async function load() {
    try {
      const d = await api<{ notifications: Notification[]; unread_count: number }>('/notifications/mine');
      setNotifications(d.notifications);
      setUnreadCount(d.unread_count);
    } catch {
      /* non-fatal: notification bell silently stays empty on error */
    }
  }

  useEffect(() => {
    load();
    const interval = setInterval(load, 30000); // poll every 30s
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    function onClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, []);

  async function handleMarkAllRead() {
    await api('/notifications/read-all', { method: 'POST' });
    await load();
  }

  async function handleOpenOne(n: Notification) {
    if (!n.is_read) {
      await api(`/notifications/${n.id}/read`, { method: 'POST' });
      await load();
    }
  }

  return (
    <div className="relative" ref={containerRef}>
      <button
        onClick={() => setOpen((v) => !v)}
        className="relative rounded-md border border-slate-700 px-2.5 py-1.5 text-sm text-slate-300 transition hover:bg-slate-800"
      >
        🔔
        {unreadCount > 0 && (
          <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 z-10 mt-2 w-80 rounded-md border border-slate-800 bg-slate-900 shadow-xl">
          <div className="flex items-center justify-between border-b border-slate-800 px-3 py-2">
            <p className="text-xs font-semibold text-slate-300">Notifications</p>
            {unreadCount > 0 && (
              <button onClick={handleMarkAllRead} className="text-xs text-blue-400 hover:underline">
                Mark all read
              </button>
            )}
          </div>
          <div className="max-h-80 overflow-y-auto">
            {notifications.length === 0 && (
              <p className="px-3 py-4 text-center text-xs text-slate-500">No notifications yet.</p>
            )}
            {notifications.map((n) => (
              <button
                key={n.id}
                onClick={() => handleOpenOne(n)}
                className={
                  'flex w-full gap-2 border-b border-slate-800 px-3 py-2 text-left transition hover:bg-slate-800 ' +
                  (n.is_read ? 'opacity-60' : '')
                }
              >
                <span className={'mt-1 h-2 w-2 shrink-0 rounded-full ' + TYPE_DOT[n.type]} />
                <span>
                  <p className="text-xs font-medium text-slate-200">{n.title}</p>
                  <p className="text-xs text-slate-500">{n.message}</p>
                  <p className="mt-0.5 text-[10px] text-slate-600">{new Date(n.created_at).toLocaleString()}</p>
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
