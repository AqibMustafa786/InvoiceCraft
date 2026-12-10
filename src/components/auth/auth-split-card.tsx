'use client';

import React from 'react';
import { cn } from '@/lib/utils';

interface AuthSplitCardProps {
  welcomeSide: 'left' | 'right';
  welcomeTitle: string;
  welcomeSubtitle: string;
  formTitle: string;
  children: React.ReactNode;
}

export function AuthSplitCard({
  welcomeSide,
  welcomeTitle,
  welcomeSubtitle,
  formTitle,
  children,
}: AuthSplitCardProps) {
  const isWelcomeLeft = welcomeSide === 'left';

  return (
    <div className="relative w-full min-h-[470px] rounded-2xl border border-primary/30 bg-card/90 dark:bg-zinc-950/90 backdrop-blur-xl shadow-[0_20px_70px_-15px_hsl(var(--primary)/0.35)] overflow-hidden grid grid-cols-1 md:grid-cols-12">
      {/* Subtle Ambient Corner Glow inside Card */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background: isWelcomeLeft
            ? 'radial-gradient(circle at 15% 50%, hsl(var(--primary) / 0.18), transparent 55%)'
            : 'radial-gradient(circle at 85% 50%, hsl(var(--primary) / 0.18), transparent 55%)',
        }}
      />

      {/* Desktop Diagonal Angled Welcome Panel (Exact Reference Geometry!) */}
      <div
        className={cn(
          'relative hidden md:flex md:col-span-5 flex-col items-center justify-center p-8 text-center z-10',
          isWelcomeLeft ? 'md:order-1' : 'md:order-2'
        )}
      >
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-br from-primary/30 via-primary/15 to-primary/5 border-primary/20"
          style={{
            clipPath: isWelcomeLeft
              ? 'polygon(0 0, 84% 0, 100% 100%, 0 100%)'
              : 'polygon(16% 0, 100% 0, 100% 100%, 0 100%)',
          }}
        />
        <div
          className={cn(
            'relative z-10 max-w-[240px] space-y-3',
            isWelcomeLeft ? 'pr-4' : 'pl-4'
          )}
        >
          <h2 className="text-2xl lg:text-3xl font-extrabold font-headline uppercase tracking-wide text-foreground leading-tight">
            {welcomeTitle}
          </h2>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            {welcomeSubtitle}
          </p>
        </div>
      </div>

      {/* Mobile Compact Welcome Banner */}
      <div className="md:hidden px-6 pt-6 pb-3 text-center bg-gradient-to-b from-primary/15 to-transparent border-b border-border/50">
        <h2 className="text-xl font-extrabold font-headline uppercase tracking-wide text-foreground">
          {welcomeTitle}
        </h2>
        <p className="text-xs text-muted-foreground mt-1">{welcomeSubtitle}</p>
      </div>

      {/* Form Panel */}
      <div
        className={cn(
          'relative z-10 md:col-span-7 flex flex-col justify-center px-6 sm:px-10 py-8',
          isWelcomeLeft ? 'md:order-2' : 'md:order-1'
        )}
      >
        <h1 className="text-2xl font-bold font-headline text-center text-foreground mb-6 tracking-tight">
          {formTitle}
        </h1>
        {children}
      </div>
    </div>
  );
}
