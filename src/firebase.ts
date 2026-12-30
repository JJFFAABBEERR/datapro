import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { doc, enableNetwork, getDocFromServer, getFirestore } from 'firebase/firestore';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'AIzaSyCOAVYhOw3W1HuBupwYX8LzrlxMrSqkR-8',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'datapro-c4d0d.firebaseapp.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'datapro-c4d0d',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'datapro-c4d0d.firebasestorage.app',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '136847300539',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '1:136847300539:web:c9169f33cc93712ba8d69e',
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || 'G-8KKRWMP7CC',
};

const databaseId = import.meta.env.VITE_FIREBASE_DATABASE_ID;

const app = initializeApp(firebaseConfig);
export const db = databaseId ? getFirestore(app, databaseId) : getFirestore(app);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

let enableNetworkInFlight: Promise<void> | null = null;

export async function enableFirestoreNetwork(): Promise<void> {
  if (enableNetworkInFlight) {
    return enableNetworkInFlight;
  }
  enableNetworkInFlight = enableNetwork(db)
    .catch((err) => {
      console.warn('No se pudo reactivar la red de Firestore:', err);
    })
    .finally(() => {
      enableNetworkInFlight = null;
    });
  return enableNetworkInFlight;
}

export async function testConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Firebase Firestore client appears offline. Check configuration.');
      return false;
    }
    return true;
  }
}

void testConnection();
