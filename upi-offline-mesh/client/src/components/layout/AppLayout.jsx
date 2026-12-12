import React, { useEffect, useState } from 'react';
import { NavLink, Link, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Send,
  Radio,
  ArrowLeftRight,
  ShieldAlert,
  UserCheck,
  LogOut,
  ShieldCheck,
  Menu,
  X,
  Clock
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useMeshSocket } from '../../context/MeshSocketContext';

const NAV_ITEMS = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/send', label: 'Send Money', icon: Send, tag: 'SIGN' },
  { to: '/mesh', label: 'Mesh Network', icon: Radio },
  { to: '/transactions', label: 'Transactions', icon: ArrowLeftRight },
  { to: '/security', label: 'Security Lab', icon: ShieldAlert, tag: 'LAB' },
  { to: '/profile', label: 'Profile', icon: UserCheck }
];

const ROUTE_TITLES = {
  '/dashboard': 'COMMAND OVERVIEW',
  '/send': 'PAYMENT INITIATION',
  '/mesh': 'MESH NETWORK TOPOLOGY',
  '/transactions': 'TRANSACTION FLOW ANALYZER',
  '/security': 'CRYPTO SECURITY LAB',
  '/profile': 'IDENTITY & DEVICE KEYS'
};

export default function AppLayout({ children }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [nowStr, setNowStr] = useState(() => new Date().toLocaleTimeString());
  const { user, logout } = useAuth();
  const { wsConnected, stats } = useMeshSocket();
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    const timer = setInterval(() => setNowStr(new Date().toLocaleTimeString()), 1000);
    return () => clearInterval(timer);
  }, []);

  const pageTitle =
    ROUTE_TITLES[location.pathname] ||
    (location.pathname.startsWith('/status/')
      ? 'PAYMENT STATUS TIMELINE'
      : location.pathname.startsWith('/transactions/')
      ? 'TRANSACTION VERIFICATION DETAIL'
      : 'COMMAND OVERVIEW');

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const initials = (user?.name || 'U')
    .split(' ')
    .map((p) => p[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);

  const SidebarContent = () => (
    <div className="flex flex-col h-full bg-[#070d0a] border-r border-emerald-500/15 w-64 select-none">
      {/* Brand */}
      <div className="px-5 py-5 border-b border-emerald-500/15 flex items-center justify-between">
        <Link to="/dashboard" className="flex items-center gap-3" onClick={() => setMobileOpen(false)}>
          <div className="w-9 h-9 rounded-xl bg-emerald-500/10 border border-emerald-500/40 flex items-center justify-center text-emerald-400 shadow-[0_0_15px_rgba(16,185,129,0.18)]">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <div className="text-base font-bold tracking-wide text-slate-100">SetuPay</div>
            <div className="text-[10px] font-mono tracking-widest text-emerald-400/80 uppercase">
              Mesh Protocol
            </div>
          </div>
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="lg:hidden text-slate-400 hover:text-slate-200 p-1"
          aria-label="Close navigation"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Main Nav */}
      <nav className="flex-1 px-3 py-5 space-y-1.5 overflow-y-auto">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                `flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all border ${
                  isActive
                    ? 'bg-emerald-500/12 border-emerald-500/40 text-emerald-300 shadow-[0_0_16px_rgba(16,185,129,0.12)]'
                    : 'border-transparent text-slate-400 hover:text-slate-100 hover:bg-emerald-500/5'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <span className="flex items-center gap-3">
                    <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-emerald-400' : ''}`} />
                    <span>{item.label}</span>
                  </span>
                  {isActive ? (
                    <span className="w-1 h-4 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
                  ) : item.tag ? (
                    <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/25 text-emerald-400">
                      {item.tag}
                    </span>
                  ) : null}
                </>
              )}
            </NavLink>
          );
        })}
      </nav>

      {/* Bottom System Status + Logout */}
      <div className="p-4 border-t border-emerald-500/15 space-y-3">
        <div className="bg-[#050a07] border border-emerald-500/15 rounded-xl p-3 space-y-1.5 text-[11px] font-mono">
          <div className="flex items-center justify-between">
            <span className="text-slate-500">WS STREAM</span>
            <span className={wsConnected ? 'text-emerald-400' : 'text-rose-400'}>
              {wsConnected ? 'ACTIVE' : 'OFFLINE'}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-slate-500">LEDGER DB</span>
            <span className={stats.dbConnected ? 'text-emerald-400' : 'text-amber-400'}>
              {stats.dbConnected ? 'ATLAS' : 'STANDBY'}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-slate-500">IDEMPOTENCY</span>
            <span className={stats.redisConnected ? 'text-emerald-400' : 'text-amber-400'}>
              {stats.redisConnected ? 'REDIS' : 'LOCAL'}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={handleLogout}
          className="w-full flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl text-xs font-mono font-medium border border-emerald-500/20 text-slate-300 hover:text-rose-300 hover:border-rose-500/40 hover:bg-rose-500/10 transition-colors"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>DISCONNECT SESSION</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#050a07] text-slate-100 flex">
      <aside className="hidden lg:block shrink-0 sticky top-0 h-screen">
        <SidebarContent />
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/75 backdrop-blur-sm"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative z-10 h-full">
            <SidebarContent />
          </div>
        </div>
      )}

      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar matching cyber-fintech style */}
        <header className="sticky top-0 z-30 bg-[#060c08]/90 backdrop-blur-md border-b border-emerald-500/15 px-4 sm:px-6 py-3 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-lg bg-[#0b140e] border border-emerald-500/20 text-emerald-300"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-[10px] font-mono text-emerald-400">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                <span>NODE ACTIVE</span>
              </div>
              <h1 className="text-base sm:text-lg font-bold tracking-wide text-slate-100 truncate">
                {pageTitle}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 text-xs font-mono">
            <div className="hidden md:flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#0a130d] border border-emerald-500/20 text-slate-300">
              <Clock className="w-3.5 h-3.5 text-emerald-400" />
              <span>{nowStr}</span>
            </div>

            <div className="hidden sm:flex items-center px-3 py-1.5 rounded-xl bg-[#0a130d] border border-emerald-500/20 text-emerald-300 text-[11px]">
              RSA-2048 • AES-GCM
            </div>

            <Link
              to="/profile"
              className="flex items-center gap-2 pl-1.5 pr-3 py-1 rounded-full bg-[#0a130d] border border-emerald-500/30 hover:border-emerald-400 transition-colors"
              title={user?.vpa}
            >
              <span className="w-7 h-7 rounded-full bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-[11px] font-bold text-emerald-300">
                {initials}
              </span>
              <span className="hidden sm:inline text-slate-200 uppercase text-[11px]">
                {user?.name?.split(' ')[0]}
              </span>
            </Link>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
