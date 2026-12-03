"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

interface AiFloatingButtonProps {
  adminEmail?: string;
}

/* ═══════════════════════════════════════════════════════════════
   Lizard · floating AI assistant button

   A little grey lizard standing on all fours. On hover (or keyboard
   focus) he notices you, crouches, pops up on his hind legs, opens his
   mouth and waves with his tail curled up — then settles back down.

   SIZE   → h-[108px] w-[120px] (mobile) · sm:h-[135px] sm:w-[150px] (desktop)
            (the artwork scales with the box, keep the 200 : 180 ratio)
   COLORS → edit the palette right below
   ═══════════════════════════════════════════════════════════════ */

const TEAL = "#3C7F6B";
const TEAL_FAR = "#2F6354";
const MINT = "#8FC7B2";
const DEEP = "#1F4A3D";

/* ───────────── shapes (the lizard faces left) ───────────── */

/** Torso, drawn around the hip at (0,0); the chest is at x ≈ -55. */
const TORSO =
  "M10 -11.5 C2 -13.5 -14 -11 -28 -11 C-38 -11 -44 -17 -53 -14.5 C-61 -12 -62 6.5 -55 15.5 C-48 21 -38 13.5 -26 11 C-14 9 -4 15 10 13.5 C14 8 14 -5 10 -11.5 Z";

/** Head is drawn around the center of the mouth line (0,0), seen from the front. */
const SKULL =
  "M-22 -14 C-22 -28 -12 -34 0 -34 C12 -34 22 -28 22 -14 C22 -10 21.4 -8 20 -6 Q0 6 -20 -6 C-21.4 -8 -22 -10 -22 -14 Z";
const LIP = "M-20 -6 Q0 6 20 -6";
const JAW = "M-19.8 -16 V-5 C-19.8 6 -10 13 0 13 C10 13 19.8 6 19.8 -5 V-16 Z";
const MOUTH = "M-18 -16 V-6.5 Q0 4.5 18 -6.5 V-16 Z";

/** Path for a soft 4-point sparkle with outer radius r. */
const star = (r: number) => {
  const k = +(r * 0.18).toFixed(2);
  return `M0 ${-r} Q${k} ${-k} ${r} 0 Q${k} ${k} 0 ${r} Q${-k} ${k} ${-r} 0 Q${-k} ${-k} 0 ${-r}Z`;
};

/** Tail = four tapered segments chained together, so it can curl like a real tail. */
const TAIL = [
  { len: 26, w0: 19, w1: 13, cls: "lz-t1" },
  { len: 24, w0: 13, w1: 9, cls: "lz-t2" },
  { len: 20, w0: 9, w1: 6, cls: "lz-t3" },
  { len: 15, w0: 6, w1: 1.6, cls: "lz-t4" },
];

/* ───────────── small drawing helpers ───────────── */

/** Tapered capsule from (0,0) to (len,0). */
function Seg({ len, w0, w1 }: { len: number; w0: number; w1: number }) {
  const r0 = w0 / 2;
  const r1 = w1 / 2;
  return (
    <g>
      <path
        d={`M0 ${-r0} L${len} ${-r1} A${r1} ${r1} 0 0 1 ${len} ${r1} L0 ${r0} A${r0} ${r0} 0 0 1 0 ${-r0} Z`}
        fill="url(#lz-skin-s)"
      />
      <path
        d={`M1 ${-r0 * 0.62} L${len - 1} ${-r1 * 0.62}`}
        stroke="#E5E5E5"
        strokeWidth="1.2"
        strokeLinecap="round"
        opacity=".5"
      />
    </g>
  );
}

function TailChain({ i = 0 }: { i?: number }) {
  const s = TAIL[i];
  if (!s) return null;
  return (
    <g className={s.cls}>
      <Seg len={s.len} w0={s.w0} w1={s.w1} />
      <g transform={`translate(${s.len} 0)`}>
        <TailChain i={i + 1} />
      </g>
    </g>
  );
}

/** Front leg / arm, hanging down from (0,0). `n` = near side, `f` = far side. */
function Arm({ side }: { side: "n" | "f" }) {
  const c = side === "n" ? TEAL : TEAL_FAR;
  return (
    <g>
      <line x1="0" y1="0" x2="0" y2="12" stroke={c} strokeWidth="7" strokeLinecap="round" />
      <g transform="translate(0 12)">
        <g className={`lz-el-${side}`}>
          <line x1="0" y1="0" x2="0" y2="11.5" stroke={c} strokeWidth="6" strokeLinecap="round" />
          <g transform="translate(0 11.5)">
            <g className={`lz-hd-${side}`}>
              <ellipse cx="0" cy="2.4" rx="4.8" ry="3.8" fill={c} />
              <path
                d="M-2.7 3.4 L-3.9 7.8 M0 4.4 L0 9 M2.7 3.4 L3.9 7.8"
                fill="none"
                stroke={c}
                strokeWidth="2.5"
                strokeLinecap="round"
              />
            </g>
          </g>
        </g>
      </g>
    </g>
  );
}

