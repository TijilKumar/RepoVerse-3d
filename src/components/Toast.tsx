import React from 'react';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { ToastMessage } from '../types/github';

interface ToastContainerProps {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}

export const ToastContainer: React.FC<ToastContainerProps> = ({ toasts, onDismiss }) => {
  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-20 right-3 md:bottom-4 md:right-4 z-[60] flex flex-col gap-2 max-w-[340px] w-[calc(100vw-1.5rem)] md:w-[calc(100vw-2rem)] pointer-events-none">
      {toasts.map((t) => {
        const Icon =
          t.type === 'success'
            ? CheckCircle2
            : t.type === 'warning'
            ? AlertTriangle
            : t.type === 'error'
            ? XCircle
            : Info;

        const accent =
          t.type === 'success'
            ? 'text-emerald-400 border-emerald-500/30'
            : t.type === 'warning'
            ? 'text-amber-400 border-amber-500/30'
            : t.type === 'error'
            ? 'text-rose-400 border-rose-500/30'
            : 'text-sky-400 border-sky-500/30';

        return (
          <div
            key={t.id}
            className={`pointer-events-auto flex items-start gap-2.5 p-3 rounded-xl rv-panel border ${accent}`}
          >
            <Icon className="w-4 h-4 shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <div className="text-xs font-semibold text-slate-100">{t.title}</div>
              {t.description && (
                <div className="mt-0.5 text-[11px] text-slate-400 leading-snug">
                  {t.description}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => onDismiss(t.id)}
              className="p-1 rounded text-slate-500 hover:text-slate-200"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
