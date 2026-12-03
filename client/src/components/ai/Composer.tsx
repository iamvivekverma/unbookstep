"use client";

import { useEffect, useRef } from "react";

interface ComposerProps {
  value: string;
  onChange: (v: string) => void;
  onSend: () => void;
  onStop: () => void;
  streaming: boolean;
  placeholder: string;
}

export default function Composer({ value, onChange, onSend, onStop, streaming, placeholder }: ComposerProps) {
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "0px";
    el.style.height = Math.min(el.scrollHeight, 180) + "px";
  }, [value]);

  const canSend = value.trim().length > 0 && !streaming;

  return (
    <div className="ax-composer">
      <div className="ax-composer-box">
        <textarea
          ref={ref}
          rows={1}
          value={value}
          placeholder={placeholder}
          aria-label="Message"
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              if (canSend) onSend();
            }
          }}
        />
        {streaming ? (
          <button type="button" className="ax-btn" onClick={onStop}>
            Stop
          </button>
        ) : (
          <button type="button" className="ax-btn ax-btn-primary" disabled={!canSend} onClick={onSend}>
            Send
          </button>
        )}
      </div>
      <p className="ax-hint ax-composer-hint">Return to send. Shift and Return for a new line.</p>
    </div>
  );
}
