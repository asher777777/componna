import React from 'react';
import { Send } from 'lucide-react';

export interface WorkerVoiceTextCapsuleProps {
  value: string;
  onChange: (val: string) => void;
  onSubmit: (e: React.FormEvent) => void;
  isListening: boolean;
  onToggleListening: () => void;
  inputType?: 'text' | 'number' | 'tel' | 'password';
  inputMode?: 'text' | 'decimal' | 'tel';
  placeholderHe?: string;
  optional?: boolean;
  inputRef?: React.RefObject<HTMLInputElement>;
  dir?: 'rtl' | 'ltr';
  autoFocus?: boolean;
}

/**
 * Shared dumb Voice + Text Capsule with /kosworkers/mic-nobg.png, text input, and Send button.
 */
export const WorkerVoiceTextCapsule: React.FC<WorkerVoiceTextCapsuleProps> = ({
  value,
  onChange,
  onSubmit,
  isListening,
  onToggleListening,
  inputType = 'text',
  inputMode = 'text',
  placeholderHe = 'דבר או הקלד תשובה...',
  optional = false,
  inputRef,
  dir,
  autoFocus = false,
}) => {
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(e);
      }}
      className="shrink-0 border-t border-cyan-300/25 bg-[#071726]/[0.48] px-3 py-2.5 flex items-center gap-2"
    >
      <button
        type="button"
        onClick={onToggleListening}
        className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition cursor-pointer ${
          isListening
            ? 'bg-cyan-500/30 ring-2 ring-cyan-400 animate-pulse'
            : 'bg-white/10 hover:bg-white/20'
        }`}
        title={isListening ? 'עצור הקלטה' : 'הפעל מיקרופון'}
      >
        <img
          src="/kosworkers/mic-nobg.png"
          alt="מיקרופון פעיל"
          className="w-6 h-6 object-contain"
        />
      </button>
      <input
        ref={inputRef}
        type={inputType}
        inputMode={inputMode}
        dir={dir}
        autoFocus={autoFocus}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={isListening ? 'מקשיב לך בעברית...' : placeholderHe}
        className="flex-1 bg-transparent border-0 outline-none ring-0 focus:outline-none focus:ring-0 text-sm text-white placeholder:text-slate-300/75 min-w-0 select-text"
      />
      <button
        type="submit"
        disabled={!value.trim() && !optional}
        className="p-2 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 transition disabled:opacity-35 shrink-0 cursor-pointer"
        title="המשך"
      >
        <Send className="w-4 h-4" />
      </button>
    </form>
  );
};
