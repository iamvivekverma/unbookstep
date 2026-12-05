"use client";

import { useDeferredValue, useEffect, useId, useLayoutEffect, useRef, useState, type ChangeEvent, type KeyboardEvent as ReactKeyboardEvent } from "react";
import apiClient, { ApiClientError } from "@/api/client";
import Markdown from "@/components/markdown/Markdown";
import {
  CALLOUT_LABELS,
  continueList,
  insertCallout,
  insertCodeBlock,
  insertImage,
  insertLink,
  insertRule,
  insertTable,
  toggleLinePrefix,
  wrapSelection,
  type CalloutName,
  type Edit,
  type EditorState,
  type LinePrefix,
} from "@/lib/reader/editor-commands";

type View = "write" | "split" | "preview";

type Props = {
  value: string;
  onChange: (value: string) => void;
  /** The lesson title, so the preview hides a first heading that only repeats it. */
  title: string;
  /** Ctrl/Cmd + S */
  onSave?: () => void;
  placeholder?: string;
  /** Lets the page above move the cursor (for example when an outline entry is clicked). */
  textareaRef?: { current: HTMLTextAreaElement | null };
  invalid?: boolean;
  describedBy?: string;
  minHeight?: number;
};

type Tool = { id: string; label: string; title: string; glyph: string; run: (state: EditorState) => Edit };

const TOOLS: Tool[][] = [
  [
    { id: "h2", label: "Heading", title: "Heading (section)", glyph: "H2", run: (s) => toggleLinePrefix(s, "h2") },
    { id: "h3", label: "Subheading", title: "Subheading", glyph: "H3", run: (s) => toggleLinePrefix(s, "h3") },
  ],
  [
    { id: "bold", label: "Bold", title: "Bold (Ctrl+B)", glyph: "B", run: (s) => wrapSelection(s, "**", "**", "bold text") },
    { id: "italic", label: "Italic", title: "Italic (Ctrl+I)", glyph: "I", run: (s) => wrapSelection(s, "*", "*", "italic text") },
    { id: "code", label: "Inline code", title: "Inline code", glyph: "`", run: (s) => wrapSelection(s, "`", "`", "code") },
    { id: "link", label: "Link", title: "Link (Ctrl+K)", glyph: "Link", run: (s) => insertLink(s) },
  ],
  [
    { id: "bullets", label: "Bulleted list", title: "Bulleted list", glyph: "• List", run: (s) => toggleLinePrefix(s, "bullets" satisfies LinePrefix) },
    { id: "numbers", label: "Numbered list", title: "Numbered list", glyph: "1. List", run: (s) => toggleLinePrefix(s, "numbered") },
    { id: "tasks", label: "Checklist", title: "Checklist", glyph: "☐ List", run: (s) => toggleLinePrefix(s, "tasks") },
    { id: "quote", label: "Quote", title: "Quote", glyph: "“ ”", run: (s) => toggleLinePrefix(s, "quote") },
  ],
  [
    { id: "codeblock", label: "Code block", title: "Code block", glyph: "{ }", run: (s) => insertCodeBlock(s, "") },
    { id: "table", label: "Table", title: "Table", glyph: "Table", run: (s) => insertTable(s) },
    { id: "image", label: "Image", title: "Picture from this site", glyph: "Image", run: (s) => insertImage(s) },
    { id: "rule", label: "Divider", title: "Divider", glyph: "—", run: (s) => insertRule(s) },
  ],
];

/**
 * A text box for writing a lesson in Markdown, with a toolbar for the things tutorials need, keyboard shortcuts,
 * and a preview drawn by the same code students see. Nothing here is saved by itself: the page above owns the text.
 */
