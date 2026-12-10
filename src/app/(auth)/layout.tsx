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

      {/* Glowing Circuit Trace Background (Exact Reference Style in Brand --primary Color) */}
      <svg
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 h-full w-full opacity-55 dark:opacity-70"
        viewBox="0 0 1440 900"
        fill="none"
        preserveAspectRatio="xMidYMid slice"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <filter id="nodeGlow" x="-100%" y="-100%" width="300%" height="300%">
            <feGaussianBlur stdDeviation="5" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Left Circuit Lines */}
        <path
          d="M 48 0 V 260 H 280 M 48 260 H 0"
          stroke="hsl(var(--primary))"
          strokeOpacity="0.45"
          strokeWidth="1.5"
        />
        <path
          d="M 48 900 V 610 H 280"
          stroke="hsl(var(--primary))"
          strokeOpacity="0.4"
          strokeWidth="1.5"
        />
        <path
          d="M 180 0 V 140 H 320"
          stroke="hsl(var(--primary))"
          strokeOpacity="0.2"
          strokeWidth="1"
        />

        {/* Right Circuit Lines */}
        <path
          d="M 1392 0 V 260 H 1160 M 1392 260 H 1440"
          stroke="hsl(var(--primary))"
          strokeOpacity="0.45"
          strokeWidth="1.5"
        />
        <path
          d="M 1392 900 V 580 H 1160"
          stroke="hsl(var(--primary))"
          strokeOpacity="0.4"
          strokeWidth="1.5"
        />
        <path
          d="M 1240 900 V 760 H 1100"
          stroke="hsl(var(--primary))"
          strokeOpacity="0.2"
          strokeWidth="1"
        />

        {/* Glowing Circuit Nodes */}
        <circle cx="48" cy="260" r="5" fill="hsl(var(--primary))" filter="url(#nodeGlow)" />
        <circle cx="48" cy="260" r="2.2" fill="#ffffff" />
        <circle cx="48" cy="610" r="4.5" stroke="hsl(var(--primary))" strokeWidth="1.5" fill="hsl(var(--background))" />
        <circle cx="265" cy="610" r="5" fill="hsl(var(--primary))" filter="url(#nodeGlow)" />

        <circle cx="1392" cy="260" r="4.5" stroke="hsl(var(--primary))" strokeWidth="1.5" fill="hsl(var(--background))" />
        <circle cx="1175" cy="260" r="5" fill="hsl(var(--primary))" filter="url(#nodeGlow)" />
        <circle cx="1175" cy="580" r="5" fill="hsl(var(--primary))" filter="url(#nodeGlow)" />
        <circle cx="1392" cy="580" r="4.5" stroke="hsl(var(--primary))" strokeWidth="1.5" fill="hsl(var(--background))" />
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
