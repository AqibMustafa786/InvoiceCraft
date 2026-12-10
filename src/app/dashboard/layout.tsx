'use client';

import { usePathname, useSearchParams, useRouter } from "next/navigation";
import { AIChatWidget } from "@/components/ai-chat-widget";
import { useState, useEffect, Suspense } from "react";
import { Button } from '@/components/ui/button';
import { useUserAuth } from "@/context/auth-provider";
import Link from 'next/link';
import {
  Menu,
  FilePlus2,
  FileText,
  FileQuestion,
  Shield,
  ChevronDown,
  Users,
  Settings,
  ArrowLeft,
} from 'lucide-react';
import { ModeToggle } from "@/components/mode-toggle";
import { UserProfileNav } from "@/components/dashboard/user-profile-nav";
import { SidebarNav } from "@/components/dashboard/sidebar-nav";
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { LanguageProvider, useLanguage } from "@/context/language-context";
import { hasAccess } from "@/lib/permissions";
import { cn } from "@/lib/utils";

const primaryTopNav = [
  { href: "/dashboard", tab: "dashboard", label: "Dashboard", permission: "view:dashboard" },
  { href: "/dashboard?tab=invoices", tab: "invoices", label: "Invoices", permission: "view:invoices" },
  { href: "/dashboard?tab=estimates", tab: "estimates", label: "Estimates", permission: "view:estimates" },
  { href: "/dashboard?tab=quotes", tab: "quotes", label: "Quotes", permission: "view:quotes" },
  { href: "/dashboard?tab=insurance", tab: "insurance", label: "Insurance", permission: "view:insurance" },
  { href: "/dashboard?tab=clients", tab: "clients", label: "Clients", permission: "view:clients" },
  { href: "/dashboard/analytics", tab: "analytics", label: "Analytics", permission: "view:analytics" },
  { href: "/dashboard/tasks", tab: "tasks", label: "Tasks", permission: "view:dashboard" },
];

