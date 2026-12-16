'use client';

import Link from "next/link";
import { usePathname, useSearchParams, useRouter } from "next/navigation";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
    FileText,
    Users,
    FileQuestion,
    FilePlus,
    Home,
    Tag,
    Shield,
    AreaChart,
    Settings,
    Plus,
    ChevronRight,
    ArrowLeft,
    Briefcase,
} from "lucide-react";
import { useUserAuth } from "@/context/auth-provider";
import { useFirebase, useMemoFirebase } from "@/firebase";
import { doc } from "firebase/firestore";
import { useDoc } from "@/firebase/firestore/use-doc";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { hasAccess } from "@/lib/permissions";
import { useLanguage } from "@/context/language-context";

const workspaceNavItems = [
    { href: "/dashboard", tab: "dashboard", label: "Dashboard", icon: Home, permission: 'view:dashboard' },
    { href: "/dashboard?tab=invoices", tab: "invoices", label: "Invoices", icon: FileText, permission: 'view:invoices' },
    { href: "/dashboard?tab=estimates", tab: "estimates", label: "Estimates", icon: FileQuestion, permission: 'view:estimates' },
    { href: "/dashboard?tab=quotes", tab: "quotes", label: "Quotes", icon: FilePlus, permission: 'view:quotes' },
    { href: "/dashboard?tab=insurance", tab: "insurance", label: "Insurance", icon: Shield, permission: 'view:insurance' },
];

const managementNavItems = [
    { href: "/dashboard?tab=clients", tab: "clients", label: "Clients", icon: Users, permission: 'view:clients' },
    { href: "/dashboard?tab=users", tab: "users", label: "Employees", icon: Briefcase, permission: 'view:employees' },
    { href: "/dashboard/analytics", tab: "analytics", label: "Analytics", icon: AreaChart, permission: 'view:analytics' },
    { href: "/dashboard/tasks", tab: "tasks", label: "Tasks", icon: Tag, permission: 'view:dashboard' },
    { href: "/dashboard/settings", tab: "settings", label: "Settings", icon: Settings, permission: 'view:settings' },
];

interface SidebarNavProps {
    isSidebarOpen: boolean;
    onNavigate?: () => void;
}

