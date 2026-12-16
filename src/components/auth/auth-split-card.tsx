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
    <div className="relative w-full min-h-[480px] rounded-2xl border-2 border-primary/55 dark:border-primary/45 bg-white dark:bg-zinc-950 shadow-[0_24px_80px_-16px_hsl(var(--primary)/0.45),0_10px_30px_-10px_rgba(0,0,0,0.14)] overflow-hidden grid grid-cols-1 md:grid-cols-12">
      {/* Desktop Diagonal Angled Welcome Panel — Rich, High-Focus Brand Contrast */}
      <div
        className={cn(
          'relative hidden md:flex md:col-span-5 flex-col items-center justify-center p-8 text-center z-10',
          isWelcomeLeft ? 'md:order-1' : 'md:order-2'
        )}
      >
        {/* Solid Rich Diagonal Brand Fill */}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-br from-primary via-primary/90 to-primary/70 dark:from-primary/50 dark:via-primary/30 dark:to-zinc-900"
          style={{
            clipPath: isWelcomeLeft
              ? 'polygon(0 0, 84% 0, 100% 100%, 0 100%)'
              : 'polygon(16% 0, 100% 0, 100% 100%, 0 100%)',
          }}
        />
        {/* Subtle Radial Spotlight inside Welcome Panel */}
        <div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none"
          style={{
            clipPath: isWelcomeLeft
              ? 'polygon(0 0, 84% 0, 100% 100%, 0 100%)'
              : 'polygon(16% 0, 100% 0, 100% 100%, 0 100%)',
            background:
              'radial-gradient(circle at 50% 35%, rgba(255,255,255,0.28), transparent 65%)',
          }}
        />

        <div
          className={cn(
            'relative z-10 max-w-[240px] space-y-3.5',
            isWelcomeLeft ? 'pr-5' : 'pl-5'
          )}
        >
          <span className="inline-block px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-widest bg-background/25 dark:bg-white/10 text-primary-foreground dark:text-white backdrop-blur-sm border border-primary-foreground/15 dark:border-white/15">
            InvoiceCraft
          </span>
          <h2 className="text-2xl lg:text-3xl font-extrabold font-headline uppercase tracking-wide text-primary-foreground dark:text-white leading-tight drop-shadow-xs">
            {welcomeTitle}
          </h2>
          <div className="h-1 w-10 mx-auto rounded-full bg-primary-foreground/50 dark:bg-primary" />
          <p className="text-xs sm:text-sm font-medium text-primary-foreground/85 dark:text-zinc-200 leading-relaxed">
            {welcomeSubtitle}
          </p>
        </div>
      </div>

      {/* Mobile Focused Welcome Banner */}
      <div className="md:hidden px-6 pt-6 pb-4 text-center bg-gradient-to-br from-primary via-primary/90 to-primary/75 dark:from-primary/45 dark:via-primary/25 dark:to-zinc-900 border-b border-primary/30">
        <h2 className="text-xl font-extrabold font-headline uppercase tracking-wide text-primary-foreground dark:text-white">
          {welcomeTitle}
        </h2>
        <p className="text-xs font-medium text-primary-foreground/85 dark:text-zinc-200 mt-1">
          {welcomeSubtitle}
        </p>
      </div>

      {/* Form Panel */}
      <div
        className={cn(
          'relative z-10 md:col-span-7 flex flex-col justify-center px-6 sm:px-10 py-9 bg-white dark:bg-zinc-950',
          isWelcomeLeft ? 'md:order-2' : 'md:order-1'
        )}
      >
        <div className="text-center mb-6">
          <h1 className="text-2xl font-extrabold font-headline text-foreground tracking-tight">
            {formTitle}
          </h1>
          <div className="h-1 w-8 mx-auto mt-2 rounded-full bg-primary" />
        </div>
        {children}
      </div>
    </div>
  );
}
