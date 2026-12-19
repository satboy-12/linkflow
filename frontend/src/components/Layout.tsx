import React, { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  PenSquare,
  Clock,
  Calendar,
  FileText,
  CheckCircle2,
  Image as ImageIcon,
  BarChart3,
  Link2,
  Settings,
  LogOut,
  Menu,
  X,
  Sparkles,
  Workflow,
  Bot,
  FileUp,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const NAV_ITEMS = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/bulk-import', label: '30-Day Importer', icon: FileUp },
  { to: '/ai-studio', label: 'AI Content Studio', icon: Sparkles },
  { to: '/compose', label: 'Create Post', icon: PenSquare },
  { to: '/scheduled', label: 'Publishing Queue', icon: Clock },
  { to: '/calendar', label: 'Content Calendar', icon: Calendar },
  { to: '/automations', label: 'Automation Center', icon: Workflow },
  { to: '/agents', label: 'AI Agents', icon: Bot },
  { to: '/drafts', label: 'Drafts', icon: FileText },
  { to: '/published', label: 'Published Posts', icon: CheckCircle2 },
  { to: '/media', label: 'Media Library', icon: ImageIcon },
  { to: '/analytics', label: 'Analytics', icon: BarChart3 },
  { to: '/accounts', label: 'LinkedIn Accounts', icon: Link2 },
  { to: '/settings', label: 'Settings', icon: Settings },
];

export function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-white border-r border-slate-200 w-60">
      <div className="flex items-center justify-between px-5 h-14 border-b border-slate-200">
        <div className="flex items-center gap-2.5">
          <div className="h-7 w-7 rounded bg-[#0A66C2] flex items-center justify-center text-white font-bold text-sm">
            LF
          </div>
          <span className="font-semibold text-slate-900 tracking-tight text-base">
            LINKFLOW
          </span>
        </div>
        <button
          onClick={() => setMobileOpen(false)}
          className="lg:hidden text-slate-500 hover:text-slate-900"
          aria-label="Close navigation"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto py-3 px-2.5 space-y-0.5">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-2.5 px-3 py-2 rounded-md text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-blue-50 text-[#0A66C2]'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`
              }
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{item.label}</span>
            </NavLink>
          );
        })}
      </nav>

      <div className="border-t border-slate-200 p-3">
        <div className="px-2 py-1.5 mb-1">
          <p className="text-xs font-semibold text-slate-900 truncate">
            {user?.fullName}
          </p>
          <p className="text-[11px] text-slate-500 truncate">{user?.email}</p>
        </div>
        <button
          onClick={handleLogout}
          className="flex w-full items-center gap-2 px-2.5 py-1.5 rounded-md text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors"
        >
          <LogOut className="h-3.5 w-3.5" />
          <span>Sign out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block shrink-0">{sidebarContent}</aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative z-10">{sidebarContent}</div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="lg:hidden flex items-center justify-between h-14 px-4 bg-white border-b border-slate-200">
          <button
            onClick={() => setMobileOpen(true)}
            className="p-1.5 rounded-md text-slate-600 hover:bg-slate-100"
            aria-label="Open navigation"
          >
            <Menu className="h-5 w-5" />
          </button>
          <span className="font-semibold text-slate-900 text-sm">LINKFLOW</span>
          <div className="w-8" />
        </header>

        <main className="flex-1 p-5 lg:p-7 max-w-7xl w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
