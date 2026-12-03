"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { highlightLines, languageLabel } from "@/lib/reader/highlight";
import { IconCheck, IconCopy } from "@/components/reader/icons";

type Props = { code: string; lang: string; title: string | null; highlight: number[] };

function copyWithFallback(text: string) {
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.opacity = "0";
  document.body.appendChild(area);
  area.select();
  try {
    document.execCommand("copy");
  } finally {
    document.body.removeChild(area);
  }
}

/** A block of code: coloured, with its file name or language above it and a Copy button. */
export default function CodeBlock({ code, lang, title, highlight }: Props) {
  const lines = useMemo(() => highlightLines(code, lang), [code, lang]);
  const marked = useMemo(() => new Set(highlight), [highlight]);
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const label = languageLabel(lang);

  useEffect(() => () => clearTimeout(timer.current), []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
    } catch {
      copyWithFallback(code);
    }
    setCopied(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 1800);
  }

  const caption = title ?? label;
  const copyButton = (
    <button type="button" className="md-copy" onClick={copy} data-copied={copied} aria-label={copied ? "Copied to clipboard" : `Copy ${caption || "code"}`}>
      {copied ? <IconCheck size={14} /> : <IconCopy size={14} />}
      <span aria-hidden="true">{copied ? "Copied" : "Copy"}</span>
    </button>
  );

  return (
    <figure className={`md-code${caption ? "" : " is-bare"}`} data-lang={lang || undefined}>
      {caption ? (
        <div className="md-code-head">
          <span className="md-code-title">{caption}</span>
          {title && label ? <span className="md-code-lang">{label}</span> : null}
          {copyButton}
        </div>
      ) : (
        copyButton
      )}
      <pre tabIndex={0} aria-label={caption ? `${caption} code` : "Code"}>
        <code>
          {lines.map((line, index) => (
            <span key={index} className="md-line" data-hl={marked.has(index + 1) ? "" : undefined}>
              {line.length === 0 ? <br /> : line.map((token, i) => (token.type ? <span key={i} className={`tok-${token.type}`}>{token.text}</span> : token.text))}
            </span>
          ))}
        </code>
      </pre>
      <span className="md-visually-hidden" role="status" aria-live="polite">
        {copied ? "Copied to clipboard" : ""}
      </span>
    </figure>
  );
}
