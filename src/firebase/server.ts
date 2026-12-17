import { initializeApp, getApps, cert, type App, type ServiceAccount } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';

export type AdminInitCategory =
  | 'ok'
  | 'missing_credentials'
  | 'malformed_json'
  | 'missing_required_fields'
  | 'project_mismatch'
  | 'init_error';

export interface AdminInitDiagnostics {
  initialized: boolean;
  category: AdminInitCategory;
  source: 'service_account_json' | 'individual_env_vars' | 'existing_app' | 'none';
  message: string;
  envPresence: {
    hasServiceAccountKey: boolean;
    hasProjectId: boolean;
    hasClientEmail: boolean;
    hasPrivateKey: boolean;
  };
}

const EXPECTED_PROJECT_ID =
  process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || 'studio-2814315574-a6378';

let adminApp: App | null = null;
let firestoreDb: ReturnType<typeof getFirestore> | null = null;
let adminAuth: ReturnType<typeof getAuth> | null = null;
let lastDiagnostics: AdminInitDiagnostics | null = null;

function normalizePrivateKey(raw: string): string {
  let key = raw.trim();
  if ((key.startsWith('"') && key.endsWith('"')) || (key.startsWith("'") && key.endsWith("'"))) {
    key = key.slice(1, -1);
  }
  return key.replace(/\\n/g, '\n');
}

export function resolveAdminCredentialConfig(env: NodeJS.ProcessEnv = process.env): {
  ok: boolean;
  category: AdminInitCategory;
  source: AdminInitDiagnostics['source'];
  message: string;
  serviceAccount?: ServiceAccount;
  envPresence: AdminInitDiagnostics['envPresence'];
} {
  const rawJson = env.FIREBASE_SERVICE_ACCOUNT_KEY?.trim();
  const rawProjectId = (env.FIREBASE_PROJECT_ID || env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || EXPECTED_PROJECT_ID)?.trim();
  const rawClientEmail = env.FIREBASE_CLIENT_EMAIL?.trim();
  const rawPrivateKey = env.FIREBASE_PRIVATE_KEY?.trim();

  const envPresence = {
    hasServiceAccountKey: Boolean(rawJson),
    hasProjectId: Boolean(env.FIREBASE_PROJECT_ID?.trim()),
    hasClientEmail: Boolean(rawClientEmail),
    hasPrivateKey: Boolean(rawPrivateKey),
  };

  if (rawJson) {
    let candidate = rawJson;
    if (
      (candidate.startsWith('"') && candidate.endsWith('"')) ||
      (candidate.startsWith("'") && candidate.endsWith("'"))
    ) {
      candidate = candidate.slice(1, -1).trim();
    }

    if (!candidate.startsWith('{')) {
      try {
        const decoded = Buffer.from(candidate, 'base64').toString('utf8').trim();
        if (decoded.startsWith('{')) {
          candidate = decoded;
        }
      } catch {
        // Fall through to JSON parse error handling
      }
    }

    let parsed: Record<string, any>;
    try {
      parsed = JSON.parse(candidate);
    } catch {
      return {
        ok: false,
        category: 'malformed_json',
        source: 'service_account_json',
        message: 'FIREBASE_SERVICE_ACCOUNT_KEY is not valid JSON.',
        envPresence,
      };
    }

    const projectId = String(parsed.project_id || parsed.projectId || '').trim();
    const clientEmail = String(parsed.client_email || parsed.clientEmail || '').trim();
    const privateKeyRaw = String(parsed.private_key || parsed.privateKey || '').trim();

    if (!projectId || !clientEmail || !privateKeyRaw) {
      return {
        ok: false,
        category: 'missing_required_fields',
        source: 'service_account_json',
        message: 'FIREBASE_SERVICE_ACCOUNT_KEY is missing project_id, client_email, or private_key.',
        envPresence,
      };
    }

    if (EXPECTED_PROJECT_ID && projectId !== EXPECTED_PROJECT_ID) {
      return {
        ok: false,
        category: 'project_mismatch',
        source: 'service_account_json',
        message: `Service account project_id (${projectId}) does not match expected project (${EXPECTED_PROJECT_ID}).`,
        envPresence,
      };
    }

    return {
      ok: true,
      category: 'ok',
      source: 'service_account_json',
      message: 'Resolved service account from FIREBASE_SERVICE_ACCOUNT_KEY.',
      serviceAccount: {
        projectId,
        clientEmail,
        privateKey: normalizePrivateKey(privateKeyRaw),
      },
      envPresence,
    };
  }

  if (rawClientEmail && rawPrivateKey) {
    if (EXPECTED_PROJECT_ID && rawProjectId !== EXPECTED_PROJECT_ID) {
      return {
        ok: false,
        category: 'project_mismatch',
        source: 'individual_env_vars',
        message: `FIREBASE_PROJECT_ID (${rawProjectId}) does not match expected project (${EXPECTED_PROJECT_ID}).`,
        envPresence,
      };
    }

    return {
      ok: true,
      category: 'ok',
      source: 'individual_env_vars',
      message: 'Resolved service account from individual FIREBASE_* environment variables.',
      serviceAccount: {
        projectId: rawProjectId,
        clientEmail: rawClientEmail,
        privateKey: normalizePrivateKey(rawPrivateKey),
      },
      envPresence,
    };
  }

  return {
    ok: false,
    category: 'missing_credentials',
    source: 'none',
    message:
      'Neither FIREBASE_SERVICE_ACCOUNT_KEY nor (FIREBASE_CLIENT_EMAIL + FIREBASE_PRIVATE_KEY) is configured.',
    envPresence,
  };
}

