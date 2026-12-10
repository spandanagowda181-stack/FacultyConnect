import React, { useState } from 'react';
import { AlertCircle, AlertTriangle, X, XCircle } from 'lucide-react';

interface CancellationReasonModalProps {
  title: string;
  subtitle?: string;
  warningText: string;
  confirmLabel: string;
  reasonLabel?: string;
  placeholder?: string;
  quickReasons?: string[];
  onClose: () => void;
  onConfirm: (reason: string) => Promise<{ ok: boolean; message: string }> | { ok: boolean; message: string };
}

const DEFAULT_QUICK_REASONS = [
  'Schedule conflict',
  'Emergency commitment',
  'Unavailable at scheduled time',
  'Rescheduling needed',
];

export const CancellationReasonModal: React.FC<CancellationReasonModalProps> = ({
  title,
  subtitle,
  warningText,
  confirmLabel,
  reasonLabel = 'Reason',
  placeholder = 'Enter a mandatory explanation...',
  quickReasons = DEFAULT_QUICK_REASONS,
  onClose,
  onConfirm,
}) => {
  const [reason, setReason] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = reason.trim();
    if (!clean) {
      setErrorMsg(`Please provide a mandatory ${reasonLabel.toLowerCase()} before confirming.`);
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    const res = await onConfirm(clean);
    setSubmitting(false);
    if (!res.ok) {
      setErrorMsg(res.message);
      return;
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-lg font-display font-bold text-slate-900">{title}</h3>
            {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-900 space-y-1">
          <div className="font-bold flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0" />
            <span>Action Confirmation</span>
          </div>
          <p>{warningText}</p>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
          {quickReasons.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {quickReasons.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => {
                    setReason(chip);
                    setErrorMsg(null);
                  }}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-medium border cursor-pointer transition-colors ${
                    reason === chip
                      ? 'bg-[#0F294A] text-white border-[#0F294A]'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {chip}
                </button>
              ))}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {reasonLabel} <span className="text-rose-600">* (Mandatory)</span>
            </label>
            <textarea
              rows={3}
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                setErrorMsg(null);
              }}
              placeholder={placeholder}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-600"
            />
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2 flex items-center gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
            >
              Back
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-xs font-bold text-white bg-rose-700 hover:bg-rose-800 disabled:opacity-50 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
            >
              <XCircle className="w-3.5 h-3.5" />
              <span>{submitting ? 'Processing...' : confirmLabel}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
