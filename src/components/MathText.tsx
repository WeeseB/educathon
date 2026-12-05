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

/**
 * Determines whether the substring inside single `$...$` is genuine inline LaTeX
 * rather than currency amounts paired across prose (e.g., "$10,000, selling price of $50/unit").
 */
function isValidInlineMath(content: string, afterCloseChar: string): boolean {
  if (!content || content.length === 0) return false;
  // Inline math must not start or end with whitespace, nor span newlines
  if (/^\s/.test(content) || /\s$/.test(content) || /\n/.test(content)) return false;
  // If closing `$` is immediately followed by a digit (e.g., "... $50"), the second `$` is an opening currency symbol
  if (/^\d/.test(afterCloseChar)) return false;
  // Comma-grouped currency numbers (e.g., "10,000" or "1,250.00") followed by end, space, slash, or punctuation
  if (/^\d{1,3}(,\d{3})+(\.\d+)?(\s|,|;|\/|$)/.test(content)) return false;
  // Leading number followed by slash + word unit (e.g., "50/unit", "12/month")
  if (/^\d[\d,.]*\s*\/\s*[a-zA-Z]{2,}/.test(content)) return false;
  // Leading number followed by space and non-math prose/punctuation (allow math operators +, -, *, /, =, <, >, ^, _, \)
  if (/^\d[\d,.]*\s+[^+\-*/=<>^_\\]/.test(content)) return false;

  // Strip valid LaTeX commands (\text{...}, \frac, \times, etc.) and reject multi-word plain prose
  const stripped = content
    .replace(/\\[a-zA-Z]+\s*\{[^}]*\}/g, ' ')
    .replace(/\\[a-zA-Z]+/g, ' ');
  if (/[a-zA-Z]{3,}\s+[a-zA-Z]{3,}/.test(stripped)) return false;

  return true;
}

function findUnescapedDollar(input: string, fromIndex: number): number {
  for (let idx = fromIndex; idx < input.length; idx++) {
    if (input[idx] === '\\' && input[idx + 1] === '$') {
      idx++;
      continue;
    }
    if (input[idx] === '\n') {
      return -1;
    }
    if (input[idx] === '$') {
      return idx;
    }
  }
  return -1;
}

export function tokenizeMath(input: string): Token[] {
  const tokens: Token[] = [];
  let textBuffer = '';

  const flushText = () => {
    if (textBuffer.length > 0) {
      tokens.push({ type: 'text', content: textBuffer });
      textBuffer = '';
    }
  };

  let i = 0;
  while (i < input.length) {
    // Escaped literal dollar `\$`
    if (input[i] === '\\' && input[i + 1] === '$') {
      textBuffer += '$';
      i += 2;
      continue;
    }

    // Display math `$$...$$`
    if (input[i] === '$' && input[i + 1] === '$') {
      const closeIdx = input.indexOf('$$', i + 2);
      if (closeIdx !== -1 && closeIdx > i + 2) {
        const displayContent = input.slice(i + 2, closeIdx);
        if (displayContent.trim().length > 0) {
          flushText();
          tokens.push({ type: 'display', content: displayContent });
          i = closeIdx + 2;
          continue;
        }
      }
      textBuffer += '$$';
      i += 2;
      continue;
    }

    // Potential inline math `$...$`
    if (input[i] === '$') {
      const closeIdx = findUnescapedDollar(input, i + 1);
      if (closeIdx !== -1 && input[closeIdx + 1] !== '$') {
        const candidate = input.slice(i + 1, closeIdx);
        const afterClose = input[closeIdx + 1] ?? '';
        if (isValidInlineMath(candidate, afterClose)) {
          flushText();
          tokens.push({ type: 'inline', content: candidate });
          i = closeIdx + 1;
          continue;
        }
      }
      // Treat as a literal currency/prose `$` and keep scanning right after it
      textBuffer += '$';
      i += 1;
      continue;
    }

    textBuffer += input[i];
    i += 1;
  }

  flushText();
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
