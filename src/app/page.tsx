'use client';

import Link from 'next/link';
import { Button } from '@/components/ui/button';
import Image from 'next/image';
import {
  ArrowRight,
  XCircle,
  Clock,
  AlertCircle,
  CheckCircle,
  Search,
  FileClock,
} from 'lucide-react';
import React from 'react';
import dynamic from 'next/dynamic';
import { Badge } from '@/components/ui/badge';
import { FEATURES, TOOLS } from '@/lib/features';

const TemplateShowcase = dynamic(
  () => import('@/components/templates/stacked-carousel').then((mod) => mod.TemplateShowcase),
  {
    ssr: false,
    loading: () => (
      <div className="h-[500px] w-full flex items-center justify-center">
        <div className="w-[280px] md:w-[320px] aspect-[210/297] rounded-xl bg-white/5 border border-white/10" />
      </div>
    ),
  }
);

const TestimonialsSection = dynamic(
  () => import('@/components/home/testimonials-section').then((mod) => mod.TestimonialsSection),
  { ssr: false }
);

const AIChatbot = dynamic(
  () => import('@/components/ai-chatbot').then((mod) => mod.AIChatbot),
  { ssr: false }
);

const problems = [
  { text: 'Manual, repetitive invoicing takes hours', icon: <Clock className="h-5 w-5 text-destructive" /> },
  { text: 'Inconsistent and unprofessional document branding', icon: <AlertCircle className="h-5 w-5 text-destructive" /> },
  { text: 'No central place to track document history', icon: <Search className="h-5 w-5 text-destructive" /> },
  { text: 'Client confusion from unclear line items', icon: <XCircle className="h-5 w-5 text-destructive" /> },
];

const solutions = [
  { text: 'Automated creation with reusable templates', icon: <CheckCircle className="h-5 w-5 text-primary" /> },
  { text: 'Deep customization for professional branding', icon: <CheckCircle className="h-5 w-5 text-primary" /> },
  { text: 'A full, versioned audit trail for every document', icon: <FileClock className="h-5 w-5 text-primary" /> },
  { text: 'Clear, itemized billing for faster payments', icon: <CheckCircle className="h-5 w-5 text-primary" /> },
];

