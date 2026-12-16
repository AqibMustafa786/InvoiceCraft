import Link from 'next/link';

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="relative min-h-screen w-full overflow-hidden bg-background text-foreground flex flex-col items-center justify-center p-4 sm:p-6">
      {/* Ambient Brand Primary Glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0"
        style={{
          background:
            'radial-gradient(circle at 18% 25%, hsl(var(--primary) / 0.22), transparent 45%), radial-gradient(circle at 82% 75%, hsl(var(--primary) / 0.18), transparent 45%)',
        }}
      />

      {/* Glowing Animated Circuit Trace Background (Light Flowing Along All 4 Corner Lines) */}
      <svg
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 h-full w-full opacity-80 dark:opacity-90"
        viewBox="0 0 1440 900"
        fill="none"
        preserveAspectRatio="xMidYMid slice"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <filter id="nodeGlow" x="-150%" y="-150%" width="400%" height="400%">
            <feGaussianBlur stdDeviation="5" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <filter id="beamGlow" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="3" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Base 4 Circuit Paths */}
        <path
          id="trace-tl"
          d="M 48 0 V 260 H 320"
          stroke="hsl(var(--primary))"
          strokeOpacity="0.35"
          strokeWidth="1.5"
        />
        <path
          id="trace-bl"
          d="M 48 900 V 610 H 320"
          stroke="hsl(var(--primary))"
          strokeOpacity="0.35"
          strokeWidth="1.5"
        />
        <path
          id="trace-tr"
          d="M 1392 0 V 260 H 1120"
          stroke="hsl(var(--primary))"
          strokeOpacity="0.35"
          strokeWidth="1.5"
        />
        <path
          id="trace-br"
          d="M 1392 900 V 610 H 1120"
          stroke="hsl(var(--primary))"
          strokeOpacity="0.35"
          strokeWidth="1.5"
        />

        {/* Subtle Secondary Branch Lines */}
        <path d="M 48 260 H 0" stroke="hsl(var(--primary))" strokeOpacity="0.25" strokeWidth="1.2" />
        <path d="M 1392 260 H 1440" stroke="hsl(var(--primary))" strokeOpacity="0.25" strokeWidth="1.2" />

        {/* Flowing Glowing Light Beams (Animated Along Each of the 4 Paths) */}
        <path
          d="M 48 0 V 260 H 320"
          stroke="hsl(var(--primary))"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeDasharray="75 560"
          filter="url(#beamGlow)"
        >
          <animate attributeName="stroke-dashoffset" from="635" to="0" dur="3.2s" repeatCount="indefinite" />
        </path>

        <path
          d="M 48 900 V 610 H 320"
          stroke="hsl(var(--primary))"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeDasharray="75 590"
          filter="url(#beamGlow)"
        >
          <animate attributeName="stroke-dashoffset" from="665" to="0" dur="3.8s" begin="0.7s" repeatCount="indefinite" />
        </path>

        <path
          d="M 1392 0 V 260 H 1120"
          stroke="hsl(var(--primary))"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeDasharray="75 560"
          filter="url(#beamGlow)"
        >
          <animate attributeName="stroke-dashoffset" from="635" to="0" dur="3.5s" begin="0.35s" repeatCount="indefinite" />
        </path>

        <path
          d="M 1392 900 V 610 H 1120"
          stroke="hsl(var(--primary))"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeDasharray="75 590"
          filter="url(#beamGlow)"
        >
          <animate attributeName="stroke-dashoffset" from="665" to="0" dur="4.1s" begin="1.1s" repeatCount="indefinite" />
        </path>

        {/* Moving Glowing Light Orbs Riding Along All 4 Paths */}
        <g filter="url(#nodeGlow)">
          <circle r="4.5" fill="hsl(var(--primary))">
            <animateMotion dur="3.2s" repeatCount="indefinite" path="M 48 0 V 260 H 320" />
          </circle>
          <circle r="2" fill="#ffffff">
            <animateMotion dur="3.2s" repeatCount="indefinite" path="M 48 0 V 260 H 320" />
          </circle>
        </g>

        <g filter="url(#nodeGlow)">
          <circle r="4.5" fill="hsl(var(--primary))">
            <animateMotion dur="3.8s" begin="0.7s" repeatCount="indefinite" path="M 48 900 V 610 H 320" />
          </circle>
          <circle r="2" fill="#ffffff">
            <animateMotion dur="3.8s" begin="0.7s" repeatCount="indefinite" path="M 48 900 V 610 H 320" />
          </circle>
        </g>

        <g filter="url(#nodeGlow)">
          <circle r="4.5" fill="hsl(var(--primary))">
            <animateMotion dur="3.5s" begin="0.35s" repeatCount="indefinite" path="M 1392 0 V 260 H 1120" />
          </circle>
          <circle r="2" fill="#ffffff">
            <animateMotion dur="3.5s" begin="0.35s" repeatCount="indefinite" path="M 1392 0 V 260 H 1120" />
          </circle>
        </g>

        <g filter="url(#nodeGlow)">
          <circle r="4.5" fill="hsl(var(--primary))">
            <animateMotion dur="4.1s" begin="1.1s" repeatCount="indefinite" path="M 1392 900 V 610 H 1120" />
          </circle>
          <circle r="2" fill="#ffffff">
            <animateMotion dur="4.1s" begin="1.1s" repeatCount="indefinite" path="M 1392 900 V 610 H 1120" />
          </circle>
        </g>

        {/* Corner Junction Nodes */}
        <circle cx="48" cy="260" r="4.5" stroke="hsl(var(--primary))" strokeWidth="1.5" fill="hsl(var(--background))" />
        <circle cx="48" cy="610" r="4.5" stroke="hsl(var(--primary))" strokeWidth="1.5" fill="hsl(var(--background))" />
        <circle cx="1392" cy="260" r="4.5" stroke="hsl(var(--primary))" strokeWidth="1.5" fill="hsl(var(--background))" />
        <circle cx="1392" cy="610" r="4.5" stroke="hsl(var(--primary))" strokeWidth="1.5" fill="hsl(var(--background))" />
      </svg>

      {/* Top Brand Home Link */}
      <div className="relative z-10 w-full max-w-[820px] mb-4 flex items-center justify-between">
        <Link href="/" className="inline-flex items-center gap-2.5 group">
          <div className="h-8 w-8 rounded-xl bg-primary text-primary-foreground flex items-center justify-center font-bold text-xs shadow-md shadow-primary/30 transition-transform group-hover:scale-105">
            IC
          </div>
          <span className="font-bold text-base tracking-tight text-foreground">
            InvoiceCraft
          </span>
        </Link>
        <Link
          href="/"
          className="text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
        >
          ← Back to Home
        </Link>
      </div>

      {/* Centered Split Auth Card Slot */}
      <main className="relative z-10 w-full max-w-[820px]">
        {children}
      </main>
    </div>
  );
}
