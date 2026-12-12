import fs from 'node:fs';
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

export function initFirebase(serviceAccountPath) {
  if (!serviceAccountPath) {
    throw new Error('FIREBASE_SA_JSON path is required.');
  }
  const raw = fs.readFileSync(serviceAccountPath, 'utf8');
  const serviceAccount = JSON.parse(raw);

  const app =
    getApps().length > 0
      ? getApps()[0]
      : initializeApp({ credential: cert(serviceAccount) });

  const auth = getAuth(app);
  const firestore = getFirestore(app);

  const db = {
    async get(collection, id) {
      const snap = await firestore.collection(collection).doc(id).get();
      return snap.exists ? snap.data() : null;
    },
    async update(collection, id, data) {
      await firestore.collection(collection).doc(id).update(data);
    },
    async listActiveUsers() {
      const snap = await firestore.collection('users').where('status', '==', 'active').get();
      return snap.docs.map((doc) => doc.data());
    },
    async runTransaction(fn) {
      return firestore.runTransaction(async (tx) => {
        const adapter = {
          async get(collection, id) {
            const snap = await tx.get(firestore.collection(collection).doc(id));
            return snap.exists ? snap.data() : null;
          },
          set(collection, id, data) {
            tx.set(firestore.collection(collection).doc(id), data);
          },
          update(collection, id, data) {
            tx.update(firestore.collection(collection).doc(id), data);
          },
          delete(collection, id) {
            tx.delete(firestore.collection(collection).doc(id));
          },
        };
        return fn(adapter);
      });
    },
  };

  return { auth, db };
}