/** Hind leg, hanging from the hip at (0,0). The foot rests on the ground at y ≈ 34. */
function HindLeg({ far = false }: { far?: boolean }) {
  const c = far ? TEAL_FAR : TEAL;
  return (
    <g transform={far ? "translate(-9 -1)" : undefined}>
      <line x1="3" y1="6" x2="13" y2="19" stroke={c} strokeWidth="9.5" strokeLinecap="round" />
      <line x1="13" y1="19" x2="6" y2="31" stroke={c} strokeWidth="6.5" strokeLinecap="round" />
      <line x1="6" y1="31.6" x2="-3" y2="32" stroke={c} strokeWidth="4.4" strokeLinecap="round" />
      <path
        d="M-3 32 L-8 30.9 M-3 32 L-8.6 32.7 M-3 32 L-7.6 34.2"
        fill="none"
        stroke={c}
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      {!far && (
        <line
          x1="4.5"
          y1="4.5"
          x2="12.5"
          y2="15.5"
          stroke={MINT}
          strokeWidth="2.2"
          strokeLinecap="round"
          opacity=".5"
        />
      )}
    </g>
  );
}

/** Big googly eye (head-local coordinates) with a socket, a pupil and an eyelid. */
function Eye({ x }: { x: number }) {
  return (
    <g transform={`translate(${x} -31)`}>
      <circle r="10.6" fill="url(#lz-socket)" />
      <g className="lz-eye">
        <circle r="8.6" fill="url(#lz-eye)" />
        <g className="lz-pupil">
          <circle r="3" fill="#0E1412" />
          <circle cx="-.9" cy="-1" r=".9" fill="#FFFFFF" opacity=".85" />
        </g>
        <g transform="translate(0 -8.9)">
          <g className="lz-lid">
            <circle cy="8.9" r="9" fill="#5FA58E" />
          </g>
        </g>
      </g>
    </g>
  );
}

/** Floating sparkle: soft tone-on-tone edge so it reads on any page color; drifts and twinkles. */
function Sparkle(props: { x: number; y: number; r: number; fill: string; line: string; delay: number; dur: number }) {
  const { x, y, r, fill, line, delay, dur } = props;
  return (
    <g transform={`translate(${x} ${y})`}>
      <g className="lz-float" style={{ animationDuration: `${dur}s`, animationDelay: `${delay}s` }}>
        <g className="lz-spark" style={{ animationDelay: `${delay}s` }}>
          <path d={star(r)} fill={fill} stroke={line} strokeWidth="1.3" strokeLinejoin="round" />
        </g>
      </g>
    </g>
  );
}

/* ═══════════════════════ component ═══════════════════════ */

