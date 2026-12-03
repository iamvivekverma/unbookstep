"use client";

import { useMemo } from "react";
import { cn } from "@/lib/utils";
import { avatarSvg } from "@/lib/avatar";

type AvatarProps = {
  name?: string | null;
  email?: string | null;
  seed?: string | null;
  size?: number;
  className?: string;
};

/**
 * Deterministic Dicebear avatar — same seed always produces the same cartoon.
 * Priority: seed → name → email → "user".
 *
 * useMemo ensures the SVG is only re-generated when seed or size changes,
 * not on every parent render.
 */
export default function Avatar({
  name,
  email,
  seed,
  size = 40,
  className = "",
}: AvatarProps) {
  const avatarKey = (seed || name || email || "user").toLowerCase().trim();

  const svg = useMemo(
    () =>
      avatarSvg(avatarKey, size, name),
    [avatarKey, size, name]
  );

  const dataUri = useMemo(
    () => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`,
    [svg]
  );

  return (
    <img
      src={dataUri}
      alt={name ? `${name}'s avatar` : "User avatar"}
      width={size}
      height={size}
      className={cn(
        "avatar-container inline-block overflow-hidden rounded-full align-middle bg-surface shrink-0 object-cover",
        className
      )}
      style={{ width: size, height: size, flexShrink: 0 }}
    />
  );
}
