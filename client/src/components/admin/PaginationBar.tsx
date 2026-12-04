"use client";

type Props = {
  page: number;
  totalPages: number;
  summary: string;
  disabled?: boolean;
  onPageChange: (nextPage: number) => void;
};

/** Shared pagination bar used across moderation tables. */
export default function PaginationBar({ page, totalPages, summary, disabled, onPageChange }: Props) {
  if (totalPages <= 1) return null;
  return (
    <div className="flex items-center justify-between pt-2 text-xs text-muted">
      <span>{summary}</span>
      <div className="flex gap-2">
        <button
          type="button"
          disabled={page <= 1 || disabled}
          onClick={() => onPageChange(Math.max(1, page - 1))}
          className="button button-ghost button-xs"
        >
          Previous
        </button>
        <button
          type="button"
          disabled={page >= totalPages || disabled}
          onClick={() => onPageChange(page + 1)}
          className="button button-ghost button-xs"
        >
          Next
        </button>
      </div>
    </div>
  );
}
