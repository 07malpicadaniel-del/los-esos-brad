import React from 'react';

interface RichTextProps {
  text: string;
  className?: string;
}

function renderCodeSegments(segment: string, keyPrefix: string): React.ReactNode[] {
  const parts = segment.split(/(`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={`${keyPrefix}-c-${idx}`}
          className="font-mono text-[0.86em] font-normal rounded-lg bg-slate-950/35 border border-white/30 px-1.5 py-0.5 text-white"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={`${keyPrefix}-t-${idx}`}>{part}</React.Fragment>;
  });
}

export const RichText: React.FC<RichTextProps> = ({ text, className }) => {
  const cleaned = text.replace(/\\\$/g, '$');
  const tokens = cleaned.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g);

  return (
    <span className={className}>
      {tokens.map((tok, idx) => {
        if (tok.startsWith('**') && tok.endsWith('**')) {
          return (
            <strong key={idx} className="font-semibold text-white">
              {renderCodeSegments(tok.slice(2, -2), `b-${idx}`)}
            </strong>
          );
        }
        if (tok.startsWith('`') && tok.endsWith('`')) {
          return (
            <code
              key={idx}
              className="font-mono text-[0.86em] rounded-lg bg-slate-950/35 border border-white/30 px-1.5 py-0.5 text-white"
            >
              {tok.slice(1, -1)}
            </code>
          );
        }
        if (tok.startsWith('*') && tok.endsWith('*') && tok.length > 2) {
          return (
            <em key={idx} className="italic text-white/85">
              {renderCodeSegments(tok.slice(1, -1), `i-${idx}`)}
            </em>
          );
        }
        return <React.Fragment key={idx}>{tok}</React.Fragment>;
      })}
    </span>
  );
};
