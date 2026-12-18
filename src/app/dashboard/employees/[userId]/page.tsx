'use client';

import { useMemo, useState } from 'react';
import { useUserAuth } from '@/context/auth-provider';
import { useDoc } from '@/firebase';
import { doc } from 'firebase/firestore';
import { useParams, useRouter } from 'next/navigation';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
  Mail,
  Phone,
  ArrowLeft,
  User,
  Briefcase,
  ShieldCheck,
  Calendar,
  Pencil,
  Copy,
  Check,
  CheckCircle2,
  Building2,
} from 'lucide-react';
import { useFirebase, useMemoFirebase } from '@/firebase/provider';
import { toDateSafe } from '@/lib/utils';
import { format } from 'date-fns';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { GRANULAR_PERMISSIONS, hasAccess } from '@/lib/permissions';
import { InviteUserDialog } from '@/components/dashboard/invite-user-dialog';
import { useToast } from '@/hooks/use-toast';

export default function EmployeeDetailPage() {
  const { firestore } = useFirebase();
  const { userProfile } = useUserAuth();
  const params = useParams();
  const router = useRouter();
  const { toast } = useToast();
  const { userId } = params;

  const [isEditOpen, setIsEditOpen] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  const companyId = userProfile?.companyId || userProfile?.uid;

  const userRef = useMemoFirebase(() => {
    if (!firestore || !companyId || !userId) return null;
    return doc(firestore, 'companies', companyId, 'users', userId as string);
  }, [firestore, companyId, userId]);

  const { data: rawUser, isLoading: isUserLoading, refetch } = useDoc<any>(userRef);

  const employee = useMemo(() => {
    if (!rawUser) return null;

    // Privacy Check: Non-admins can only view their own profile
    if (!hasAccess(userProfile, 'manage:employees') && userId !== userProfile?.uid) {
      return null;
    }

    const processed = { ...rawUser };
    processed.createdAt = toDateSafe(processed.createdAt);
    return processed;
  }, [rawUser, userProfile, userId]);

  const handleCopy = async (label: string, val?: string) => {
    if (!val) return;
    try {
      await navigator.clipboard.writeText(val);
      setCopiedField(label);
      setTimeout(() => setCopiedField(null), 1500);
      toast({ title: `${label} Copied`, description: val });
    } catch {
      // ignore clipboard errors
    }
  };

  if (isUserLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-36 rounded-full" />
        <div className="grid lg:grid-cols-12 gap-5">
          <Skeleton className="lg:col-span-4 h-72 rounded-2xl" />
          <div className="lg:col-span-8 space-y-5">
            <Skeleton className="h-44 rounded-2xl" />
            <Skeleton className="h-52 rounded-2xl" />
          </div>
        </div>
      </div>
    );
  }

  if (!employee) {
    return (
      <Card className="max-w-md mx-auto mt-10 rounded-2xl border-border text-center p-6">
        <CardHeader className="pb-2">
          <CardTitle className="text-lg">Employee Not Found</CardTitle>
          <CardDescription className="text-xs">
            The requested employee record could not be found or you do not have access.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button
            size="sm"
            variant="outline"
            onClick={() => router.push('/dashboard/settings/users')}
            className="h-8 text-xs rounded-full"
          >
            <ArrowLeft className="mr-1.5 h-3.5 w-3.5" />
            Back to Employees
          </Button>
        </CardContent>
      </Card>
    );
  }

  const canManage = hasAccess(userProfile, 'manage:employees');
  const isAdminRole = employee.role === 'admin' || employee.designation === 'Owner';
  const assignedPermissions = isAdminRole
    ? GRANULAR_PERMISSIONS
    : GRANULAR_PERMISSIONS.filter((p) => (employee.permissions || []).includes(p.id));

  return (
    <div className="space-y-5 max-w-6xl">
      {/* Top Action Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Button
            variant="outline"
            size="sm"
            onClick={() => router.push('/dashboard/settings/users')}
            className="h-8 text-xs rounded-full"
          >
            <ArrowLeft className="mr-1.5 h-3.5 w-3.5" />
            Back to Employees
          </Button>
          <Badge variant="outline" className="text-[11px] capitalize">
            {employee.role || 'employee'}
          </Badge>
          <Badge
            variant={employee.status === 'active' ? 'success' : 'secondary'}
            className="text-[11px] capitalize"
          >
            {employee.status || 'active'}
          </Badge>
        </div>

        {canManage && (
          <Button
            size="sm"
            onClick={() => setIsEditOpen(true)}
            className="h-8 text-xs rounded-full self-start sm:self-auto"
          >
            <Pencil className="mr-1.5 h-3.5 w-3.5" />
            Edit Profile &amp; Permissions
          </Button>
        )}
      </div>

      {/* Bento Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left Identity Card */}
        <Card className="lg:col-span-4 rounded-2xl border-border bg-card shadow-sm overflow-hidden">
          <div className="h-16 bg-gradient-to-r from-primary/15 via-primary/10 to-transparent" />
          <CardHeader className="flex flex-col items-center text-center -mt-10 pb-4">
            <Avatar className="h-20 w-20 border-4 border-card shadow-md">
              <AvatarImage src={employee.avatarUrl || ''} alt={employee.name} />
              <AvatarFallback className="text-xl font-bold bg-primary/10 text-primary">
                {employee.name?.charAt(0)?.toUpperCase() || 'E'}
              </AvatarFallback>
            </Avatar>
            <div className="mt-2 space-y-0.5">
              <CardTitle className="text-lg font-bold">{employee.name}</CardTitle>
              <CardDescription className="text-xs">
                {employee.designation || employee.position || 'Team Member'}
              </CardDescription>
            </div>
          </CardHeader>

          <CardContent className="space-y-3 pt-0 text-xs">
            <div className="rounded-xl border border-border/70 bg-muted/30 p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Mail className="h-3.5 w-3.5 text-primary shrink-0" />
                  <a href={`mailto:${employee.email}`} className="truncate hover:underline font-medium">
                    {employee.email}
                  </a>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopy('Email', employee.email)}
                  className="text-muted-foreground hover:text-foreground shrink-0"
                  aria-label="Copy email"
                >
                  {copiedField === 'Email' ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                </button>
              </div>

              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Phone className="h-3.5 w-3.5 text-primary shrink-0" />
                  <span className="truncate">{employee.phone || 'Not provided'}</span>
                </div>
                {employee.phone && (
                  <button
                    type="button"
                    onClick={() => handleCopy('Phone', employee.phone)}
                    className="text-muted-foreground hover:text-foreground shrink-0"
                    aria-label="Copy phone"
                  >
                    {copiedField === 'Phone' ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                  </button>
                )}
              </div>

              {employee.createdAt && (
                <div className="flex items-center gap-2 text-muted-foreground pt-1 border-t border-border/60">
                  <Calendar className="h-3.5 w-3.5 shrink-0" />
                  <span>Joined {format(employee.createdAt, 'MMM dd, yyyy')}</span>
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Right Details & Permissions Stack */}
        <div className="lg:col-span-8 space-y-5">
          <Card className="rounded-2xl border-border bg-card shadow-sm">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-semibold">Workspace Profile</CardTitle>
              <CardDescription className="text-xs">
                Role, designation, and workspace membership metadata.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl border border-border/70 bg-muted/20 p-3 flex items-center gap-3">
                <div className="h-8 w-8 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                  <User className="h-4 w-4 text-primary" />
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] text-muted-foreground">Full Name</p>
                  <p className="font-semibold truncate">{employee.name}</p>
                </div>
              </div>

              <div className="rounded-xl border border-border/70 bg-muted/20 p-3 flex items-center gap-3">
                <div className="h-8 w-8 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                  <Briefcase className="h-4 w-4 text-primary" />
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] text-muted-foreground">Position / Title</p>
                  <p className="font-semibold truncate">{employee.position || '—'}</p>
                </div>
              </div>

              <div className="rounded-xl border border-border/70 bg-muted/20 p-3 flex items-center gap-3">
                <div className="h-8 w-8 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                  <Building2 className="h-4 w-4 text-primary" />
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] text-muted-foreground">Designation</p>
                  <p className="font-semibold truncate">{employee.designation || '—'}</p>
                </div>
              </div>

              <div className="rounded-xl border border-border/70 bg-muted/20 p-3 flex items-center gap-3">
                <div className="h-8 w-8 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                  <ShieldCheck className="h-4 w-4 text-primary" />
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] text-muted-foreground">Workspace Role</p>
                  <p className="font-semibold capitalize">{employee.role || 'employee'}</p>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Granular Permissions Bento Card */}
          <Card className="rounded-2xl border-border bg-card shadow-sm">
            <CardHeader className="pb-3 flex flex-row items-center justify-between gap-2">
              <div>
                <CardTitle className="text-sm font-semibold flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-primary" />
                  Assigned Workspace Permissions
                </CardTitle>
                <CardDescription className="text-xs mt-0.5">
                  {isAdminRole
                    ? 'Administrator access grants full permissions across the workspace.'
                    : `${assignedPermissions.length} active capability permissions assigned.`}
                </CardDescription>
              </div>
              <Badge variant="secondary" className="text-[11px] shrink-0">
                {assignedPermissions.length} / {GRANULAR_PERMISSIONS.length}
              </Badge>
            </CardHeader>
            <CardContent>
              {assignedPermissions.length === 0 ? (
                <p className="text-xs text-muted-foreground">No granular permissions assigned.</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {assignedPermissions.map((perm) => (
                    <div
                      key={perm.id}
                      className="rounded-xl border border-border/60 bg-muted/20 px-3 py-2 flex items-start gap-2"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 mt-0.5 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-xs font-medium leading-tight">{perm.label}</p>
                        <p className="text-[10px] text-muted-foreground leading-snug mt-0.5">
                          {perm.description}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {canManage && (
        <InviteUserDialog
          open={isEditOpen}
          onOpenChange={setIsEditOpen}
          user={employee}
          onUserInvited={() => refetch()}
        />
      )}
    </div>
  );
}
