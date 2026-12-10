import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bell,
  BellRing,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  LogOut,
  Menu,
  RotateCcw,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { getUserRolesList, hasUserRole } from '../utils/scheduleUtils';
import { Avatar } from './Avatar';
import { BrandLogo } from './BrandLogo';

export interface NavItem {
  id: string;
  label: string;
  icon: React.ReactNode;
  badgeCount?: number;
}

interface DashboardShellProps {
  navItems: NavItem[];
  activeTab: string;
  onTabChange: (tabId: string) => void;
  pageTitle: string;
  canGoBack?: boolean;
  onBack?: () => void;
  logoutLabel?: string;
  children: React.ReactNode;
}

export const DashboardShell: React.FC<DashboardShellProps> = ({
  navItems,
  activeTab,
  onTabChange,
  pageTitle,
  canGoBack = false,
  onBack,
  logoutLabel = 'Sign Out',
  children,
}) => {
  const {
    currentUser,
    switchActiveRole,
    logout,
    notifications,
    meetings,
    markNotificationRead,
    markAllNotificationsRead,
    simulateReminders,
    refreshBootstrap,
    resetDemoData,
  } = useApp();

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [reminderBanner, setReminderBanner] = useState<string | null>(null);
  const notifRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  if (!currentUser) return null;

  const userNotifs = notifications.filter((n) => {
    if (n.recipientId !== currentUser.id) return false;
    if (currentUser.role === 'PRINCIPAL' && n.relatedMeetingId) {
      const mtg = meetings.find((m) => m.id === n.relatedMeetingId);
      if (
        mtg &&
        mtg.organizerId !== currentUser.id &&
        !mtg.participantIds.includes(currentUser.id)
      ) {
        return false;
      }
    }
    return true;
  });
  const unreadCount = userNotifs.filter((n) => !n.read).length;

  const todayFormatted = new Date().toLocaleDateString('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  const userRoles = getUserRolesList(currentUser);
  const hasDualFacultyHod =
    hasUserRole(currentUser, 'FACULTY') && hasUserRole(currentUser, 'HOD');

  const roleDisplay =
    currentUser.role === 'STUDENT'
      ? `Student · AUID ${currentUser.auid}`
      : hasDualFacultyHod && 'department' in currentUser
        ? `Faculty & HOD · ${'auid' in currentUser ? (currentUser.auid ?? currentUser.id) : currentUser.id} · ${currentUser.department}`
        : currentUser.role === 'FACULTY'
          ? `Faculty · ${currentUser.auid ?? currentUser.id}`
          : currentUser.role === 'HOD'
            ? `HOD · ${currentUser.auid ?? currentUser.id} · ${currentUser.department}`
            : 'Principal';

  const handleSimulateReminders = () => {
    const count = simulateReminders();
    setReminderBanner(`Triggered ${count} upcoming meeting reminder notification(s).`);
    setTimeout(() => setReminderBanner(null), 4000);
  };

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:flex flex-col bg-[#0F294A] text-white border-r border-[#163A66] transition-all duration-200 shrink-0 ${
          sidebarCollapsed ? 'w-[76px]' : 'w-[252px]'
        }`}
      >
        <div className="h-16 px-4 flex items-center justify-between border-b border-white/10">
          {!sidebarCollapsed && (
            <div className="overflow-hidden">
              <BrandLogo size="sm" showText variant="dark" />
            </div>
          )}
          {sidebarCollapsed && (
            <div className="mx-auto">
              <BrandLogo size="sm" variant="dark" />
            </div>
          )}
          <button
            type="button"
            onClick={() => setSidebarCollapsed((c) => !c)}
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="p-1.5 text-slate-300 hover:text-white hover:bg-white/10 rounded-lg cursor-pointer"
          >
            {sidebarCollapsed ? (
              <ChevronRight className="w-4 h-4" />
            ) : (
              <ChevronLeft className="w-4 h-4" />
            )}
          </button>
        </div>

        {/* Dual-Role Dashboard Switcher */}
        {hasDualFacultyHod && (
          <div className="px-3 pt-3 pb-1">
            {!sidebarCollapsed && (
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 px-1 mb-1.5">
                Dashboard View
              </div>
            )}
            <div className={`grid ${sidebarCollapsed ? 'grid-cols-1 gap-1' : 'grid-cols-2 gap-1.5'} bg-white/5 p-1 rounded-lg border border-white/10`}>
              <button
                type="button"
                onClick={() => void switchActiveRole('FACULTY')}
                title="Switch to Faculty Dashboard"
                className={`px-2 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                  currentUser.role === 'FACULTY'
                    ? 'bg-teal-500 text-white'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                {sidebarCollapsed ? 'FAC' : 'Faculty'}
              </button>
              <button
                type="button"
                onClick={() => void switchActiveRole('HOD')}
                title="Switch to HOD Dashboard"
                className={`px-2 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                  currentUser.role === 'HOD'
                    ? 'bg-teal-500 text-white'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                HOD
              </button>
            </div>
          </div>
        )}

        {/* Navigation Links */}
        <nav className="flex-1 py-4 px-3 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onTabChange(item.id)}
                title={sidebarCollapsed ? item.label : undefined}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-white/15 text-white'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                } ${sidebarCollapsed ? 'justify-center px-2' : 'justify-between'}`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="shrink-0">{item.icon}</span>
                  {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                </div>
                {!sidebarCollapsed && typeof item.badgeCount === 'number' && item.badgeCount > 0 && (
                  <span className="text-xs font-mono bg-teal-500 text-white px-1.5 py-0.5 rounded-md tabular-nums">
                    {item.badgeCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Bottom Actions */}
        <div className="p-3 border-t border-white/10 space-y-1">
          <button
            type="button"
            onClick={resetDemoData}
            title="Reset Prototype Data"
            className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-xs font-medium text-slate-300 hover:text-white hover:bg-white/10 transition-colors whitespace-nowrap cursor-pointer ${
              sidebarCollapsed ? 'justify-center px-2' : ''
            }`}
          >
            <RotateCcw className="w-4 h-4 shrink-0" />
            {!sidebarCollapsed && <span>Reset Demo Data</span>}
          </button>
          <button
            type="button"
            onClick={logout}
            title={logoutLabel}
            className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-rose-200 hover:text-white hover:bg-rose-500/20 transition-colors whitespace-nowrap cursor-pointer ${
              sidebarCollapsed ? 'justify-center px-2' : ''
            }`}
          >
            <LogOut className="w-4 h-4 shrink-0" />
            {!sidebarCollapsed && <span>{logoutLabel}</span>}
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/50"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] bg-[#0F294A] text-white flex flex-col h-full z-10">
            <div className="h-16 px-4 flex items-center justify-between border-b border-white/10">
              <BrandLogo size="sm" showText variant="dark" />
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 text-slate-300 hover:text-white rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {hasDualFacultyHod && (
              <div className="px-3 pt-3 pb-1">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 px-1 mb-1.5">
                  Dashboard View ({userRoles.join(' + ')})
                </div>
                <div className="grid grid-cols-2 gap-1.5 bg-white/5 p-1 rounded-lg border border-white/10">
                  <button
                    type="button"
                    onClick={() => {
                      void switchActiveRole('FACULTY');
                      setMobileMenuOpen(false);
                    }}
                    className={`px-2 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                      currentUser.role === 'FACULTY'
                        ? 'bg-teal-500 text-white'
                        : 'text-slate-300 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    Faculty
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void switchActiveRole('HOD');
                      setMobileMenuOpen(false);
                    }}
                    className={`px-2 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                      currentUser.role === 'HOD'
                        ? 'bg-teal-500 text-white'
                        : 'text-slate-300 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    HOD
                  </button>
                </div>
              </div>
            )}
            <nav className="flex-1 py-4 px-3 space-y-1 overflow-y-auto">
              {navItems.map((item) => {
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onTabChange(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium cursor-pointer ${
                      active
                        ? 'bg-white/15 text-white'
                        : 'text-slate-300 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      {item.icon}
                      <span>{item.label}</span>
                    </span>
                    {typeof item.badgeCount === 'number' && item.badgeCount > 0 && (
                      <span className="text-xs font-mono bg-teal-500 text-white px-1.5 py-0.5 rounded-md tabular-nums">
                        {item.badgeCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
            <div className="p-3 border-t border-white/10 space-y-1">
              <button
                type="button"
                onClick={resetDemoData}
                className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-xs font-medium text-slate-300 hover:bg-white/10 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Reset Demo Data</span>
              </button>
              <button
                type="button"
                onClick={logout}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-rose-200 hover:bg-rose-500/20 cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>{logoutLabel}</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            {canGoBack && onBack && (
              <button
                type="button"
                onClick={onBack}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0F294A] bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg transition-colors shrink-0 cursor-pointer"
                aria-label="Go back to previous view"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back</span>
              </button>
            )}
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-display font-bold text-slate-900 truncate">
                {pageTitle}
              </h1>
              <p className="text-xs text-slate-500 hidden sm:block truncate">{todayFormatted}</p>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {hasDualFacultyHod && (
              <div className="hidden md:flex items-center bg-slate-100 border border-slate-200 rounded-lg p-0.5">
                <button
                  type="button"
                  onClick={() => void switchActiveRole('FACULTY')}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                    currentUser.role === 'FACULTY'
                      ? 'bg-[#0F294A] text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Faculty View
                </button>
                <button
                  type="button"
                  onClick={() => void switchActiveRole('HOD')}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                    currentUser.role === 'HOD'
                      ? 'bg-[#0F294A] text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  HOD View
                </button>
              </div>
            )}
            {/* Notification Bell & Dropdown */}
            <div className="relative" ref={notifRef}>
              <button
                type="button"
                onClick={() => {
                  const nextOpen = !notifOpen;
                  setNotifOpen(nextOpen);
                  if (nextOpen) {
                    void refreshBootstrap();
                  }
                }}
                aria-label="Notifications"
                className="relative p-2 text-slate-600 hover:text-[#0F294A] hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
              >
                <Bell className="w-5 h-5" />
                {unreadCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 bg-teal-600 text-white text-[10px] font-mono font-semibold rounded-full flex items-center justify-center tabular-nums">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white border border-slate-200 rounded-xl shadow-lg z-40 overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2 bg-slate-50/70">
                    <div>
                      <div className="text-sm font-display font-semibold text-slate-900">
                        Notifications
                      </div>
                      <div className="text-xs text-slate-500 tabular-nums">
                        {unreadCount} unread of {userNotifs.length}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {unreadCount > 0 && (
                        <button
                          type="button"
                          onClick={markAllNotificationsRead}
                          className="text-xs font-medium text-[#0F294A] hover:underline flex items-center gap-1 cursor-pointer"
                        >
                          <CheckCheck className="w-3.5 h-3.5" />
                          <span>Mark read</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Reminder Simulator Action */}
                  <div className="px-4 py-2 bg-blue-50/60 border-b border-blue-100 flex items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-600">
                      Auto reminders armed (10 mins prior)
                    </span>
                    <button
                      type="button"
                      onClick={handleSimulateReminders}
                      className="text-[11px] font-semibold text-[#0F294A] hover:text-teal-700 flex items-center gap-1 whitespace-nowrap cursor-pointer"
                    >
                      <BellRing className="w-3.5 h-3.5" />
                      <span>Test Reminder</span>
                    </button>
                  </div>

                  {reminderBanner && (
                    <div className="px-4 py-2 bg-teal-50 text-teal-800 text-xs border-b border-teal-100">
                      {reminderBanner}
                    </div>
                  )}

                  <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                    {userNotifs.length === 0 ? (
                      <div className="p-6 text-center text-xs text-slate-500">
                        No notifications yet. Activity updates and meeting reminders will appear here.
                      </div>
                    ) : (
                      userNotifs.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => markNotificationRead(n.id)}
                          className={`w-full text-left px-4 py-3 hover:bg-slate-50 transition-colors cursor-pointer ${
                            n.read ? 'bg-white' : 'bg-blue-50/40'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                              {n.category === 'REMINDER' && (
                                <span className="px-1.5 py-0.5 text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200 rounded">
                                  Reminder
                                </span>
                              )}
                              <span
                                className={`text-xs font-semibold ${
                                  n.read ? 'text-slate-700' : 'text-[#0F294A]'
                                }`}
                              >
                                {n.title}
                              </span>
                            </div>
                            <span className="text-[10px] font-medium text-slate-400 shrink-0">
                              {n.read ? 'Read' : 'Unread'}
                            </span>
                          </div>
                          <p className="text-xs text-slate-600 mt-1 leading-relaxed">{n.message}</p>
                          {n.meta && (
                            <p className="text-[11px] text-slate-400 mt-1">{n.meta}</p>
                          )}
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* User Identity */}
            <div className="flex items-center gap-2.5 pl-2 border-l border-slate-200">
              <Avatar name={currentUser.name} src={currentUser.avatar} size="sm" />
              <div className="hidden sm:block text-left">
                <div className="text-xs font-semibold text-slate-900 leading-tight">
                  {currentUser.name}
                </div>
                <div className="text-[11px] text-slate-500 leading-tight">{roleDisplay}</div>
              </div>
            </div>
          </div>
        </header>

        {/* Page Body */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
};