/** Floating lizard button. Hidden on the assistant page itself. */
export default function AiFloatingButton(_props: AiFloatingButtonProps) {
  const pathname = usePathname();
  if (pathname === "/admin/ai" || pathname?.startsWith("/admin/ai/")) return null;

  return (
    <Link
      href="/admin/ai"
      aria-label="Open TITI AI assistant"
      className="lz-fab fixed bottom-3 right-3 z-50 block h-[108px] w-[120px] sm:bottom-5 sm:right-5 sm:h-[135px] sm:w-[150px] print:hidden"
      >
        <svg
          viewBox="0 0 200 180"
          className="lz-art block h-full w-full overflow-visible"
          aria-hidden="true"
          focusable="false"
        >
          <defs>
            <linearGradient id="lz-skin" gradientUnits="userSpaceOnUse" x1="0" y1="-17" x2="0" y2="17">
              <stop offset="0%" stopColor="#2F6354" />
              <stop offset="45%" stopColor="#3C7F6B" />
              <stop offset="100%" stopColor="#8FC7B2" />
            </linearGradient>
            <linearGradient id="lz-skin-s" gradientUnits="userSpaceOnUse" x1="0" y1="-9" x2="0" y2="9">
              <stop offset="0%" stopColor="#2F6354" />
              <stop offset="50%" stopColor="#3C7F6B" />
              <stop offset="100%" stopColor="#8FC7B2" />
            </linearGradient>
            <linearGradient id="lz-head" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#2F6354" />
              <stop offset="60%" stopColor="#78B8A2" />
              <stop offset="100%" stopColor="#8FC7B2" />
            </linearGradient>
            <linearGradient id="lz-jaw" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#92C9B4" />
              <stop offset="100%" stopColor="#B5DECE" />
            </linearGradient>
            <linearGradient id="lz-neck" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#6FB19A" />
              <stop offset="100%" stopColor="#8FC7B2" />
            </linearGradient>
            <radialGradient id="lz-socket">
              <stop offset="0%" stopColor="#86C3AE" />
              <stop offset="100%" stopColor="#2F6354" />
            </radialGradient>
            <radialGradient id="lz-eye" cx="45%" cy="40%" r="65%">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="100%" stopColor="#E5E5E5" />
            </radialGradient>
            <radialGradient id="lz-mouth" cx="50%" cy="35%" r="70%">
              <stop offset="0%" stopColor="#82C0AB" />
              <stop offset="100%" stopColor="#2F6354" />
            </radialGradient>
            <radialGradient id="lz-ground">
              <stop offset="0%" stopColor="#000000" stopOpacity=".34" />
              <stop offset="100%" stopColor="#000000" stopOpacity="0" />
            </radialGradient>
          </defs>

          {/* ── floating sparkles ── */}
          <Sparkle x={24} y={46} r={8.5} fill="#F5F5F5" line="#3C7F6B" delay={0} dur={5.2} />
          <Sparkle x={176} y={26} r={7} fill="#B5DECE" line="#3C7F6B" delay={0.9} dur={4.6} />
          <Sparkle x={26} y={140} r={6} fill="#E5E5E5" line="#2F6354" delay={1.7} dur={5.8} />

          {/* ── ground shadow ── */}
          <g transform="translate(88 154.5)">
            <g className="lz-shadow">
              <ellipse rx="60" ry="6.5" fill="url(#lz-ground)" />
            </g>
          </g>

          <g className="lz-root">
            {/* tail (behind everything) */}
            <g transform="translate(108 120)">
              <g className="lz-sway">
                <g transform="translate(6 0)">
                  <TailChain />
                </g>
              </g>
            </g>

            {/* far hind leg */}
            <g transform="translate(108 120)">
              <HindLeg far />
            </g>

            {/* torso + arms + head: rotates up around the hip */}
            <g transform="translate(108 120)">
              <g className="lz-torso">
                <g transform="translate(-40 3)">
                  <g className="lz-sh-f">
                    <Arm side="f" />
                  </g>
                </g>

                <path d={TORSO} fill="url(#lz-skin)" />
                <path
                  d="M8 -11.7 C0 -13 -14 -11.2 -28 -11.2 C-38 -11.2 -44 -17 -52 -14.5"
                  fill="none"
                  stroke="#E5E5E5"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  opacity=".55"
                />

                <g transform="translate(-47 2)">
                  <g className="lz-sh-n">
                    <Arm side="n" />
                  </g>
                </g>

                {/* head: counter-rotates so it stays upright while the body rises */}
                <g transform="translate(-62 -14)">
                  <g className="lz-head">
                    <g className="lz-bob">
                      <g transform="scale(.92)">
                        <ellipse cx="0" cy="9" rx="11" ry="9.5" fill="url(#lz-neck)" />
                        <g className="lz-jaw">
                          <path d={JAW} fill="url(#lz-jaw)" />
                          <path d={MOUTH} fill="url(#lz-mouth)" />
                          <ellipse cx="0" cy="-4.5" rx="9" ry="3.8" fill="#B5DECE" />
                        </g>
                        <path d={SKULL} fill="url(#lz-head)" />
                        <path d={LIP} fill="none" stroke={DEEP} strokeWidth="1.5" strokeLinecap="round" />
                        <ellipse
                          cx="-12"
                          cy="-16"
                          rx="6"
                          ry="3"
                          fill="#FFFFFF"
                          opacity=".16"
                          transform="rotate(-20 -12 -16)"
                        />
                        <Eye x={-13} />
                        <Eye x={13} />
                        <circle cx="-4.2" cy="-19" r=".95" fill={DEEP} />
                        <circle cx="4.2" cy="-19" r=".95" fill={DEEP} />
                      </g>
                    </g>
                  </g>
                </g>
              </g>
            </g>

            {/* near hind leg */}
            <g transform="translate(108 120)">
              <HindLeg />
            </g>
          </g>
        </svg>
      </Link>
  );
}