import React, { useMemo } from 'react';
import katex from 'katex';

interface MathTextProps {
  text: string;
  className?: string;
}

interface Token {
  type: 'text' | 'inline' | 'display';
  content: string;
}

function tokenizeMath(input: string): Token[] {
  const tokens: Token[] = [];
  const regex = /\$\$([^$]+)\$\$|\$([^$]+)\$/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(input)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ type: 'text', content: input.slice(lastIndex, match.index) });
    }
    if (match[1] !== undefined) {
      tokens.push({ type: 'display', content: match[1] });
    } else if (match[2] !== undefined) {
      tokens.push({ type: 'inline', content: match[2] });
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < input.length) {
    tokens.push({ type: 'text', content: input.slice(lastIndex) });
  }
  return tokens;
}

/**
 * Renders plain text safely as React text nodes and mathematical notation ($...$ or $$...$$)
 * via KaTeX with strict HTML escaping (trust: false).
 */
export const MathText: React.FC<MathTextProps> = ({ text, className }) => {
  const tokens = useMemo(() => tokenizeMath(text || ''), [text]);

  return (
    <span className={className}>
      {tokens.map((tok, idx) => {
        if (tok.type === 'text') {
          return <React.Fragment key={idx}>{tok.content}</React.Fragment>;
        }
        try {
          const html = katex.renderToString(tok.content, {
            displayMode: tok.type === 'display',
            throwOnError: false,
            strict: false,
            trust: false,
          });
          return (
            <span
              key={idx}
              aria-label={tok.content}
              dangerouslySetInnerHTML={{ __html: html }}
            />
          );
        } catch {
          return (
            <code key={idx} className="font-mono text-sm">
              {tok.content}
            </code>
          );
        }
      })}
    </span>
  );
};
