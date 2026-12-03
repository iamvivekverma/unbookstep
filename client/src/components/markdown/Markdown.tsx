import Link from "next/link";
import type { ReactNode } from "react";
import { parseMarkdown, type Block, type CalloutKind, type Inline, type ListItem } from "@/lib/reader/markdown";
import { prepareArticle } from "@/lib/reader/headings";
import { classifyImage, classifyLink } from "@/lib/reader/urls";
import { IconAlertTriangle, IconExternal, IconImage, IconInfo, IconLightbulb, IconOctagonAlert } from "@/components/reader/icons";
import CodeBlock from "./CodeBlock";
import TaskCheckbox from "./TaskCheckbox";

/**
 * Draws a lesson. It builds React elements from the parsed tree (lib/reader/markdown.ts), never HTML strings,
 * so nothing a mentor writes can run script. It has no state of its own, so it works on the server (the lesson
 * pages are drawn there, which is good for search engines and fast to open) and in the browser (video-lesson notes).
 */

const CALLOUTS: Record<CalloutKind, { label: string; Icon: (props: { size?: number }) => ReactNode }> = {
  note: { label: "Note", Icon: IconInfo },
  tip: { label: "Tip", Icon: IconLightbulb },
  important: { label: "Important", Icon: IconOctagonAlert },
  warning: { label: "Warning", Icon: IconAlertTriangle },
  caution: { label: "Caution", Icon: IconOctagonAlert },
};

type Context = { storageKey?: string; tasks: { count: number } };

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "another website";
  }
}

function renderImage(node: Extract<Inline, { type: "image" }>, key: number | string, block: boolean): ReactNode {
  const where = classifyImage(node.src);
  if (where.kind === "local") {
    const img = <img src={where.src} alt={node.alt} loading="lazy" decoding="async" />;
    return block ? (
      <figure key={key} className="md-figure">
        {img}
        {node.title ? <figcaption>{node.title}</figcaption> : null}
      </figure>
    ) : (
      <span key={key} className="md-inline-image">{img}</span>
    );
  }
  if (where.kind === "external") {
    // Not loaded: the page's security policy blocks it, and loading it would tell that website who is reading.
    return (
      <span key={key} className={block ? "md-external md-external-block" : "md-external"}>
        <IconImage size={18} />
        <span className="md-external-text">
          {node.alt || "Picture"} <span className="md-external-host">on {hostOf(where.src)}</span>
        </span>
        <a href={where.src} target="_blank" rel="noopener noreferrer">
          Open picture <IconExternal size={13} />
          <span className="md-visually-hidden"> (opens in a new tab)</span>
        </a>
      </span>
    );
  }
  return (
    <span key={key} className="md-external">
      <IconImage size={18} />
      <span className="md-external-text">{node.alt || "Picture"} <span className="md-external-host">(address not allowed)</span></span>
    </span>
  );
}

function renderInline(nodes: Inline[]): ReactNode[] {
  return nodes.map((node, i): ReactNode => {
    switch (node.type) {
      case "text":
        return node.value;
      case "code":
        return <code key={i}>{node.value}</code>;
      case "strong":
        return <strong key={i}>{renderInline(node.children)}</strong>;
      case "em":
        return <em key={i}>{renderInline(node.children)}</em>;
      case "del":
        return <del key={i}>{renderInline(node.children)}</del>;
      case "kbd":
        return <kbd key={i}>{node.value}</kbd>;
      case "break":
        return <br key={i} />;
      case "image":
        return renderImage(node, i, false);
      case "link": {
        const target = classifyLink(node.href);
        const children = renderInline(node.children);
        if (!target) return <span key={i} className="md-bad-link" title="This link is not allowed">{children}</span>;
        if (target.kind === "external") {
          return (
            <a key={i} href={target.href} title={node.title} target="_blank" rel="noopener noreferrer">
              {children}
              <span className="md-visually-hidden"> (opens in a new tab)</span>
            </a>
          );
        }
        if (target.kind === "internal" && target.href.startsWith("/")) {
          return <Link key={i} href={target.href} title={node.title}>{children}</Link>;
        }
        return <a key={i} href={target.href} title={node.title}>{children}</a>;
      }
    }
  });
}