export function SidebarNav({ isSidebarOpen, onNavigate }: SidebarNavProps) {
    const pathname = usePathname();
    const searchParams = useSearchParams();
    const router = useRouter();
    const activeTab = searchParams.get('tab') || 'dashboard';
    const { user, userProfile } = useUserAuth();
    const { t } = useLanguage();
    const { firestore } = useFirebase();

    const companyRef = useMemoFirebase(() => {
        const effectiveCompanyId = userProfile?.companyId || userProfile?.uid;
        if (!firestore || !effectiveCompanyId) return null;
        return doc(firestore, 'companies', effectiveCompanyId);
    }, [firestore, userProfile?.companyId, userProfile?.uid]);

    const { data: company } = useDoc(companyRef);

    const handleNavClick = (href: string) => {
        if (href.startsWith('/dashboard?')) {
            router.push(href, { scroll: false });
        } else {
            router.push(href);
        }
        onNavigate?.();
    };

    const companyName = (company as any)?.name || 'InvoiceCraft';
    const companyInitials = companyName
        .split(' ')
        .map((w: string) => w[0])
        .join('')
        .slice(0, 2)
        .toUpperCase();

    const userName = userProfile?.name || user?.displayName || 'Workspace User';
    const userEmail = userProfile?.email || user?.email || '';
    const userInitials = userName
        .split(' ')
        .map((w: string) => w[0])
        .join('')
        .slice(0, 2)
        .toUpperCase();

    const renderNavSection = (title: string, items: typeof workspaceNavItems) => {
        const visibleItems = items.filter((item) => hasAccess(userProfile, item.permission));
        if (visibleItems.length === 0) return null;

        return (
            <div className="space-y-1">
                {isSidebarOpen && (
                    <p className="px-3 pb-1 text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground/75">
                        {title}
                    </p>
                )}
                <div className="space-y-1">
                    {visibleItems.map((item) => {
                        const isActive =
                            pathname === '/dashboard'
                                ? activeTab === item.tab
                                : pathname === item.href ||
                                  (item.href === '/dashboard/settings' &&
                                      pathname.startsWith('/dashboard/settings')) ||
                                  (item.tab === 'clients' && pathname.startsWith('/dashboard/clients/'));

                        return (
                            <button
                                key={item.href}
                                type="button"
                                onClick={() => handleNavClick(item.href)}
                                className={cn(
                                    "w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-xl text-[13px] transition-all duration-150 group",
                                    isActive
                                        ? "bg-foreground text-background font-semibold shadow-sm"
                                        : "text-foreground/75 font-medium hover:bg-muted/80 hover:text-foreground"
                                )}
                            >
                                <span className="flex items-center gap-2.5 min-w-0">
                                    <span
                                        className={cn(
                                            "h-7 w-7 rounded-lg flex items-center justify-center shrink-0 transition-colors",
                                            isActive
                                                ? "bg-background/15 text-background"
                                                : "bg-muted/70 text-muted-foreground group-hover:bg-background group-hover:text-foreground"
                                        )}
                                    >
                                        <item.icon className="h-3.5 w-3.5" />
                                    </span>
                                    <span className="truncate">
                                        {t(`sidebar.${item.tab}`) || item.label}
                                    </span>
                                </span>
                                {isActive && (
                                    <ChevronRight className="h-3.5 w-3.5 shrink-0 opacity-75" />
                                )}
                            </button>
                        );
                    })}
                </div>
            </div>
        );
    };

    return (
        <div className="flex flex-col h-full bg-background text-foreground select-none">
            {/* Brand Header with Soft Theme Tint */}
            <div className="px-4 pt-4 pb-3.5 pr-12 border-b border-border/70 bg-gradient-to-br from-primary/20 via-primary/5 to-transparent shrink-0">
                <Link
                    href="/dashboard"
                    onClick={() => onNavigate?.()}
                    className="flex items-center gap-2.5 group"
                >
                    {(company as any)?.logoUrl ? (
                        <Avatar className="h-9 w-9 rounded-xl border border-border/70 shadow-sm">
                            <AvatarImage src={(company as any).logoUrl} alt={companyName} className="object-cover" />
                            <AvatarFallback className="rounded-xl bg-primary text-primary-foreground text-xs font-bold">
                                {companyInitials}
                            </AvatarFallback>
                        </Avatar>
                    ) : (
                        <div className="h-9 w-9 rounded-xl bg-primary text-primary-foreground flex items-center justify-center text-xs font-extrabold tracking-tight shadow-sm shadow-primary/30 shrink-0">
                            {companyInitials || 'IC'}
                        </div>
                    )}
                    <div className="min-w-0">
                        <p className="text-sm font-bold tracking-tight truncate leading-tight">
                            {companyName}
                        </p>
                        <p className="text-[11px] text-muted-foreground truncate mt-0.5">
                            Billing Workspace
                        </p>
                    </div>
                </Link>

                {/* Primary 1-Tap Create CTA */}
                <div className="mt-3.5 space-y-2">
                    <Button
                        type="button"
                        size="sm"
                        onClick={() => handleNavClick('/create-invoice')}
                        className="w-full h-9 rounded-full text-xs font-semibold bg-primary text-primary-foreground shadow-sm shadow-primary/25 hover:brightness-95 dark:hover:brightness-110 transition-all"
                    >
                        <Plus className="h-3.5 w-3.5 mr-1.5" />
                        New Invoice
                    </Button>
                    <div className="grid grid-cols-3 gap-1.5">
                        <button
                            type="button"
                            onClick={() => handleNavClick('/create-estimate')}
                            className="h-7 rounded-lg border border-border/80 bg-background/80 hover:bg-muted text-[11px] font-medium text-foreground/80 transition-colors"
                        >
                            + Estimate
                        </button>
                        <button
                            type="button"
                            onClick={() => handleNavClick('/create-quote')}
                            className="h-7 rounded-lg border border-border/80 bg-background/80 hover:bg-muted text-[11px] font-medium text-foreground/80 transition-colors"
                        >
                            + Quote
                        </button>
                        <button
                            type="button"
                            onClick={() => handleNavClick('/create-insurance')}
                            className="h-7 rounded-lg border border-border/80 bg-background/80 hover:bg-muted text-[11px] font-medium text-foreground/80 transition-colors"
                        >
                            + Insure
                        </button>
                    </div>
                </div>
            </div>

            {/* Scrollable Navigation Sections */}
            <ScrollArea className="flex-1 px-3 py-4">
                <div className="space-y-5">
                    {renderNavSection('Workspace', workspaceNavItems)}
                    {renderNavSection('Management', managementNavItems)}
                </div>
            </ScrollArea>

            {/* Anchored Bottom Profile & Quick Link Dock */}
            <div className="p-3 border-t border-border/70 bg-muted/25 space-y-2 shrink-0">
                <div className="flex items-center gap-2.5 p-2 rounded-2xl bg-card border border-border/80 shadow-xs">
                    <Avatar className="h-8 w-8 rounded-full border border-border shrink-0">
                        <AvatarImage src={user?.photoURL || undefined} alt={userName} />
                        <AvatarFallback className="bg-primary/15 text-foreground text-[11px] font-bold">
                            {userInitials}
                        </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold truncate leading-tight">{userName}</p>
                        <p className="text-[10px] text-muted-foreground truncate mt-0.5">{userEmail}</p>
                    </div>
                </div>

                <Link
                    href="/"
                    onClick={() => onNavigate?.()}
                    className="flex items-center justify-center gap-1.5 w-full h-8 rounded-xl text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted/80 transition-colors"
                >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    Back to Website
                </Link>
            </div>
        </div>
    );
}
