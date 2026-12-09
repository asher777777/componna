import React from 'react';
import { ArrowLeft, CheckCircle2 } from 'lucide-react';

interface CyberHudCardProps {
  title: string;
  subtitle?: string;
  selected?: boolean;
  onClick?: () => void;
  className?: string;
}

export function CyberHudCard({
  title,
  subtitle,
  selected = false,
  onClick,
  className = '',
}: CyberHudCardProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      dir="rtl"
      className={`group relative w-full text-right transition-all duration-200 hover:-translate-y-0.5 cursor-pointer ${className}`}
    >
      <div
        className={`relative px-5 py-3.5 rounded-xl border-2 backdrop-blur-md transition-all ${
          selected
            ? 'bg-[#0B5A75]/90 border-[#00F0FF] shadow-[0_0_24px_rgba(0,240,255,0.45)]'
            : 'bg-[#08455E]/75 border-[#00D8FF]/70 hover:border-[#00F0FF] hover:bg-[#0A5370]/85 hover:shadow-[0_0_18px_rgba(0,240,255,0.3)]'
        }`}
      >
        <span className="pointer-events-none absolute -top-1 right-6 w-12 h-1.5 bg-[#00F0FF] rounded-full opacity-90" />
        <span className="pointer-events-none absolute -bottom-1 left-6 w-16 h-1 bg-[#00F0FF]/80 rounded-full" />
        <span className="pointer-events-none absolute top-2.5 left-2.5 w-1.5 h-1.5 rounded-full bg-[#00F0FF]" />
        <span className="pointer-events-none absolute bottom-2.5 right-2.5 w-1.5 h-1.5 rounded-full bg-[#00F0FF]" />

        <div className="flex items-center justify-between gap-3">
          <div className="space-y-0.5 min-w-0">
            <div className="text-base md:text-lg font-extrabold text-white leading-snug">
              {title}
            </div>
            {subtitle && (
              <div className="text-xs text-cyan-100/85 font-medium truncate">
                {subtitle}
              </div>
            )}
          </div>

          {selected ? (
            <CheckCircle2 className="w-5 h-5 text-[#00F0FF] shrink-0" />
          ) : (
            <ArrowLeft className="w-4 h-4 text-[#00F0FF] opacity-75 group-hover:-translate-x-1 transition-transform shrink-0" />
          )}
        </div>

        <div className="mt-2.5 h-1.5 rounded-full border border-[#00F0FF]/40 bg-slate-950/40 overflow-hidden">
          <div
            className={`h-full rounded-full bg-[#00F0FF]/70 transition-all ${
              selected ? 'w-full' : 'w-1/3 group-hover:w-2/3'
            }`}
          />
        </div>
      </div>
    </button>
  );
}

interface CyberSkipButtonProps {
  label?: string;
  avatarUrl?: string;
  onClick?: () => void;
}

export function CyberSkipButton({
  label = 'לא, אין לי משהו מוכן',
  avatarUrl,
  onClick,
}: CyberSkipButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      dir="rtl"
      className="group relative inline-flex items-center gap-3 pr-2 pl-6 py-2 rounded-xl border-2 border-[#00D8FF]/80 bg-[#0A2566]/85 hover:bg-[#0D3285] hover:border-[#00F0FF] shadow-[0_0_16px_rgba(0,216,255,0.25)] transition-all cursor-pointer"
    >
      {avatarUrl && (
        <img
          src={avatarUrl}
          alt=""
          className="w-10 h-11 object-contain shrink-0"
        />
      )}
      <span className="text-sm font-extrabold text-white">{label}</span>
    </button>
  );
}
