import { User } from 'firebase/auth';
import { collection, query, where, getDocs, Timestamp, getFirestore, getCountFromServer } from 'firebase/firestore';
import { getFirebase } from '@/firebase';

export const LIMITS = {
    invoices: 5,
    estimates: 5,
    quotes: 5,
    insurance: 5,
    clients: 3,
};

/**
 * Checks if a user has reached their usage limit for a given collection.
 * For documents (invoices, etc.), it checks MONTHLY creation.
 * For entities (clients), it checks TOTAL count.
 * Only applies to 'free' plan users (business assumed unlimited).
 * 
 * @param userId The user's UID
 * @param collectionName The name of the collection (e.g., 'invoices', 'clients')
 * @returns {Promise<boolean>} True if allowed, False if limit reached.
 */
export async function checkUsageLimit(_userId: string, _collectionName: keyof typeof LIMITS): Promise<boolean> {
    // All options and unlimited creation are enabled for free users as well as business plan users.
    return true;
}
