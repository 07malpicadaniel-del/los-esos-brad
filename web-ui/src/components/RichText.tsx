import React from 'react';

interface RichTextProps {
  text: string;
  className?: string;
}

export const RichText: React.FC<RichTextProps> = ({ text, className }) => {
  const cleaned = text.replace(/\\\$/g, '$');
  const tokens = cleaned.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g);

  return (
    <span className={className}>
      {tokens.map((tok, idx) => {
        if (tok.startsWith('**') && tok.endsWith('**')) {
          return (
            <strong key={idx} className="font-semibold text-[#FAFAFA]">
              {tok.slice(2, -2)}
            </strong>
          );
        }
        if (tok.startsWith('`') && tok.endsWith('`')) {
          return (
            <code
              key={idx}
              className="font-mono text-[0.88em] bg-[#18181B] border border-[#27272A] px-1.5 py-0.5 text-[#FAFAFA]"
            >
              {tok.slice(1, -1)}
            </code>
          );
        }
        if (tok.startsWith('*') && tok.endsWith('*') && tok.length > 2) {
          return (
            <em key={idx} className="italic text-[#D4D4D8]">
              {tok.slice(1, -1)}
            </em>
          );
        }
        return <React.Fragment key={idx}>{tok}</React.Fragment>;
      })}
    </span>
  );
};