export default function HomePage() {
  const heroImageSrc = '/home/invocie.png';

  return (
    <div className="flex flex-col min-h-dvh">
      <main className="flex-1">
        {/* Hero Section — Zero heavy blur/infinite loops for instant 60fps paint */}
        <section className="relative w-full py-20 overflow-hidden md:py-28 lg:py-36">
          {/* Lightweight static radial glow (replaces GPU-heavy animated blur-[150px]) */}
          <div
            aria-hidden="true"
            className="absolute inset-0 z-0 pointer-events-none"
            style={{
              background:
                'radial-gradient(600px circle at 12% 15%, hsl(var(--primary) / 0.16), transparent 65%), radial-gradient(680px circle at 88% 85%, rgba(59, 130, 246, 0.08), transparent 65%)',
            }}
          />

          <div className="container px-4 mx-auto md:px-6 relative z-10">
            <div className="grid gap-14 lg:grid-cols-2 lg:gap-20 items-center">
              <div className="max-w-2xl text-center lg:text-left mx-auto lg:mx-0">
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-primary/10 border border-primary/20 mb-6 cursor-default">
                  <span className="h-2 w-2 rounded-full bg-primary" />
                  <span className="text-xs font-bold tracking-wider uppercase text-primary">
                    New: v2.0 AI-Powered Billing
                  </span>
                </div>

                <h1 className="text-4xl font-extrabold tracking-tight md:text-6xl lg:text-7xl font-headline leading-[1.1]">
                  Master Your <br />
                  <span className="text-transparent bg-clip-text bg-gradient-to-r from-primary via-blue-500 to-primary">
                    Business Workflow
                  </span>
                </h1>

                <p className="mt-7 text-lg text-muted-foreground md:text-xl max-w-lg leading-relaxed mx-auto lg:mx-0">
                  The professional toolkit for US freelancers and agencies.
                  Automate billing, command respect, and get paid faster than ever before.
                </p>

                <div className="flex flex-col items-center justify-center gap-4 mt-9 sm:flex-row lg:justify-start">
                  <Button
                    asChild
                    size="lg"
                    className="h-14 px-8 text-base rounded-full shadow-xl shadow-primary/20 hover:scale-[1.03] transition-transform duration-200"
                  >
                    <Link href="/dashboard" className="flex items-center gap-2">
                      Get Started Free <ArrowRight className="h-4 w-4" />
                    </Link>
                  </Button>
                  <Button
                    asChild
                    size="lg"
                    variant="outline"
                    className="h-14 px-8 text-base rounded-full border-2 hover:bg-secondary/50 transition-colors"
                  >
                    <Link href="/templates">Explore Templates</Link>
                  </Button>
                </div>

                <div className="mt-10 flex items-center justify-center lg:justify-start gap-8 opacity-75">
                  <div className="flex flex-col items-center lg:items-start">
                    <span className="text-2xl font-bold font-headline">2k+</span>
                    <span className="text-[10px] uppercase tracking-widest font-bold text-muted-foreground">
                      Active Users
                    </span>
                  </div>
                  <div className="h-8 w-px bg-border/60" />
                  <div className="flex flex-col items-center lg:items-start">
                    <span className="text-2xl font-bold font-headline">10k+</span>
                    <span className="text-[10px] uppercase tracking-widest font-bold text-muted-foreground">
                      Invoices Sent
                    </span>
                  </div>
                </div>
              </div>

              <div className="relative lg:block">
                <div className="relative group">
                  <div className="relative z-10 w-full h-[380px] md:h-[480px] lg:h-[560px] rounded-3xl overflow-hidden border border-border/60 shadow-2xl bg-card">
                    <Image
                      src={heroImageSrc}
                      alt="InvoiceCraft Professional Dashboard"
                      fill
                      priority
                      quality={80}
                      className="object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                      sizes="(max-width: 1024px) 100vw, 50vw"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-background/15 via-transparent to-transparent pointer-events-none" />
                  </div>
                </div>

                {/* Floating Performance Badge (static, crisp, zero backdrop-blur lag) */}
                <div className="absolute -bottom-5 -left-3 md:left-10 bg-card border border-border p-4 rounded-2xl shadow-xl z-20 flex items-center gap-3.5">
                  <div className="h-10 w-10 rounded-full bg-green-500/15 flex items-center justify-center">
                    <CheckCircle className="h-6 w-6 text-green-500" />
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground font-medium">Auto-Calculations</p>
                    <p className="text-sm font-bold">100% Accuracy</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Tools Grid */}
        <section className="py-20 md:py-28 bg-primary/5 rounded-[2.5rem] mx-4 md:mx-8 border border-primary/15 relative overflow-hidden">
          <div className="container px-4 mx-auto md:px-6 relative z-10">
            <div className="text-center max-w-2xl mx-auto mb-14">
              <h2 className="text-3xl md:text-5xl font-extrabold font-headline leading-tight">
                Everything You Need <br /> To <span className="text-primary">Scale Faster</span>
              </h2>
              <p className="mt-5 text-muted-foreground text-lg italic">
                &ldquo;The essential toolkit for modern contractors, freelancers, and growing American agencies.&rdquo;
              </p>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-6 md:gap-8">
              {TOOLS.map((tool) => (
                <Link href={tool.href} key={tool.href} className="group">
                  <div className="bg-card shadow-sm hover:shadow-lg hover:-translate-y-1.5 transition-all duration-200 rounded-3xl p-6 md:p-8 flex flex-col items-center text-center gap-5 h-full border border-border/70 group-hover:border-primary/40">
                    <div className="p-4 bg-primary/10 rounded-2xl group-hover:bg-primary/15 transition-colors">
                      <tool.icon className="h-9 w-9 text-primary transition-transform duration-200 group-hover:scale-110" />
                    </div>
                    <div>
                      <p className="font-bold text-lg md:text-xl mb-2 group-hover:text-primary transition-colors">
                        {tool.label}
                      </p>
                      <p className="text-sm text-muted-foreground leading-relaxed">{tool.description}</p>
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </section>

        {/* Features Section */}
        <section className="py-20 md:py-28 text-foreground overflow-hidden">
          <div className="container px-4 mx-auto md:px-6">
            <div className="grid lg:grid-cols-2 gap-16 items-center">
              <div className="max-w-2xl px-2 lg:px-0">
                <Badge className="mb-6 bg-primary/10 text-primary border-primary/20 hover:bg-primary/20 px-4 py-1">
                  Enterprise Grade
                </Badge>
                <h2 className="text-4xl md:text-5xl lg:text-6xl font-extrabold font-headline leading-[1.1] mb-6">
                  Powerful Features <br />
                  <span className="text-muted-foreground/60">Simplified for You.</span>
                </h2>
                <p className="text-lg md:text-xl text-muted-foreground leading-relaxed mb-9">
                  InvoiceCraft is packed with intuitive features designed to save you time, make you look professional, and help you get paid faster.
                  Join thousands of US businesses streamlining their finances.
                </p>
                <div className="flex flex-wrap gap-6 items-center">
                  <Button asChild size="lg" className="h-14 px-8 rounded-full shadow-lg shadow-primary/20 group">
                    <Link href="/signup">
                      Start for Free <ArrowRight className="ml-2 h-5 w-5 group-hover:translate-x-1 transition-transform" />
                    </Link>
                  </Button>
                  <Link
                    href="/pricing"
                    className="text-sm font-bold border-b-2 border-primary/30 hover:border-primary transition-colors"
                  >
                    View Pricing Plans
                  </Link>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 relative">
                {FEATURES.map((feature, index) => (
                  <div
                    key={index}
                    className={`border p-7 transition-all duration-200 h-full flex flex-col rounded-3xl group cursor-default shadow-sm hover:shadow-lg hover:-translate-y-1 ${
                      feature.highlight
                        ? 'border-primary/35 bg-primary/5 ring-1 ring-primary/10'
                        : 'border-border/70 bg-card'
                    }`}
                  >
                    <div className="flex items-center gap-4 mb-4">
                      <div
                        className={`p-3 rounded-2xl transition-transform duration-200 group-hover:scale-105 ${
                          feature.highlight
                            ? 'bg-primary text-primary-foreground shadow-md shadow-primary/20'
                            : 'bg-muted text-foreground'
                        }`}
                      >
                        <feature.icon className="h-6 w-6" />
                      </div>
                      <h3 className="text-lg font-bold font-headline">{feature.title}</h3>
                    </div>
                    <p className="text-muted-foreground text-sm flex-1 leading-relaxed">{feature.description}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Old Way vs InvoiceCraft Way */}
        <section className="py-20 md:py-28 bg-[#0A0A0A] dark:bg-black rounded-[2.5rem] mx-4 md:mx-8 mb-20 relative overflow-hidden text-white">
          <div
            aria-hidden="true"
            className="absolute inset-0 pointer-events-none"
            style={{
              background:
                'radial-gradient(700px circle at 50% 50%, hsl(var(--primary) / 0.08), transparent 70%)',
            }}
          />

          <div className="container px-4 mx-auto md:px-6 relative z-10">
            <div className="text-center max-w-3xl mx-auto mb-16">
              <h2 className="text-3xl md:text-5xl font-extrabold font-headline text-white mb-5">
                Stop The Invoicing Headache.
              </h2>
              <p className="text-gray-400 text-lg">
                We&apos;ve identified the core hurdles and built the ultimate solution.
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 md:gap-10 max-w-6xl mx-auto">
              <div className="group h-full bg-white/[0.04] border-white/10 border p-8 md:p-10 rounded-[2rem] relative overflow-hidden">
                <div className="absolute top-0 right-0 p-8 opacity-10">
                  <Clock className="w-28 h-28" />
                </div>
                <h3 className="text-2xl md:text-3xl font-bold font-headline mb-7 text-white/50">The Old Way</h3>
                <ul className="space-y-5">
                  {problems.map((item, index) => (
                    <li key={index} className="flex items-center gap-4 text-gray-400">
                      <div className="h-2 w-2 rounded-full bg-destructive/60 shrink-0" />
                      <span>{item.text}</span>
                    </li>
                  ))}
                </ul>
                <div className="mt-10 border-t border-white/10 pt-6">
                  <p className="text-xs uppercase tracking-[0.2em] font-black text-gray-500">
                    Standard Business Process
                  </p>
                </div>
              </div>

              <div className="group h-full bg-primary/10 border-primary/30 border shadow-xl p-8 md:p-10 rounded-[2rem] relative overflow-hidden">
                <div className="absolute top-0 right-0 p-8 opacity-10">
                  <CheckCircle className="w-28 h-28" />
                </div>
                <h3 className="text-2xl md:text-3xl font-bold font-headline mb-7 text-primary">
                  The InvoiceCraft Way
                </h3>
                <ul className="space-y-5">
                  {solutions.map((item, index) => (
                    <li key={index} className="flex items-center gap-4 text-white">
                      <CheckCircle className="h-5 w-5 text-primary shrink-0" />
                      <span>{item.text}</span>
                    </li>
                  ))}
                </ul>
                <div className="mt-10 border-t border-white/10 pt-6">
                  <p className="text-xs uppercase tracking-[0.2em] font-black text-primary/70">
                    Optimized Workflow
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Template Showcase Section */}
        <section className="relative overflow-hidden py-20 md:py-28 bg-[#0A0A0A] text-white">
          <div
            aria-hidden="true"
            className="absolute inset-0 pointer-events-none"
            style={{
              background:
                'radial-gradient(520px circle at 25% 20%, hsl(var(--primary) / 0.14), transparent 65%), radial-gradient(520px circle at 75% 80%, rgba(59, 130, 246, 0.12), transparent 65%)',
            }}
          />

          <div className="container relative z-10 px-4 mx-auto md:px-6">
            <div className="grid lg:grid-cols-2 gap-14 items-center">
              <div className="max-w-xl">
                <Badge
                  variant="outline"
                  className="mb-6 px-4 py-1.5 text-sm font-medium border-primary/30 text-primary bg-primary/10"
                >
                  Professional Identity
                </Badge>

                <h2 className="text-4xl md:text-5xl lg:text-6xl font-bold font-headline leading-tight mb-6">
                  Craft Your <br />
                  <span className="text-transparent bg-clip-text bg-gradient-to-r from-white via-white to-gray-400">
                    Business Legacy.
                  </span>
                </h2>

                <p className="text-lg text-gray-400 leading-relaxed mb-8">
                  In the competitive US market, perception is reality. Stop settling for generic, uninspired invoices.
                  <strong className="text-white"> InvoiceCraft</strong> empowers you to build a cohesive brand identity with legally compliant,
                  designer-grade templates that command respect and ensure you get paid on time.
                </p>

                <div className="flex flex-col sm:flex-row gap-4">
                  <Button
                    size="lg"
                    asChild
                    className="h-14 px-8 text-base bg-white text-black hover:bg-gray-200 border-none transition-transform hover:scale-[1.03]"
                  >
                    <Link href="/templates">Explore Template Gallery</Link>
                  </Button>
                  <Button
                    size="lg"
                    asChild
                    variant="outline"
                    className="h-14 px-8 text-base border-white/20 text-white hover:bg-white/10 hover:text-white bg-transparent"
                  >
                    <Link href="/dashboard">Open Dashboard</Link>
                  </Button>
                </div>

                <div className="mt-10 flex flex-wrap items-center gap-6 text-sm text-gray-400">
                  <div className="flex items-center gap-2">
                    <CheckCircle className="h-4 w-4 text-primary" />
                    <span>US Tax Compliant</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <CheckCircle className="h-4 w-4 text-primary" />
                    <span>Mobile Optimized</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <CheckCircle className="h-4 w-4 text-primary" />
                    <span>PDF &amp; Web View</span>
                  </div>
                </div>
              </div>

              {/* Right Showcase */}
              <div className="relative">
                <div className="relative z-10 p-6 md:p-8 rounded-3xl border border-white/10 bg-white/[0.04] shadow-2xl">
                  <div className="absolute -top-5 -right-2 md:-right-5 bg-card text-foreground border border-border p-3.5 rounded-xl shadow-xl z-20">
                    <div className="flex items-center gap-2.5">
                      <div className="h-2.5 w-2.5 rounded-full bg-green-500" />
                      <span className="text-sm font-medium">Invoice #1024 Paid</span>
                    </div>
                  </div>

                  <TemplateShowcase />
                </div>
              </div>
            </div>
          </div>
        </section>

        <TestimonialsSection />

        <AIChatbot />
      </main>
    </div>
  );
}