export default function MarkdownEditor({ value, onChange, title, onSave, placeholder, textareaRef, invalid, describedBy, minHeight = 460 }: Props) {
  const ownRef = useRef<HTMLTextAreaElement | null>(null);
  const editorRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const manualViewRef = useRef(false);
  const ref = textareaRef ?? ownRef;
  const [view, setView] = useState<View>("write");
  const [uploadingImage, setUploadingImage] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [libraryLoading, setLibraryLoading] = useState(false);
  const [libraryItems, setLibraryItems] = useState<Array<{ id: string; path: string; byteLength: number; originalName: string }>>([]);
  const deferred = useDeferredValue(value);
  const groupId = useId();

  // Wide editor containers use side-by-side view; narrower ones switch to Write unless user pinned a view.
  useEffect(() => {
    const syncLayout = (width: number) => {
      if (manualViewRef.current) return;
      setView(width >= 720 ? "split" : "write");
    };
    const el = editorRef.current;
    syncLayout(el?.clientWidth ?? window.innerWidth);
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width;
      if (typeof width === "number" && width > 0) syncLayout(width);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const state = (): EditorState => {
    const el = ref.current!;
    return { value: el.value, start: el.selectionStart, end: el.selectionEnd };
  };

  // Where the cursor goes after the text changes. It is applied right after React has put the new text in the box
  // (a layout effect), not a frame later, so fast typing straight after a toolbar button or Enter cannot land in the wrong place.
  const pendingSelection = useRef<Edit | null>(null);
  useLayoutEffect(() => {
    const edit = pendingSelection.current;
    const el = ref.current;
    if (!edit || !el) return;
    pendingSelection.current = null;
    el.focus();
    el.setSelectionRange(edit.start, edit.end);
  }, [value]); // eslint-disable-line react-hooks/exhaustive-deps

  function apply(edit: Edit) {
    pendingSelection.current = edit;
    if (edit.value === value) {
      // The text did not change (for example bold on an empty selection that is then removed): move the cursor now.
      const el = ref.current;
      pendingSelection.current = null;
      if (el) {
        el.focus();
        el.setSelectionRange(edit.start, edit.end);
      }
      return;
    }
    onChange(edit.value);
  }

  async function handleImageSelected(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!["image/png", "image/jpeg", "image/webp", "image/gif"].includes(file.type)) {
      setUploadError("Only PNG, JPEG, WebP, or GIF images are supported.");
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setUploadError("Images must be 2 MB or smaller.");
      return;
    }
    setUploadError("");
    setUploadingImage(true);
    try {
      const uploaded = await apiClient.request<{ id: string; path: string }>("/media/images", {
        method: "POST",
        body: file,
        headers: {
          "Content-Type": file.type,
          "X-File-Name": encodeURIComponent(file.name),
        },
      });
      const current = state();
      const selectedAlt = current.value.slice(current.start, current.end).trim();
      const fallbackAlt = file.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").trim() || "Lesson diagram";
      const alt = selectedAlt || fallbackAlt;
      const snippet = `![${alt}](${uploaded.path})`;
      const nextValue = current.value.slice(0, current.start) + snippet + current.value.slice(current.end);
      const nextPos = current.start + snippet.length;
      apply({ value: nextValue, start: nextPos, end: nextPos });
      if (libraryOpen) void refreshLibrary();
    } catch (error) {
      setUploadError(error instanceof ApiClientError ? error.message : "Could not upload image. Please try again.");
    } finally {
      setUploadingImage(false);
    }
  }

  async function refreshLibrary() {
    setLibraryLoading(true);
    try {
      const res = await apiClient.request<{ items: Array<{ id: string; path: string; byteLength: number; originalName: string }> }>("/media/images");
      setLibraryItems(res.items ?? []);
    } catch {
      setUploadError("Could not load uploaded images.");
    } finally {
      setLibraryLoading(false);
    }
  }

  async function deleteUploadedImage(imageId: string) {
    try {
      await apiClient.request(`/media/images/${imageId}`, { method: "DELETE" });
      setLibraryItems((prev) => prev.filter((item) => item.id !== imageId));
    } catch (error) {
      setUploadError(error instanceof ApiClientError ? error.message : "Could not remove image.");
    }
  }

  function onKeyDown(event: ReactKeyboardEvent<HTMLTextAreaElement>) {
    const mod = event.metaKey || event.ctrlKey;
    if (mod && !event.shiftKey && !event.altKey) {
      const key = event.key.toLowerCase();
      if (key === "b") return event.preventDefault(), apply(wrapSelection(state(), "**", "**", "bold text"));
      if (key === "i") return event.preventDefault(), apply(wrapSelection(state(), "*", "*", "italic text"));
      if (key === "k") return event.preventDefault(), apply(insertLink(state()));
      if (key === "s" && onSave) return event.preventDefault(), onSave();
    }
    if (event.key === "Enter" && !event.shiftKey && !mod && !event.altKey) {
      const edit = continueList(state());
      if (edit) {
        event.preventDefault();
        apply(edit);
      }
    }
  }

  const calloutOptions = Object.entries(CALLOUT_LABELS) as Array<[CalloutName, string]>;

  return (
    <div className="studio-editor" data-view={view} ref={editorRef}>
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        hidden
        onChange={handleImageSelected}
      />
      <div className="studio-toolbar" role="toolbar" aria-label="Formatting" aria-controls={`${groupId}-text`}>
        {TOOLS.map((group, index) => (
          <div className="studio-tool-group" key={index}>
            {group.map((tool) => (
              <button
                key={tool.id}
                type="button"
                className="studio-tool"
                title={tool.id === "image" ? "Upload diagram or image (Shift+Click to insert markdown template)" : tool.title}
                aria-label={tool.label}
                onMouseDown={(event) => event.preventDefault()}
                onClick={(event) => {
                  if (tool.id === "image" && !event.shiftKey) {
                    fileInputRef.current?.click();
                    return;
                  }
                  apply(tool.run(state()));
                }}
                disabled={view === "preview" || (tool.id === "image" && uploadingImage)}
              >
                {tool.id === "image" && uploadingImage ? "Uploading…" : tool.glyph}
              </button>
            ))}
          </div>
        ))}
        <div className="studio-tool-group">
          <button
            type="button"
            className="studio-tool"
            title="Manage uploaded images"
            onClick={() => {
              const next = !libraryOpen;
              setLibraryOpen(next);
              if (next) void refreshLibrary();
            }}
          >
            {libraryOpen ? "Hide uploads" : "My uploads"}
          </button>
        </div>
        <div className="studio-tool-group">
          <select
            className="studio-tool studio-tool-select"
            aria-label="Insert a callout"
            value=""
            disabled={view === "preview"}
            onChange={(event) => {
              const kind = event.target.value as CalloutName;
              if (kind) apply(insertCallout(state(), kind));
            }}
          >
            <option value="">Callout</option>
            {calloutOptions.map(([kind, label]) => (
              <option key={kind} value={kind}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <div className="studio-views" role="tablist" aria-label="Editor view">
          {(["write", "split", "preview"] as const).map((option) => (
            <button
              key={option}
              type="button"
              role="tab"
              aria-selected={view === option}
              className="studio-view"
              onClick={() => {
                manualViewRef.current = true;
                setView(option);
              }}
            >
              {option === "write" ? "Write" : option === "split" ? "Side by side" : "Preview"}
            </button>
          ))}
        </div>
      </div>
      {uploadError ? (
        <p className="studio-error" role="alert" style={{ marginBottom: 10 }}>
          {uploadError}
        </p>
      ) : null}
      {libraryOpen ? (
        <div className="mb-3 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3 text-xs">
          <div className="mb-2 flex items-center justify-between gap-2">
            <strong className="text-ink">Uploaded images ({libraryItems.length})</strong>
            <button type="button" className="studio-link" onClick={() => setLibraryOpen(false)}>
              Close
            </button>
          </div>
          {libraryLoading ? (
            <p className="text-muted">Loading uploads…</p>
          ) : libraryItems.length === 0 ? (
            <p className="text-muted">No uploaded images yet. Click Image in the toolbar to upload one.</p>
          ) : (
            <ul className="space-y-1.5 max-h-44 overflow-y-auto">
              {libraryItems.map((item) => (
                <li key={item.id} className="flex items-center justify-between gap-2 rounded-lg border border-[var(--line-soft)] px-2.5 py-1.5">
                  <span className="truncate text-ink" title={item.originalName}>
                    {item.originalName} ({Math.max(1, Math.round(item.byteLength / 1024))} KB)
                  </span>
                  <span className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      className="studio-link"
                      onClick={() => {
                        const cur = state();
                        const snip = `![${item.originalName.replace(/\.[^.]+$/, "")}](${item.path})`;
                        apply({
                          value: cur.value.slice(0, cur.start) + snip + cur.value.slice(cur.end),
                          start: cur.start + snip.length,
                          end: cur.start + snip.length,
                        });
                      }}
                    >
                      Insert
                    </button>
                    <button type="button" className="studio-link text-danger" onClick={() => void deleteUploadedImage(item.id)}>
                      Delete
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}

      <div className="studio-panes">
        <textarea
          id={`${groupId}-text`}
          ref={ref}
          className="studio-textarea"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={onKeyDown}
          placeholder={placeholder ?? "Write the lesson in Markdown. Start with a ## heading for each section."}
          spellCheck
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          style={{ minHeight }}
          hidden={view === "preview"}
        />
        {view !== "write" ? (
          <div className="studio-preview" style={{ minHeight }} aria-label="Preview">
            {deferred.trim() ? <Markdown source={deferred} title={title} variant="article" /> : <p className="studio-preview-empty">Nothing to preview yet.</p>}
          </div>
        ) : null}
      </div>
    </div>
  );
}
