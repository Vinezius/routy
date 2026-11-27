/**
 * Integração com Firebase — carregada sob demanda (o SDK não entra no pacote inicial).
 * Sem as variáveis VITE_FIREBASE_* o app funciona 100% local.
 */
import type { FirebaseApp } from 'firebase/app';
import type { Auth } from 'firebase/auth';
import type { Firestore } from 'firebase/firestore';

const env = import.meta.env;

export const firebaseConfig = {
  apiKey: env.VITE_FIREBASE_API_KEY as string | undefined,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined,
  projectId: env.VITE_FIREBASE_PROJECT_ID as string | undefined,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET as string | undefined,
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID as string | undefined,
  appId: env.VITE_FIREBASE_APP_ID as string | undefined,
};

export const vapidKey = env.VITE_FIREBASE_VAPID_KEY as string | undefined;

export const isFirebaseConfigured = Boolean(firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.appId);

export interface FirebaseHandles {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
}

let handles: Promise<FirebaseHandles> | null = null;

export function getFirebase(): Promise<FirebaseHandles> {
  if (!isFirebaseConfigured) return Promise.reject(new Error('Firebase não configurado (.env.local).'));
  if (!handles) {
    handles = (async () => {
      const [{ initializeApp }, authMod, { initializeFirestore }] = await Promise.all([
        import('firebase/app'),
        import('firebase/auth'),
        import('firebase/firestore'),
      ]);
      const app = initializeApp(firebaseConfig as Record<string, string>);
      const auth = authMod.initializeAuth(app, {
        persistence: [authMod.indexedDBLocalPersistence, authMod.browserLocalPersistence],
        popupRedirectResolver: authMod.browserPopupRedirectResolver,
      });
      auth.languageCode = 'pt-BR';
      // O IndexedDB do Routy já é o cache offline; o Firestore usa só memória.
      const db = initializeFirestore(app, { ignoreUndefinedProperties: true });
      return { app, auth, db };
    })();
  }
  return handles;
}
