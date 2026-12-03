"use client";

import { useState, type ReactNode } from "react";

/** Bold, italic and inline code. Plain text otherwise: nothing here can inject markup. */
function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*\s][^*]*\*)/g).map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) return <strong key={i}>{part.slice(2, -2)}</strong>;
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) return <code key={i}>{part.slice(1, -1)}</code>;
    if (part.startsWith("*") && part.endsWith("*") && part.length > 2) return <em key={i}>{part.slice(1, -1)}</em>;
    return part;
  });
}

function CodeBlock({ code, lang }: { code: string; lang: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="ax-code">
      <div className="ax-code-bar">
        <span>{lang || "code"}</span>
        <button
          type="button"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(code);
              setCopied(true);
              setTimeout(() => setCopied(false), 1600);
            } catch {}
          }}
        >
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <pre>
        <code>{code}</code>
      </pre>
    </div>
  );
}

export default function Markdown({ content }: { content: string }) {
  const rows = content.replace(/\r/g, "").split("\n");
  const out: ReactNode[] = [];
  let para: string[] = [];
  let i = 0;
  let k = 0;

  const flush = () => {
    if (para.length) out.push(<p key={k++}>{inline(para.join(" "))}</p>);
    para = [];
  };

  while (i < rows.length) {
    const line = rows[i];

    if (line.startsWith("```")) {
      flush();
      const lang = line.slice(3).trim();
      const code: string[] = [];
      i++;
      while (i < rows.length && !rows[i].startsWith("```")) code.push(rows[i++]);
      i++;
      out.push(<CodeBlock key={k++} code={code.join("\n")} lang={lang} />);
      continue;
    }
    if (!line.trim()) {
      flush();
      i++;
      continue;
    }
    const h = line.match(/^(#{1,4})\s+(.*)$/);
    if (h) {
      flush();
      const level = Math.min(h[1].length + 1, 4);
      const Tag = (`h${level}` as unknown) as "h2";
      out.push(<Tag key={k++}>{inline(h[2])}</Tag>);
      i++;
      continue;
    }
    if (/^(-{3,}|\*{3,})$/.test(line.trim())) {
      flush();
      out.push(<hr key={k++} />);
      i++;
      continue;
    }
    if (/^\s*[-*]\s+/.test(line)) {
      flush();
      const items: string[] = [];
      while (i < rows.length && /^\s*[-*]\s+/.test(rows[i])) items.push(rows[i++].replace(/^\s*[-*]\s+/, ""));
      out.push(
        <ul key={k++}>
          {items.map((t, n) => (
            <li key={n}>{inline(t)}</li>
          ))}
        </ul>
      );
      continue;
    }
    if (/^\s*\d+[.)]\s+/.test(line)) {
      flush();
      const items: string[] = [];
      while (i < rows.length && /^\s*\d+[.)]\s+/.test(rows[i])) items.push(rows[i++].replace(/^\s*\d+[.)]\s+/, ""));
      out.push(
        <ol key={k++}>
          {items.map((t, n) => (
            <li key={n}>{inline(t)}</li>
          ))}
        </ol>
      );
      continue;
    }
    para.push(line.trim());
    i++;
  }
  flush();
  return <div className="ax-md">{out}</div>;
}
