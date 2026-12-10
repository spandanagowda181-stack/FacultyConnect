import React, { useState } from 'react';
import {
  Eye,
  EyeOff,
  GraduationCap,
  KeyRound,
  Lock,
  ShieldCheck,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { CAMPUS_BANNER_IMAGE } from '../data/institutionalData';
import { UserRole } from '../types';
import { BrandLogo } from './BrandLogo';

interface RoleOption {
  role: UserRole;
  label: string;
  idLabel: string;
  placeholder: string;
  demoId: string;
  demoPass: string;
  description: string;
  icon: React.ReactNode;
}

const PRIMARY_ROLES: RoleOption[] = [
  {
    role: 'STUDENT',
    label: 'Student',
    idLabel: 'Student AUID',
    placeholder: 'e.g., AIT24BEIS001 to AIT24BEIS250',
    demoId: 'AIT24BEIS001',
    demoPass: 'acharya@1234',
    description: 'Search faculty, inspect timetables, and book 15-min consultation slots.',
    icon: <GraduationCap className="w-4 h-4" />,
  },
  {
    role: 'FACULTY',
    label: 'Faculty',
    idLabel: 'Faculty Email',
    placeholder: 'e.g., durgarow.beis@acharya.ac.in or amangupta.becs@acharya.ac.in',
    demoId: 'durgarow.beis@acharya.ac.in',
    demoPass: 'acharya@1234',
    description: 'Manage schedule, review student appointments, rooms & availability.',
    icon: <UserCheck className="w-4 h-4" />,
  },
  {
    role: 'HOD',
    label: 'HOD',
    idLabel: 'HOD Email',
    placeholder: 'e.g., mithuna.beis@acharya.ac.in or kalavenugopal.becs@acharya.ac.in',
    demoId: 'mithuna.beis@acharya.ac.in',
    demoPass: 'acharya@1234',
    description: 'Manage HOD timetable, faculty availability, meetings & emergency overrides.',
    icon: <Users className="w-4 h-4" />,
  },
  {
    role: 'PRINCIPAL',
    label: 'Principal',
    idLabel: 'Principal Email',
    placeholder: 'marigowda.be@acharya.ac.in',
    demoId: 'marigowda.be@acharya.ac.in',
    demoPass: 'acharya@1234',
    description: 'Institution-wide control across all departments, HODs & faculty.',
    icon: <ShieldCheck className="w-4 h-4" />,
  },
];

export const LoginPage: React.FC = () => {
  const { login } = useApp();
  const [selectedRole, setSelectedRole] = useState<UserRole>('STUDENT');
  const [identifier, setIdentifier] = useState('AIT24BEIS001');
  const [password, setPassword] = useState('acharya@1234');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [forgotOpen, setForgotOpen] = useState(false);
  const [resetId, setResetId] = useState('');
  const [resetEmail, setResetEmail] = useState('');
  const [resetStatus, setResetStatus] = useState<string | null>(null);

  const activeConfig =
    PRIMARY_ROLES.find((r) => r.role === selectedRole) ?? PRIMARY_ROLES[0];

  const handleRoleSwitch = (option: RoleOption) => {
    setSelectedRole(option.role);
    setIdentifier(option.demoId);
    setPassword(option.demoPass);
    setErrorMsg(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const rawId = identifier.trim();
    const normalized =
      selectedRole === 'STUDENT' ? rawId.toUpperCase() : rawId.toLowerCase();

    const res = await login(selectedRole, normalized, password);
    if (!res.ok) {
      setErrorMsg(res.message);
    } else {
      setErrorMsg(null);
    }
  };

  const handleQuickDemoLogin = async (option: RoleOption) => {
    setSelectedRole(option.role);
    setIdentifier(option.demoId);
    setPassword(option.demoPass);
    setErrorMsg(null);
    const res = await login(option.role, option.demoId, option.demoPass);
    if (!res.ok) {
      setErrorMsg(res.message);
    }
  };

  const handleForgotSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetId.trim() || !resetEmail.trim()) {
      setResetStatus('Please provide both your User ID / AUID and registered college email.');
      return;
    }
    setResetStatus(
      `Password recovery instructions have been dispatched to ${resetEmail.trim()} for ID ${resetId.trim().toUpperCase()}.`
    );
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      {/* Left Architectural Showcase */}
      <div className="relative lg:w-[46%] xl:w-[48%] bg-[#0F294A] text-white flex flex-col justify-between overflow-hidden min-h-[280px] lg:min-h-screen">
        <img
          src={CAMPUS_BANNER_IMAGE}
          alt="University campus courtyard"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-45"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#091A32] via-[#0F294A]/75 to-[#0F294A]/65" />

        <div className="relative z-10 p-8 lg:p-12 flex items-center">
          <BrandLogo
            size="lg"
            showText
            subtitle="Acharya Institute"
            variant="dark"
          />
        </div>

        <div className="relative z-10 p-8 lg:p-12 space-y-6 max-w-xl">
          <div className="space-y-3">
            <p className="text-sm font-medium text-teal-300 tracking-wide">
              Acharya Institute of Technology
            </p>
            <h1 className="text-3xl lg:text-4xl font-display font-bold leading-tight text-white text-balance">
              Connecting Students, Faculty and Management
            </h1>
            <p className="text-slate-200 text-base leading-relaxed">
              Check real-time faculty timetables, reserve 15-minute academic consultations,
              coordinate department and institutional meetings, and manage campus laboratory
              availability in one unified portal.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-4 pt-4 border-t border-white/15 text-sm">
            <div>
              <div className="font-mono text-xl font-semibold text-white tabular-nums">4 Roles</div>
              <div className="text-slate-300 text-xs mt-0.5">Role-based access</div>
            </div>
            <div>
              <div className="font-mono text-xl font-semibold text-white tabular-nums">15 min</div>
              <div className="text-slate-300 text-xs mt-0.5">Precision slot booking</div>
            </div>
            <div>
              <div className="font-mono text-xl font-semibold text-white tabular-nums">Mon–Fri</div>
              <div className="text-slate-300 text-xs mt-0.5">08:45 AM – 04:25 PM IST</div>
            </div>
          </div>
        </div>
      </div>

      {/* Right Authentication Workspace */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-10 lg:p-14">
        <div className="w-full max-w-lg space-y-7">
          <div className="space-y-1.5">
            <h2 className="text-2xl sm:text-3xl font-display font-bold text-slate-900">
              Sign in to Faculty Connect
            </h2>
            <p className="text-sm text-slate-600">
              Select your institutional role and enter your credentials to continue.
            </p>
          </div>

          {/* 4 Main Login Role Tabs */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-600">Select Account Role</span>
              <span className="text-xs font-medium text-[#0F294A]">
                Active: {activeConfig.label} Login
              </span>
            </div>
            <div
              role="tablist"
              aria-label="Login roles"
              className="grid grid-cols-2 sm:grid-cols-4 gap-2 p-1.5 bg-slate-100 rounded-xl border border-slate-200"
            >
              {PRIMARY_ROLES.map((option) => {
                const isActive = selectedRole === option.role;
                return (
                  <button
                    key={option.role}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => handleRoleSwitch(option)}
                    className={`flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-lg text-xs font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                      isActive
                        ? 'bg-[#0F294A] text-white shadow-sm'
                        : 'text-slate-700 hover:bg-white hover:text-slate-900'
                    }`}
                  >
                    {option.icon}
                    <span>{option.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Active Role Banner */}
          <div className="bg-blue-50/70 border border-blue-200 rounded-xl px-4 py-3 flex items-start gap-3">
            <div className="w-8 h-8 rounded-lg bg-[#0F294A] text-white flex items-center justify-center shrink-0 mt-0.5">
              {activeConfig.icon}
            </div>
            <div>
              <div className="text-sm font-semibold text-slate-900">
                {activeConfig.label} Portal
              </div>
              <p className="text-xs text-slate-600 mt-0.5">{activeConfig.description}</p>
            </div>
          </div>

          {/* Login Form */}
          <form onSubmit={handleSubmit} className="space-y-4 bg-white border border-slate-200 rounded-xl p-6">
            <div>
              <label
                htmlFor="login-identifier"
                className="block text-sm font-medium text-slate-700 mb-1.5"
              >
                {activeConfig.idLabel}
              </label>
              <input
                id="login-identifier"
                type={selectedRole === 'STUDENT' ? 'text' : 'email'}
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder={activeConfig.placeholder}
                className="w-full px-3.5 py-2.5 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F294A]/20 focus:border-[#0F294A] text-slate-900"
                autoComplete="username"
              />
              {selectedRole === 'STUDENT' && (
                <p className="text-[11px] text-slate-500 mt-1 font-mono">
                  ISE Department Only: AIT24BEIS001 to AIT24BEIS250
                </p>
              )}
              {selectedRole === 'FACULTY' && (
                <p className="text-[11px] text-slate-500 mt-1 font-mono">
                  Registered ISE & CSE faculty emails (including Faculty+HOD accounts mithuna.beis@acharya.ac.in, kalavenugopal.becs@acharya.ac.in)
                </p>
              )}
              {selectedRole === 'HOD' && (
                <p className="text-[11px] text-slate-500 mt-1 font-mono">
                  Registered HODs: mithuna.beis@acharya.ac.in (ISE · Faculty+HOD), kalavenugopal.becs@acharya.ac.in (CSE · Faculty+HOD), ramesh.beec@acharya.ac.in (ECE), tarun.bemc@acharya.ac.in (MC)
                </p>
              )}
              {selectedRole === 'PRINCIPAL' && (
                <p className="text-[11px] text-slate-500 mt-1 font-mono">
                  Sign in with official Principal email: marigowda.be@acharya.ac.in
                </p>
              )}
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="login-password"
                  className="block text-sm font-medium text-slate-700"
                >
                  Password
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setResetId(identifier);
                    setResetStatus(null);
                    setForgotOpen(true);
                  }}
                  className="text-xs font-medium text-teal-700 hover:text-teal-800 hover:underline cursor-pointer"
                >
                  Forgot Password?
                </button>
              </div>
              <div className="relative">
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full px-3.5 py-2.5 pr-10 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F294A]/20 focus:border-[#0F294A] text-slate-900"
                  autoComplete="current-password"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-500 hover:text-slate-800 rounded-md cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2"
              >
                {errorMsg}
              </div>
            )}

            <button
              type="submit"
              className="w-full py-2.5 px-4 bg-[#0F294A] hover:bg-[#163A66] text-white text-sm font-semibold rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <Lock className="w-4 h-4" />
              <span>Sign In as {activeConfig.label}</span>
            </button>
          </form>

          {/* Demo Accounts – Quick Login */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-700">
                Demo Accounts – Quick Login
              </span>
              <span className="text-xs text-slate-500">Click a card to sign in</span>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {PRIMARY_ROLES.map((item) => {
                const isSelected = selectedRole === item.role;
                return (
                  <button
                    key={item.role}
                    type="button"
                    onClick={() => handleQuickDemoLogin(item)}
                    className={`text-left p-3 rounded-lg border transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-blue-50/70 border-blue-300'
                        : 'bg-white hover:bg-blue-50/50 border-slate-200 hover:border-blue-300'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                      <span className="text-[#0F294A] shrink-0">{item.icon}</span>
                      <span className="truncate">{item.label}</span>
                    </div>
                    <div className="mt-1.5 space-y-0.5 text-[11px] font-mono tabular-nums">
                      <div className="text-slate-800 font-medium truncate">{item.demoId}</div>
                      <div className="text-slate-500 truncate">Pass: {item.demoPass}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Forgot Password Modal */}
      {forgotOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="forgot-pwd-title"
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4 shadow-lg">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <KeyRound className="w-5 h-5 text-[#0F294A]" />
                <h3 id="forgot-pwd-title" className="text-lg font-display font-bold text-slate-900">
                  Reset Password
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setForgotOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600">
              Enter your institutional ID (AUID / Faculty / HOD / Principal Email) and college email
              address to receive a password reset link.
            </p>
            <form onSubmit={handleForgotSubmit} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  User ID, AUID, or Principal Email
                </label>
                <input
                  type="text"
                  value={resetId}
                  onChange={(e) => setResetId(e.target.value)}
                  placeholder="e.g. AIT24BEIS001 or durgarow.beis@acharya.ac.in"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F294A]/20"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Registered College Email
                </label>
                <input
                  type="email"
                  value={resetEmail}
                  onChange={(e) => setResetEmail(e.target.value)}
                  placeholder="name@acharya.ac.in"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F294A]/20"
                />
              </div>
              {resetStatus && (
                <div className="text-xs bg-teal-50 border border-teal-200 text-teal-800 rounded-lg px-3 py-2">
                  {resetStatus}
                </div>
              )}
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setForgotOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#0F294A] hover:bg-[#163A66] rounded-lg cursor-pointer"
                >
                  Send Reset Link
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