function initializeAdminApp() {
  if (getApps().length > 0) {
    if (!adminApp) {
      adminApp = getApps()[0];
      firestoreDb = getFirestore(adminApp);
      adminAuth = getAuth(adminApp);
    }
    if (!lastDiagnostics) {
      lastDiagnostics = {
        initialized: true,
        category: 'ok',
        source: 'existing_app',
        message: 'Reused existing Firebase Admin app instance.',
        envPresence: resolveAdminCredentialConfig().envPresence,
      };
    }
    return { db: firestoreDb, auth: adminAuth, adminApp };
  }

  const resolved = resolveAdminCredentialConfig();
  if (!resolved.ok || !resolved.serviceAccount) {
    lastDiagnostics = {
      initialized: false,
      category: resolved.category,
      source: resolved.source,
      message: resolved.message,
      envPresence: resolved.envPresence,
    };
    console.error(`[FirebaseAdmin] Init skipped (${resolved.category}): ${resolved.message}`);
    return { db: null, auth: null, adminApp: null };
  }

  try {
    adminApp = initializeApp({
      credential: cert(resolved.serviceAccount),
      projectId: resolved.serviceAccount.projectId,
    });
    firestoreDb = getFirestore(adminApp);
    adminAuth = getAuth(adminApp);
    lastDiagnostics = {
      initialized: true,
      category: 'ok',
      source: resolved.source,
      message: resolved.message,
      envPresence: resolved.envPresence,
    };
  } catch (e: any) {
    lastDiagnostics = {
      initialized: false,
      category: 'init_error',
      source: resolved.source,
      message: e?.message || 'Unknown Firebase Admin initialization error.',
      envPresence: resolved.envPresence,
    };
    console.error(`[FirebaseAdmin] Init failed (init_error): ${lastDiagnostics.message}`);
    return { db: null, auth: null, adminApp: null };
  }

  return { db: firestoreDb, auth: adminAuth, adminApp };
}

export function getAdminInitDiagnostics(): AdminInitDiagnostics {
  if (!lastDiagnostics) {
    initializeAdminApp();
  }
  return (
    lastDiagnostics || {
      initialized: false,
      category: 'init_error',
      source: 'none',
      message: 'Diagnostics unavailable.',
      envPresence: resolveAdminCredentialConfig().envPresence,
    }
  );
}

export { initializeAdminApp };
