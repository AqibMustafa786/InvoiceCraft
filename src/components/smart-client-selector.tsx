'use client';

import React, { useMemo, useState } from 'react';
import type { Client, ClientInfo } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import { Building2, Check, ChevronsUpDown, Mail, Sparkles, User, X } from 'lucide-react';
import { cn } from '@/lib/utils';

interface SmartClientSelectorProps {
  clients: Client[] | null | undefined;
  clientMode: 'existing' | 'new';
  currentClient: ClientInfo;
  onSelectExistingClient: (client: Client) => void;
  onClearSelectedClient?: () => void;
}

/**
 * Mistake-proof Existing Client selector + New Client live duplicate-suggestion box.
 * Prioritizes unique Company Name + Email alongside Contact Name so clients with identical
 * personal names are never confused.
 */
export function SmartClientSelector({
  clients,
  clientMode,
  currentClient,
  onSelectExistingClient,
  onClearSelectedClient,
}: SmartClientSelectorProps) {
  const [open, setOpen] = useState(false);

  const safeClients = useMemo(() => clients || [], [clients]);

  // Detect duplicate personal names so we can visually emphasize Company Name & Email
  const duplicateNames = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of safeClients) {
      const key = (c.name || '').trim().toLowerCase();
      if (key) counts.set(key, (counts.get(key) || 0) + 1);
    }
    const dups = new Set<string>();
    counts.forEach((count, key) => {
      if (count > 1) dups.add(key);
    });
    return dups;
  }, [safeClients]);

  const selectedClient = useMemo(
    () => safeClients.find((c) => c.id === currentClient.clientId) || null,
    [safeClients, currentClient.clientId]
  );

  // Live suggestions when in "New Client" mode if user types a matching company, email, or name
  const liveMatches = useMemo(() => {
    if (clientMode !== 'new' || safeClients.length === 0) return [];
    const typedCompany = (currentClient.companyName || '').trim().toLowerCase();
    const typedEmail = (currentClient.email || '').trim().toLowerCase();
    const typedName = (currentClient.name || '').trim().toLowerCase();

    if (typedCompany.length < 2 && typedEmail.length < 3 && typedName.length < 2) {
      return [];
    }

    return safeClients
      .filter((c) => {
        const cComp = (c.companyName || '').toLowerCase();
        const cEmail = (c.email || '').toLowerCase();
        const cName = (c.name || '').toLowerCase();
        return (
          (typedCompany.length >= 2 && cComp && cComp.includes(typedCompany)) ||
          (typedEmail.length >= 3 && cEmail && cEmail.includes(typedEmail)) ||
          (typedName.length >= 2 && cName && cName.includes(typedName))
        );
      })
      .slice(0, 3);
  }, [clientMode, safeClients, currentClient.companyName, currentClient.email, currentClient.name]);

  if (clientMode === 'new') {
    if (liveMatches.length === 0) return null;

    return (
      <div className="rounded-xl border border-primary/40 bg-primary/5 p-3 space-y-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
          <Sparkles className="h-3.5 w-3.5 text-primary shrink-0" />
          <span>Existing client match found — click to auto-fill &amp; avoid duplicates</span>
        </div>
        <div className="space-y-1.5">
          {liveMatches.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => onSelectExistingClient(c)}
              className="w-full flex items-center justify-between gap-3 rounded-lg border border-border/80 bg-background px-3 py-2 text-left hover:border-primary/60 hover:bg-primary/5 transition-colors"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-xs font-bold text-foreground truncate">
                    {c.companyName || c.name}
                  </span>
                  {c.companyName && (
                    <span className="text-[11px] text-muted-foreground truncate">
                      · {c.name}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-muted-foreground truncate">
                  {[c.email, c.phone].filter(Boolean).join(' • ') || 'Saved client'}
                </p>
              </div>
              <span className="shrink-0 text-[11px] font-semibold px-2.5 py-1 rounded-full bg-primary text-primary-foreground">
                Use Client
              </span>
            </button>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-2.5 p-3.5 rounded-xl border border-border/80 bg-muted/25">
      <div className="flex items-center justify-between gap-2">
        <Label className="text-xs font-semibold">
          Select by Company, Email or Contact Name
        </Label>
        {selectedClient && onClearSelectedClient && (
          <button
            type="button"
            onClick={onClearSelectedClient}
            className="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground"
          >
            <X className="h-3 w-3" /> Clear
          </button>
        )}
      </div>

      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            role="combobox"
            aria-expanded={open}
            className="w-full justify-between h-9 text-xs font-normal bg-background"
          >
            <span className="truncate flex items-center gap-1.5">
              {selectedClient ? (
                <>
                  <Building2 className="h-3.5 w-3.5 text-primary shrink-0" />
                  <span className="font-semibold">
                    {selectedClient.companyName || selectedClient.name}
                  </span>
                  {selectedClient.companyName && (
                    <span className="text-muted-foreground">
                      — {selectedClient.name}
                    </span>
                  )}
                  {selectedClient.email && (
                    <span className="text-muted-foreground hidden sm:inline">
                      ({selectedClient.email})
                    </span>
                  )}
                </>
              ) : currentClient.clientId && (currentClient.companyName || currentClient.name) ? (
                <span>
                  {currentClient.companyName
                    ? `${currentClient.companyName} — ${currentClient.name}`
                    : currentClient.name}
                </span>
              ) : (
                <span className="text-muted-foreground">
                  Search by company name, email, phone, or contact...
                </span>
              )}
            </span>
            <ChevronsUpDown className="ml-2 h-3.5 w-3.5 shrink-0 opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-[--radix-popover-trigger-width] p-0" align="start">
          <Command>
            <CommandInput
              placeholder="Search company name, email, phone, or name..."
              className="h-9 text-xs"
            />
            <CommandList>
              <CommandEmpty>
                No saved clients found. Switch to &quot;New Client&quot; to add one.
              </CommandEmpty>
              <CommandGroup>
                {safeClients.map((c) => {
                  const hasDupName = duplicateNames.has((c.name || '').trim().toLowerCase());
                  const isSelected = currentClient.clientId === c.id;
                  return (
                    <CommandItem
                      key={c.id}
                      value={`${c.companyName || ''} ${c.name} ${c.email || ''} ${c.phone || ''} ${c.taxId || ''}`}
                      onSelect={() => {
                        onSelectExistingClient(c);
                        setOpen(false);
                      }}
                      className="text-xs py-2"
                    >
                      <Check
                        className={cn(
                          'mr-2 h-4 w-4 shrink-0 text-primary',
                          isSelected ? 'opacity-100' : 'opacity-0'
                        )}
                      />
                      <div className="flex flex-col min-w-0 flex-1 gap-0.5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-semibold text-foreground truncate">
                            {c.companyName || c.name}
                          </span>
                          {c.companyName && (
                            <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground truncate">
                              <User className="h-2.5 w-2.5" />
                              {c.name}
                            </span>
                          )}
                          {hasDupName && (
                            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-400">
                              Same Name
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 text-[11px] text-muted-foreground truncate">
                          {c.email && (
                            <span className="inline-flex items-center gap-1 truncate">
                              <Mail className="h-2.5 w-2.5 shrink-0" />
                              {c.email}
                            </span>
                          )}
                          {c.phone && <span className="truncate">• {c.phone}</span>}
                        </div>
                      </div>
                    </CommandItem>
                  );
                })}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>

      {selectedClient && (
        <div className="flex items-center gap-1.5 text-[11px] text-emerald-700 dark:text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 rounded-lg px-2.5 py-1.5">
          <Check className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">
            Linked to <strong>{selectedClient.companyName || selectedClient.name}</strong>
            {selectedClient.companyName ? ` (${selectedClient.name})` : ''}
            {selectedClient.email ? ` · ${selectedClient.email}` : ''} — auto-filled &amp; synced to Client Profile.
          </span>
        </div>
      )}
    </div>
  );
}
