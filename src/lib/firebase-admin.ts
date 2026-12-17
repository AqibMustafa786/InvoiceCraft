import { initializeAdminApp } from '@/firebase/server';

const { auth: adminAuth, db: adminFirestore } = initializeAdminApp();

export { adminAuth, adminFirestore };
