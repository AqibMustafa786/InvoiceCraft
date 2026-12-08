'use client';

import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import type { EstimateCategory, InvoiceCategory } from '@/lib/types';
import { useState, useMemo, useEffect } from 'react';
import { allTemplates, Template } from '@/lib/template-data';
import { TemplateCard } from './templates/template-card';
import { Input } from '@/components/ui/input';
import { Search } from 'lucide-react';

export interface TemplateCategoryOption {
  name: string;
  count: number;
}

export function getTemplateCategories(documentType: 'invoice' | 'estimate' | 'quote' | 'insurance'): TemplateCategoryOption[] {
  const toolTypeMap: Record<typeof documentType, Template['toolType']> = {
    invoice: 'Invoice',
    estimate: 'Estimate',
    quote: 'Quote',
    insurance: 'Insurance',
  };
  const toolType = toolTypeMap[documentType];
  const counts = new Map<string, number>();

  for (const t of allTemplates) {
    if (t.toolType === toolType) {
      counts.set(t.category, (counts.get(t.category) || 0) + 1);
    }
  }

  return Array.from(counts.entries())
    .sort((a, b) => {
      if (a[0] === 'General Services') return -1;
      if (b[0] === 'General Services') return 1;
      return a[0].localeCompare(b[0]);
    })
    .map(([name, count]) => ({ name, count }));
}

interface DocumentTemplateSelectorProps {
  selectedTemplate: string;
  onSelectTemplate: (templateId: string) => void;
  documentType: 'invoice' | 'estimate' | 'quote';
  category?: EstimateCategory | InvoiceCategory;
  selectedCategory?: string;
  onSelectCategory?: (category: string) => void;
}

export function DocumentTemplateSelector({
  selectedTemplate,
  onSelectTemplate,
  documentType,
  selectedCategory: controlledCategory,
  onSelectCategory,
}: DocumentTemplateSelectorProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [internalCategory, setInternalCategory] = useState<string>(controlledCategory || 'All');

  useEffect(() => {
    if (controlledCategory !== undefined) {
      setInternalCategory(controlledCategory);
    }
  }, [controlledCategory]);

  const activeCategory = controlledCategory !== undefined ? controlledCategory : internalCategory;

  const handleCategoryChange = (cat: string) => {
    setInternalCategory(cat);
    onSelectCategory?.(cat);
  };

  const toolTypeToShow: 'Invoice' | 'Estimate' | 'Quote' =
    documentType === 'invoice' ? 'Invoice' : documentType === 'quote' ? 'Quote' : 'Estimate';

  const categories = useMemo(() => getTemplateCategories(documentType), [documentType]);

  const filteredTemplates = useMemo(() => {
    let templates = allTemplates.filter(t => t.toolType === toolTypeToShow);

    if (activeCategory && activeCategory !== 'All') {
      templates = templates.filter(t => t.category === activeCategory);
    }

    if (searchTerm.trim()) {
      const q = searchTerm.toLowerCase();
      templates = templates.filter(t =>
        t.name.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q) ||
        t.useCases.some(uc => uc.toLowerCase().includes(q))
      );
    }

    return templates;
  }, [toolTypeToShow, activeCategory, searchTerm]);

  const groupedTemplates = useMemo(() => {
    const groups = new Map<string, Template[]>();
    for (const t of filteredTemplates) {
      const existing = groups.get(t.category) || [];
      existing.push(t);
      groups.set(t.category, existing);
    }
    return Array.from(groups.entries()).sort((a, b) => {
      if (a[0] === 'General Services') return -1;
      if (b[0] === 'General Services') return 1;
      return a[0].localeCompare(b[0]);
    });
  }, [filteredTemplates]);

  return (
    <div className="space-y-4">
      <div className="sticky top-0 z-10 bg-card pt-1 pb-2 space-y-2.5">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search templates..."
            className="pl-9 h-9 text-xs"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>

        {/* Category filter pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
          <button
            type="button"
            onClick={() => handleCategoryChange('All')}
            className={cn(
              'shrink-0 px-2.5 py-1 rounded-full text-[11px] font-medium border transition-all',
              activeCategory === 'All'
                ? 'bg-primary text-primary-foreground border-primary shadow-sm'
                : 'bg-muted/40 text-muted-foreground border-border/60 hover:bg-muted hover:text-foreground'
            )}
          >
            All
          </button>
          {categories.map((cat) => (
            <button
              key={cat.name}
              type="button"
              onClick={() => handleCategoryChange(cat.name)}
              className={cn(
                'shrink-0 px-2.5 py-1 rounded-full text-[11px] font-medium border transition-all',
                activeCategory === cat.name
                  ? 'bg-primary text-primary-foreground border-primary shadow-sm'
                  : 'bg-muted/40 text-muted-foreground border-border/60 hover:bg-muted hover:text-foreground'
              )}
            >
              {cat.name}
            </button>
          ))}
        </div>
      </div>

      {groupedTemplates.length > 0 ? (
        <div className="space-y-6 pb-4">
          {groupedTemplates.map(([catName, templates]) => (
            <div key={catName} className="space-y-2.5">
              <div className="flex items-center justify-between border-b border-border/50 pb-1.5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  {catName}
                </h3>
                <Badge variant="secondary" className="text-[10px] h-4 px-1.5 font-medium">
                  {templates.length}
                </Badge>
              </div>
              <div className="grid grid-cols-[repeat(auto-fit,minmax(120px,1fr))] gap-3">
                {templates.map((template) => (
                  <TemplateCard
                    key={`${template.id}-${template.toolType}`}
                    template={template}
                    onPreview={() => onSelectTemplate(template.id)}
                    isSelected={selectedTemplate === template.id}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="text-center py-10 text-muted-foreground text-sm">
          <p>No templates found.</p>
        </div>
      )}
    </div>
  );
}
