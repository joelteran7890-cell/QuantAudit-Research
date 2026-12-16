import { useState } from 'react';
import { HelpCircle } from 'lucide-react';

interface InfoTooltipProps {
  title: string;
  body: string;
}

export function InfoTooltip({ title, body }: InfoTooltipProps) {
  const [open, setOpen] = useState(false);

  return (
    <span
      className="relative inline-flex items-center align-middle"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        aria-label={`Información sobre ${title}`}
        className="text-slate-500 hover:text-sky-400 transition-colors cursor-pointer focus:outline-none"
      >
        <HelpCircle className="w-3.5 h-3.5" />
      </button>
      {open && (
        <span
          role="tooltip"
          className="absolute z-40 bottom-full left-1/2 -translate-x-1/2 mb-2 w-64 p-3 rounded-lg bg-[#0F172A] border border-slate-700 shadow-xl text-left pointer-events-none"
        >
          <span className="block text-[11px] font-semibold text-slate-100 mb-1">{title}</span>
          <span className="block text-[11px] leading-relaxed text-slate-300 font-normal">{body}</span>
        </span>
      )}
    </span>
  );
}
