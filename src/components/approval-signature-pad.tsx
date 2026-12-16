'use client';

import React, { useRef, useState, useEffect, useCallback } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { PenTool, Type, RotateCcw, CheckCircle2, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { SignatureMethod } from '@/lib/types';

export const CLIENT_CONSENT_TEXT =
  'I agree to sign this document electronically. I understand that my electronic signature represents my approval of this document.';

export interface ApprovalSignatureResult {
  method: SignatureMethod;
  clientLegalName: string;
  consentConfirmed: boolean;
  pngDataUrl?: string;
  typedText?: string;
}

interface ApprovalSignaturePadProps {
  defaultName?: string;
  docLabel: string;
  isSubmitting: boolean;
  onSubmitSignature: (payload: ApprovalSignatureResult) => void | Promise<void>;
  onCancel: () => void;
}

export function ApprovalSignaturePad({
  defaultName = '',
  docLabel,
  isSubmitting,
  onSubmitSignature,
  onCancel,
}: ApprovalSignaturePadProps) {
  const [method, setMethod] = useState<SignatureMethod>('drawn');
  const [legalName, setLegalName] = useState(defaultName);
  const [typedText, setTypedText] = useState(defaultName);
  const [consentConfirmed, setConsentConfirmed] = useState(false); // NEVER pre-checked
  const [hasDrawnInk, setHasDrawnInk] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);

  const initCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(300, Math.floor(rect.width * dpr));
    canvas.height = Math.max(150, Math.floor(rect.height * dpr));
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(dpr, dpr);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, rect.width, rect.height);
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 2.25;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
  }, []);

  useEffect(() => {
    if (method === 'drawn') {
      const id = requestAnimationFrame(initCanvas);
      return () => cancelAnimationFrame(id);
    }
  }, [method, initCanvas]);

  const getPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    isDrawingRef.current = true;
    const pt = getPoint(e);
    lastPointRef.current = pt;

    const ctx = canvasRef.current?.getContext('2d');
    if (ctx) {
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 1.1, 0, Math.PI * 2);
      ctx.fillStyle = '#111827';
      ctx.fill();
      setHasDrawnInk(true);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current || !lastPointRef.current) return;
    e.preventDefault();
    const pt = getPoint(e);
    const ctx = canvasRef.current?.getContext('2d');
    if (ctx) {
      ctx.beginPath();
      ctx.moveTo(lastPointRef.current.x, lastPointRef.current.y);
      ctx.lineTo(pt.x, pt.y);
      ctx.strokeStyle = '#111827';
      ctx.lineWidth = e.pointerType === 'pen' ? 2 : 2.3;
      ctx.stroke();
      setHasDrawnInk(true);
    }
    lastPointRef.current = pt;
  };

  const handlePointerUp = () => {
    isDrawingRef.current = false;
    lastPointRef.current = null;
  };

  const handleClearCanvas = () => {
    setHasDrawnInk(false);
    initCanvas();
  };

  const canSubmit =
    !isSubmitting &&
    legalName.trim().length >= 2 &&
    consentConfirmed &&
    (method === 'drawn' ? hasDrawnInk : typedText.trim().length >= 2);

  const handleConfirm = async () => {
    if (!canSubmit) return;
    if (method === 'drawn') {
      const pngDataUrl = canvasRef.current?.toDataURL('image/png') || '';
      await onSubmitSignature({
        method: 'drawn',
        clientLegalName: legalName.trim(),
        consentConfirmed: true,
        pngDataUrl,
      });
    } else {
      await onSubmitSignature({
        method: 'typed',
        clientLegalName: legalName.trim(),
        consentConfirmed: true,
        typedText: typedText.trim(),
      });
    }
  };

  return (
    <div className="space-y-4 pt-3 border-t border-border">
      {/* Method Toggle: Drawn vs Typed */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
          Electronic Signature
        </Label>
        <div className="inline-flex rounded-full border border-border bg-muted/50 p-0.5">
          <button
            type="button"
            onClick={() => setMethod('drawn')}
            className={cn(
              'inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold transition-all',
              method === 'drawn'
                ? 'bg-foreground text-background shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            <PenTool className="h-3 w-3" /> Draw
          </button>
          <button
            type="button"
            onClick={() => setMethod('typed')}
            className={cn(
              'inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold transition-all',
              method === 'typed'
                ? 'bg-foreground text-background shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            <Type className="h-3 w-3" /> Type
          </button>
        </div>
      </div>

      {/* Full Legal Name */}
      <div className="space-y-1.5">
        <Label htmlFor="signerLegalName" className="text-xs font-medium">
          Full Legal Name <span className="text-destructive">*</span>
        </Label>
        <Input
          id="signerLegalName"
          value={legalName}
          onChange={(e) => {
            setLegalName(e.target.value);
            if (!typedText || typedText === legalName) {
              setTypedText(e.target.value);
            }
          }}
          placeholder="Enter your full legal name"
          className="h-9 text-xs rounded-xl"
        />
      </div>

      {/* Signature Capture Area */}
      {method === 'drawn' ? (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] text-muted-foreground">
              Sign below using mouse, touch, or stylus
            </span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleClearCanvas}
              className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
            >
              <RotateCcw className="h-3 w-3 mr-1" /> Clear
            </Button>
          </div>
          <div className="rounded-xl border-2 border-dashed border-border bg-white overflow-hidden">
            <canvas
              ref={canvasRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerLeave={handlePointerUp}
              className="w-full h-40 block cursor-crosshair touch-none"
            />
          </div>
        </div>
      ) : (
        <div className="space-y-2.5">
          <div className="space-y-1.5">
            <Label htmlFor="typedSignatureInput" className="text-xs font-medium">
              Typed Signature <span className="text-destructive">*</span>
            </Label>
            <Input
              id="typedSignatureInput"
              value={typedText}
              onChange={(e) => setTypedText(e.target.value)}
              placeholder="Type your signature"
              className="h-9 text-xs rounded-xl"
            />
          </div>
          <div className="rounded-xl border border-border bg-white dark:bg-zinc-950 p-5 text-center space-y-1">
            <p className="font-serif italic text-3xl text-zinc-900 dark:text-zinc-100 tracking-wide min-h-[2.25rem]">
              {typedText.trim() || 'Your Signature Preview'}
            </p>
            <p className="text-[10px] uppercase tracking-widest text-muted-foreground">
              Typed Electronic Signature
            </p>
          </div>
        </div>
      )}

      {/* Explicit Unchecked-by-Default Electronic Consent */}
      <label
        htmlFor="electronicSignatureConsent"
        className="flex items-start gap-2.5 rounded-xl border border-border bg-muted/35 p-3 cursor-pointer"
      >
        <Checkbox
          id="electronicSignatureConsent"
          checked={consentConfirmed}
          onCheckedChange={(checked) => setConsentConfirmed(checked === true)}
          className="mt-0.5"
        />
        <span className="text-xs text-foreground/90 leading-relaxed">
          {CLIENT_CONSENT_TEXT}
        </span>
      </label>

      {/* Action Buttons */}
      <div className="flex flex-wrap items-center gap-2 pt-1">
        <Button
          type="button"
          disabled={!canSubmit}
          onClick={handleConfirm}
          className="rounded-full bg-emerald-600 hover:bg-emerald-700 text-white"
        >
          {isSubmitting ? (
            <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />
          ) : (
            <CheckCircle2 className="h-4 w-4 mr-1.5" />
          )}
          Sign &amp; Approve {docLabel}
        </Button>
        <Button
          type="button"
          variant="ghost"
          disabled={isSubmitting}
          onClick={onCancel}
          className="rounded-full"
        >
          Cancel
        </Button>
      </div>
    </div>
  );
}