function DashboardTopNav({ onOpenMobile }: { onOpenMobile: () => void }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  const activeTab = searchParams.get('tab') || 'dashboard';
  const { userProfile } = useUserAuth();
  const { t } = useLanguage();

  const isMoreActive =
    (pathname === '/dashboard' && activeTab === 'users') ||
    pathname.startsWith('/dashboard/settings');

  return (
    <header className="sticky top-0 z-30 w-full border-b border-border bg-background/95 backdrop-blur-xl supports-[backdrop-filter]:bg-background/85 shrink-0">
      <div className="h-14 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-3">
        {/* Left: Mobile menu + Brand */}
        <div className="flex items-center gap-2.5 shrink-0">
          <Button
            variant="ghost"
            size="icon"
            onClick={onOpenMobile}
            className="lg:hidden h-8 w-8 rounded-full hover:bg-muted"
          >
            <Menu className="h-4 w-4" />
            <span className="sr-only">Open navigation menu</span>
          </Button>

          <Link href="/dashboard" className="flex items-center gap-2.5 group">
            <div className="h-8 w-8 rounded-xl bg-primary text-primary-foreground flex items-center justify-center font-bold text-xs shadow-sm shadow-primary/25 transition-transform group-hover:scale-105">
              IC
            </div>
            <span className="font-bold text-base tracking-tight text-foreground">
              {userProfile?.companyName || 'InvoiceCraft'}
            </span>
          </Link>
        </div>

        {/* Center: Clean Horizontal Pill Navigation (Exact Reference Style) */}
        <nav className="hidden lg:flex items-center gap-0.5 xl:gap-1">
          {primaryTopNav
            .filter(item => hasAccess(userProfile, item.permission))
            .map((item) => {
              const isActive =
                pathname === '/dashboard'
                  ? activeTab === item.tab
                  : pathname === item.href;

              return (
                <button
                  key={item.href}
                  type="button"
                  onClick={() => {
                    if (item.href.startsWith('/dashboard?')) {
                      router.push(item.href, { scroll: false });
                    } else {
                      router.push(item.href);
                    }
                  }}
                  className={cn(
                    "px-3.5 py-1.5 rounded-full text-xs font-medium transition-all duration-200 whitespace-nowrap",
                    isActive
                      ? "bg-foreground text-background font-semibold shadow-sm"
                      : "text-muted-foreground hover:text-foreground hover:bg-muted/70"
                  )}
                >
                  {t(`sidebar.${item.tab}`) || item.label}
                </button>
              );
            })}

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className={cn(
                  "inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-medium transition-all duration-200 whitespace-nowrap",
                  isMoreActive
                    ? "bg-foreground text-background font-semibold shadow-sm"
                    : "text-muted-foreground hover:text-foreground hover:bg-muted/70"
                )}
              >
                More
                <ChevronDown className="h-3 w-3 opacity-70" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="center" className="w-44 rounded-xl">
              {hasAccess(userProfile, 'view:employees') && (
                <DropdownMenuItem onClick={() => router.push('/dashboard?tab=users', { scroll: false })} className="cursor-pointer text-xs">
                  <Users className="mr-2 h-3.5 w-3.5" /> Employees
                </DropdownMenuItem>
              )}
              {hasAccess(userProfile, 'view:settings') && (
                <DropdownMenuItem onClick={() => router.push('/dashboard/settings')} className="cursor-pointer text-xs">
                  <Settings className="mr-2 h-3.5 w-3.5" /> Settings
                </DropdownMenuItem>
              )}
              <DropdownMenuItem asChild className="cursor-pointer text-xs">
                <Link href="/">
                  <ArrowLeft className="mr-2 h-3.5 w-3.5" /> Back to Site
                </Link>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </nav>

        {/* Right: Pill Primary CTA + Circular Utility Icons + Avatar */}
        <div className="flex items-center gap-2 shrink-0">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                size="sm"
                className="rounded-full h-9 px-3.5 sm:px-4 text-xs font-semibold bg-primary text-primary-foreground shadow-sm shadow-primary/25 hover:opacity-90 transition-all"
              >
                <FilePlus2 className="h-3.5 w-3.5 sm:mr-1.5" />
                <span className="hidden sm:inline">Create Document</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48 rounded-xl">
              {hasAccess(userProfile, 'create:invoice') && (
                <DropdownMenuItem onClick={() => router.push('/create-invoice')} className="cursor-pointer text-xs">
                  <FileText className="mr-2 h-3.5 w-3.5 text-primary" /> New Invoice
                </DropdownMenuItem>
              )}
              {hasAccess(userProfile, 'create:estimate') && (
                <DropdownMenuItem onClick={() => router.push('/create-estimate')} className="cursor-pointer text-xs">
                  <FileQuestion className="mr-2 h-3.5 w-3.5 text-emerald-500" /> New Estimate
                </DropdownMenuItem>
              )}
              {hasAccess(userProfile, 'create:quote') && (
                <DropdownMenuItem onClick={() => router.push('/create-quote')} className="cursor-pointer text-xs">
                  <FileText className="mr-2 h-3.5 w-3.5 text-violet-500" /> New Quote
                </DropdownMenuItem>
              )}
              {hasAccess(userProfile, 'create:insurance') && (
                <DropdownMenuItem onClick={() => router.push('/create-insurance')} className="cursor-pointer text-xs">
                  <Shield className="mr-2 h-3.5 w-3.5 text-amber-500" /> New Insurance Doc
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>

          <div className="flex items-center gap-1.5">
            <ModeToggle />
            <UserProfileNav />
          </div>
        </div>
      </div>
    </header>
  );
}

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const { userProfile, isLoading } = useUserAuth();
  const router = useRouter();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  useEffect(() => {
    if (!isLoading && userProfile?.plan === 'Business' && !userProfile.companyId) {
      if (pathname !== '/dashboard/onboarding') {
        router.push('/dashboard/onboarding');
      }
    }
  }, [userProfile, isLoading, pathname, router]);

  // Don't apply this layout to nested client pages like /dashboard/clients/[clientId]
  if (pathname.startsWith('/dashboard/clients/')) {
    return <main>{children}</main>;
  }

  return (
    <LanguageProvider>
      <div className="min-h-screen w-full p-2 sm:p-4 lg:p-6 bg-gradient-to-br from-primary/25 via-primary/15 to-primary/25 dark:from-primary/20 dark:via-zinc-950 dark:to-primary/15 overflow-x-hidden">
        {/* Floating Rounded Dashboard Shell (All 4 Sides Rounded Like Reference!) */}
        <div className="w-full max-w-[1440px] mx-auto min-h-[calc(100vh-1rem)] sm:min-h-[calc(100vh-2rem)] lg:min-h-[calc(100vh-3rem)] rounded-[24px] sm:rounded-[28px] bg-background border border-border shadow-2xl overflow-hidden flex flex-col">
          <Suspense fallback={<div className="h-14 border-b border-border bg-background" />}>
            <DashboardTopNav onOpenMobile={() => setIsMobileMenuOpen(true)} />
          </Suspense>

          {/* Mobile & Tablet Slide-Over Drawer */}
          <Sheet open={isMobileMenuOpen} onOpenChange={setIsMobileMenuOpen}>
            <SheetContent side="left" className="p-0 z-[60] bg-white dark:bg-zinc-950 border-r border-border shadow-2xl w-[260px]">
              <SheetTitle className="sr-only">Navigation Menu</SheetTitle>
              <SheetDescription className="sr-only">Navigate between dashboard sections</SheetDescription>
              <div className="h-full w-full bg-white dark:bg-zinc-950">
                <Suspense fallback={null}>
                  <SidebarNav isSidebarOpen={true} onNavigate={() => setIsMobileMenuOpen(false)} />
                </Suspense>
              </div>
            </SheetContent>
          </Sheet>

          {/* Clean Bento Main Canvas */}
          <main className="flex-1 w-full px-4 sm:px-6 lg:px-8 py-5">
            {children}
          </main>
        </div>

        <AIChatWidget />
      </div>
    </LanguageProvider>
  );
}
