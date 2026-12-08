'use client';

import Link from "next/link";
import { usePathname, useSearchParams, useRouter } from "next/navigation";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { FileText, Users, FileQuestion, FilePlus, Home, Tag, Shield, AreaChart, Settings } from "lucide-react";
import { useUserAuth } from "@/context/auth-provider";
import { useFirebase, useMemoFirebase } from "@/firebase";
import { doc } from "firebase/firestore";
import { useDoc } from "@/firebase/firestore/use-doc";
import { motion, AnimatePresence } from 'framer-motion';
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
    { href: "/dashboard?tab=users", tab: "users", label: "Employees", icon: Users, permission: 'view:employees' },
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
    const { userProfile } = useUserAuth();
    const { t } = useLanguage();

    const { firestore } = useFirebase();

    const companyRef = useMemoFirebase(() => {
        const effectiveCompanyId = userProfile?.companyId || userProfile?.uid;
        if (!firestore || !effectiveCompanyId) return null;
        return doc(firestore, 'companies', effectiveCompanyId);
    }, [firestore, userProfile?.companyId, userProfile?.uid]);

    const { data: company } = useDoc(companyRef);

    const handleNavClick = (tab: string, href: string) => {
        if (href.startsWith('/dashboard?')) {
            router.push(href, { scroll: false });
        } else {
            router.push(href);
        }
        onNavigate?.();
    };

    const linkVariants = {
        open: { opacity: 1, x: 0 },
        closed: { opacity: 0, x: -8 },
    };

    const renderNavSection = (title: string, items: typeof workspaceNavItems) => {
        const visibleItems = items.filter(item => hasAccess(userProfile, item.permission));
        if (visibleItems.length === 0) return null;

        return (
            <div>
                <AnimatePresence>
                    {isSidebarOpen && (
                        <motion.h2
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            className="mb-1.5 px-2.5 text-[10px] uppercase tracking-widest font-semibold text-muted-foreground/60"
                        >
                            {title}
                        </motion.h2>
                    )}
                </AnimatePresence>
                <div className="space-y-0.5">
                    {visibleItems.map((item) => {
                        const isActive = pathname === '/dashboard'
                            ? activeTab === item.tab
                            : pathname === item.href || (item.href === '/dashboard/settings' && pathname.startsWith('/dashboard/settings'));
                        return (
                            <Button
                                key={item.href}
                                onClick={() => handleNavClick(item.tab, item.href)}
                                variant="ghost"
                                className={cn(
                                    "w-full justify-start relative overflow-hidden transition-all duration-150 group",
                                    "h-8 px-2.5 rounded-lg text-muted-foreground hover:bg-primary/8 hover:text-foreground",
                                    isActive && "bg-primary/12 text-primary font-semibold ring-1 ring-primary/20 hover:bg-primary/15 hover:text-primary",
                                    !isSidebarOpen && "justify-center px-0 h-8 w-8 mx-auto"
                                )}
                                title={!isSidebarOpen ? t(`sidebar.${item.tab}`) : undefined}
                            >
                                {isActive && (
                                    <motion.div
                                        layoutId="activeTab"
                                        className="absolute left-0 top-1.5 bottom-1.5 w-[3px] bg-primary rounded-r-full"
                                        initial={{ opacity: 0 }}
                                        animate={{ opacity: 1 }}
                                        exit={{ opacity: 0 }}
                                    />
                                )}
                                <div className="flex items-center w-full z-10 min-w-0">
                                    <item.icon className={cn(
                                        "h-4 w-4 shrink-0 transition-colors",
                                        isSidebarOpen ? "mr-2.5" : "mx-auto",
                                        isActive ? "text-primary" : "text-muted-foreground group-hover:text-foreground"
                                    )} />
                                    <AnimatePresence>
                                        {isSidebarOpen && (
                                            <motion.span
                                                variants={linkVariants}
                                                initial="closed"
                                                animate="open"
                                                exit="closed"
                                                className="text-[13px] truncate"
                                            >
                                                {t(`sidebar.${item.tab}`)}
                                            </motion.span>
                                        )}
                                    </AnimatePresence>
                                </div>
                            </Button>
                        );
                    })}
                </div>
            </div>
        );
    };

    return (
        <div className={cn(
            "flex flex-col h-full bg-background border-r border-border/70 pb-3 transition-all duration-300",
            !isSidebarOpen && "items-center"
        )}>
            {/* Compact Company Branding Section aligned with h-12 top navbar */}
            <div className={cn("flex items-center h-12 px-3.5 pr-10 lg:pr-3.5 border-b border-border/60 shrink-0", !isSidebarOpen && "justify-center px-2 pr-2")}>
                {company ? (
                    <>
                        <Avatar className={cn("h-7 w-7 ring-1 ring-primary/25 transition-all shrink-0", isSidebarOpen && "mr-2.5")}>
                            <AvatarImage src={company.logoUrl} alt={company.name} />
                            <AvatarFallback className="bg-primary/15 text-primary text-[11px] font-bold">{company.name?.substring(0, 2).toUpperCase() || "CO"}</AvatarFallback>
                        </Avatar>
                        <AnimatePresence>
                            {isSidebarOpen && (
                                <motion.div
                                    initial={{ opacity: 0, width: 0 }}
                                    animate={{ opacity: 1, width: 'auto' }}
                                    exit={{ opacity: 0, width: 0 }}
                                    className="overflow-hidden whitespace-nowrap min-w-0"
                                >
                                    <h3 className="text-xs font-bold truncate text-foreground leading-tight">{company.name}</h3>
                                    <p className="text-[10px] text-muted-foreground font-medium leading-tight">Workspace</p>
                                </motion.div>
                            )}
                        </AnimatePresence>
                    </>
                ) : (
                    <>
                        <div className={cn("h-7 w-7 rounded-lg bg-gradient-to-br from-primary to-violet-600 flex items-center justify-center text-primary-foreground text-xs font-bold shadow-sm shadow-primary/20 shrink-0", isSidebarOpen && "mr-2.5")}>
                            IC
                        </div>
                        <AnimatePresence>
                            {isSidebarOpen && (
                                <motion.span
                                    initial={{ opacity: 0 }}
                                    animate={{ opacity: 1 }}
                                    exit={{ opacity: 0 }}
                                    className="font-bold text-sm tracking-tight text-foreground truncate"
                                >
                                    InvoiceCraft
                                </motion.span>
                            )}
                        </AnimatePresence>
                    </>
                )}
            </div>

            <ScrollArea className="flex-1 py-3">
                <div className="space-y-4 px-2">
                    {renderNavSection("Workspace", workspaceNavItems)}
                    {renderNavSection("Management", managementNavItems)}
                </div>
            </ScrollArea>
        </div>
    );
}
