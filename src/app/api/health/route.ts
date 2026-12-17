import { NextResponse } from 'next/server';
import { getAdminInitDiagnostics } from '@/firebase/server';

export const dynamic = 'force-dynamic';

export async function GET() {
  const diag = getAdminInitDiagnostics();
  return NextResponse.json(
    {
      status: diag.initialized ? 'ok' : 'degraded',
    },
    { status: diag.initialized ? 200 : 503 }
  );
}
