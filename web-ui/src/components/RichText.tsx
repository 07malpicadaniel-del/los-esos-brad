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
          className="font-mono text-[0.86em] font-normal rounded-md bg-white/[0.08] border border-white/[0.14] px-1.5 py-0.5 text-sky-200"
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
              className="font-mono text-[0.86em] rounded-md bg-white/[0.08] border border-white/[0.14] px-1.5 py-0.5 text-sky-200"
            >
              {tok.slice(1, -1)}
            </code>
          );
        }
        if (tok.startsWith('*') && tok.endsWith('*') && tok.length > 2) {
          return (
            <em key={idx} className="italic text-slate-300">
              {renderCodeSegments(tok.slice(1, -1), `i-${idx}`)}
            </em>
          );
        }
        return <React.Fragment key={idx}>{tok}</React.Fragment>;
      })}
    </span>
  );
};