function renderItem(item: ListItem, index: number, ctx: Context): ReactNode {
  if (item.checked === null) return <li key={index}>{renderBlocks(item.children, ctx)}</li>;
  // A task: its first paragraph is the label of the checkbox, anything after it (code, a sub-list) follows underneath.
  const [first, ...rest] = item.children;
  const label = first?.type === "paragraph" ? renderInline(first.children) : null;
  const key = ctx.storageKey ? `unbookstep:checklist:${ctx.storageKey}:${ctx.tasks.count}` : undefined;
  ctx.tasks.count += 1;
  return (
    <li key={index} className="md-task">
      <TaskCheckbox storageKey={key} initial={item.checked}>{label}</TaskCheckbox>
      {label === null ? renderBlocks(item.children, ctx) : rest.length ? <div className="md-task-rest">{renderBlocks(rest, ctx)}</div> : null}
    </li>
  );
}

function renderBlock(block: Block, i: number, ctx: Context): ReactNode {
  switch (block.type) {
    case "heading": {
      const Tag = `h${block.level}` as "h2" | "h3" | "h4" | "h5" | "h6" | "h1";
      return (
        <Tag key={i} id={block.id}>
          {renderInline(block.children)}
          {block.id && block.level <= 4 ? (
            <a className="md-anchor" href={`#${block.id}`} aria-label={`Direct link to ${block.text}`}>#</a>
          ) : null}
        </Tag>
      );
    }
    case "paragraph": {
      const only = block.children.length === 1 ? block.children[0] : null;
      if (only && only.type === "image") return renderImage(only, i, true);
      return <p key={i}>{renderInline(block.children)}</p>;
    }
    case "code":
      return <CodeBlock key={i} code={block.code} lang={block.lang} title={block.title} highlight={block.highlight} />;
    case "list": {
      const Tag = block.ordered ? "ol" : "ul";
      const hasTasks = block.items.some((item) => item.checked !== null);
      return (
        <Tag key={i} className={hasTasks ? "md-tasks" : undefined} {...(block.ordered && block.start !== 1 ? { start: block.start } : {})}>
          {block.items.map((item, index) => renderItem(item, index, ctx))}
        </Tag>
      );
    }
    case "quote":
      return <blockquote key={i}>{renderBlocks(block.children, ctx)}</blockquote>;
    case "callout": {
      const { label, Icon } = CALLOUTS[block.kind];
      return (
        <aside key={i} className="md-callout" data-kind={block.kind} aria-label={block.title ?? label}>
          <p className="md-callout-title">
            <Icon size={17} />
            <span>{block.title ?? label}</span>
          </p>
          {renderBlocks(block.children, ctx)}
        </aside>
      );
    }
    case "table":
      return (
        <div key={i} className="md-table" role="region" aria-label="Table" tabIndex={0}>
          <table>
            <thead>
              <tr>
                {block.head.map((cell, column) => (
                  <th key={column} scope="col" data-align={block.align[column] ?? undefined}>{renderInline(cell)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row, r) => (
                <tr key={r}>
                  {row.map((cell, column) => (
                    <td key={column} data-align={block.align[column] ?? undefined}>{renderInline(cell)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    case "hr":
      return <hr key={i} />;
  }
}

function renderBlocks(blocks: Block[], ctx: Context): ReactNode[] {
  return blocks.map((block, i) => renderBlock(block, i, ctx));
}

export type MarkdownProps = {
  /** The Markdown text. Give this, or `blocks` when the page has already prepared them. */
  source?: string | null;
  blocks?: Block[];
  /** The lesson title, so a heading that only repeats it can be left out. */
  title?: string;
  /** "article" is a lesson page; "compact" is the smaller text used for the notes under a video. */
  variant?: "article" | "compact";
  /** Makes "- [ ]" checklists tickable, and remembers the ticks on this device under this name. */
  storageKey?: string;
  className?: string;
};

export default function Markdown({ source, blocks, title, variant = "article", storageKey, className }: MarkdownProps) {
  const prepared = blocks ?? prepareArticle(parseMarkdown(source), { title }).blocks;
  const ctx: Context = { storageKey, tasks: { count: 0 } };
  return <div className={`md md--${variant}${className ? ` ${className}` : ""}`}>{renderBlocks(prepared, ctx)}</div>;
}
