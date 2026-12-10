import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut as fbSignOut,
  User as FirebaseUser,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { ActivityEvent, FieldProfile, UserProfile } from '../data/agriData';
import { SensorReadingRecord } from '../utils/farmLogic';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();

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
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
testConnection();

export async function signInWithGoogleFirebase(): Promise<FirebaseUser> {
  const cred = await signInWithPopup(auth, googleProvider);
  return cred.user;
}

export async function signOutFirebase(): Promise<void> {
  await fbSignOut(auth);
}

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 64);
  return cleaned || `id-${Date.now()}`;
}

export async function upsertFarmerProfile(uid: string, profile: UserProfile): Promise<void> {
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid,
        name: profile.name.slice(0, 100) || 'Farmer',
        email: profile.email.slice(0, 200),
        farmName: profile.farmName.slice(0, 120) || 'Green Valley Farms',
        role: (profile.role || 'Lead Agronomist').slice(0, 60),
        avatarUrl: (profile.avatarUrl || '').slice(0, 500),
        defaultLatitude: profile.defaultLatitude ?? 28.6139,
        defaultLongitude: profile.defaultLongitude ?? 77.209,
        defaultLocationLabel: (profile.defaultLocationLabel || 'New Delhi, IN').slice(0, 120),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        name: profile.name.slice(0, 100) || 'Farmer',
        farmName: profile.farmName.slice(0, 120) || 'Green Valley Farms',
        role: (profile.role || 'Lead Agronomist').slice(0, 60),
        avatarUrl: (profile.avatarUrl || '').slice(0, 500),
        defaultLatitude: profile.defaultLatitude ?? 28.6139,
        defaultLongitude: profile.defaultLongitude ?? 77.209,
        defaultLocationLabel: (profile.defaultLocationLabel || 'New Delhi, IN').slice(0, 120),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadFarmerProfile(uid: string): Promise<Partial<UserProfile> | null> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      name: typeof d.name === 'string' ? d.name : undefined,
      email: typeof d.email === 'string' ? d.email : undefined,
      farmName: typeof d.farmName === 'string' ? d.farmName : undefined,
      role: typeof d.role === 'string' ? d.role : undefined,
      avatarUrl: typeof d.avatarUrl === 'string' ? d.avatarUrl : undefined,
      defaultLatitude: typeof d.defaultLatitude === 'number' ? d.defaultLatitude : undefined,
      defaultLongitude: typeof d.defaultLongitude === 'number' ? d.defaultLongitude : undefined,
      defaultLocationLabel: typeof d.defaultLocationLabel === 'string' ? d.defaultLocationLabel : undefined,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function createFieldDoc(uid: string, field: FieldProfile): Promise<string> {
  const fieldId = sanitizeId(field.id);
  const path = `fields/${fieldId}`;
  try {
    await setDoc(doc(db, 'fields', fieldId), {
      ownerId: uid,
      name: field.name.slice(0, 80),
      crop: field.crop.slice(0, 60),
      acres: Math.max(0.1, Math.min(100000, Number(field.acres) || 10)),
      soilType: ['Sandy', 'Loamy', 'Black', 'Red', 'Clayey'].includes(field.soilType)
        ? field.soilType
        : 'Loamy',
      latitude: Math.max(-90, Math.min(90, Number(field.latitude) || 28.6139)),
      longitude: Math.max(-180, Math.min(180, Number(field.longitude) || 77.209)),
      locationLabel: (field.locationLabel || 'Farm Parcel').slice(0, 120),
      soilTemp: Number(field.soilTemp) || 26.5,
      soilMoisture: Number(field.soilMoisture) || 48.0,
      phLevel: Number(field.phLevel) || 6.6,
      microbialActivity: Number(field.microbialActivity) || 40.0,
      humidity: Number(field.humidity) || 62.0,
      batteryLevel: Number(field.batteryLevel) || 88.0,
      signalStrength: Number(field.signalStrength) || 80.0,
      soilHealthScore: Number(field.soilHealthScore) || 88,
      npkN: Number(field.npk.n) || 115,
      npkP: Number(field.npk.p) || 48,
      npkK: Number(field.npk.k) || 98,
      pumpOn: Boolean(field.pumpOn),
      autoIrrigation: Boolean(field.autoIrrigation),
      moistureThreshold: Math.max(5, Math.min(90, Number(field.moistureThreshold) || 38)),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return fieldId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateFieldMetadataDoc(
  fieldId: string,
  patch: {
    name: string;
    crop: string;
    acres: number;
    soilType: string;
    latitude: number;
    longitude: number;
    locationLabel: string;
    moistureThreshold: number;
  }
): Promise<void> {
  const safeId = sanitizeId(fieldId);
  const path = `fields/${safeId}`;
  try {
    await updateDoc(doc(db, 'fields', safeId), {
      name: patch.name.slice(0, 80),
      crop: patch.crop.slice(0, 60),
      acres: Math.max(0.1, Math.min(100000, Number(patch.acres) || 10)),
      soilType: ['Sandy', 'Loamy', 'Black', 'Red', 'Clayey'].includes(patch.soilType)
        ? patch.soilType
        : 'Loamy',
      latitude: Math.max(-90, Math.min(90, Number(patch.latitude) || 28.6139)),
      longitude: Math.max(-180, Math.min(180, Number(patch.longitude) || 77.209)),
      locationLabel: patch.locationLabel.slice(0, 120),
      moistureThreshold: Math.max(5, Math.min(90, Number(patch.moistureThreshold) || 38)),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateFieldPumpDoc(
  fieldId: string,
  patch: {
    pumpOn: boolean;
    autoIrrigation: boolean;
    moistureThreshold: number;
    soilMoisture?: number;
  }
): Promise<void> {
  const safeId = sanitizeId(fieldId);
  const path = `fields/${safeId}`;
  try {
    const updatePayload: Record<string, unknown> = {
      pumpOn: Boolean(patch.pumpOn),
      autoIrrigation: Boolean(patch.autoIrrigation),
      moistureThreshold: Math.max(5, Math.min(90, Number(patch.moistureThreshold) || 38)),
      updatedAt: serverTimestamp(),
    };
    if (patch.soilMoisture !== undefined) {
      updatePayload.soilMoisture = Math.max(0, Math.min(100, Number(patch.soilMoisture)));
    }
    await updateDoc(doc(db, 'fields', safeId), updatePayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateFieldSensorSnapshotDoc(
  fieldId: string,
  snapshot: {
    soilTemp: number;
    soilMoisture: number;
    phLevel: number;
    microbialActivity: number;
    humidity: number;
    batteryLevel: number;
    signalStrength: number;
    soilHealthScore: number;
    npkN: number;
    npkP: number;
    npkK: number;
    pumpOn: boolean;
  }
): Promise<void> {
  const safeId = sanitizeId(fieldId);
  const path = `fields/${safeId}`;
  try {
    await updateDoc(doc(db, 'fields', safeId), {
      ...snapshot,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteFieldDoc(fieldId: string): Promise<void> {
  const safeId = sanitizeId(fieldId);
  const path = `fields/${safeId}`;
  try {
    await deleteDoc(doc(db, 'fields', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeToFields(
  uid: string,
  fallbackTemplates: FieldProfile[],
  onData: (fields: FieldProfile[]) => void,
  onError: (err: Error) => void
) {
  const path = 'fields';
  const q = query(collection(db, path), where('ownerId', '==', uid), limit(50));
  return onSnapshot(
    q,
    (snap) => {
      const template = fallbackTemplates[0];
      const list: FieldProfile[] = snap.docs.map((d) => {
        const raw = d.data();
        return {
          ...template,
          id: d.id,
          name: String(raw.name || 'Field'),
          crop: String(raw.crop || 'Wheat'),
          acres: Number(raw.acres ?? 20),
          soilType: String(raw.soilType || 'Loamy'),
          latitude: Number(raw.latitude ?? 28.6139),
          longitude: Number(raw.longitude ?? 77.209),
          locationLabel: String(raw.locationLabel || 'Farm Parcel'),
          soilTemp: Number(raw.soilTemp ?? 26.5),
          soilMoisture: Number(raw.soilMoisture ?? 48.0),
          phLevel: Number(raw.phLevel ?? 6.6),
          microbialActivity: Number(raw.microbialActivity ?? 40.0),
          humidity: Number(raw.humidity ?? 62.0),
          batteryLevel: Number(raw.batteryLevel ?? 88.0),
          signalStrength: Number(raw.signalStrength ?? 80.0),
          soilHealthScore: Number(raw.soilHealthScore ?? 88),
          npk: {
            n: Number(raw.npkN ?? 115),
            p: Number(raw.npkP ?? 48),
            k: Number(raw.npkK ?? 98),
          },
          pumpOn: Boolean(raw.pumpOn),
          autoIrrigation: Boolean(raw.autoIrrigation),
          moistureThreshold: Number(raw.moistureThreshold ?? 38),
        };
      });
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (e) {
        onError(e as Error);
      }
    }
  );
}

export async function seedStarterFieldsToCloud(uid: string, templates: FieldProfile[]): Promise<void> {
  const batch = writeBatch(db);
  const path = 'fields';
  try {
    for (const f of templates.slice(0, 3)) {
      const id = sanitizeId(`${f.id}-${uid.slice(0, 6)}`);
      batch.set(doc(db, 'fields', id), {
        ownerId: uid,
        name: f.name.slice(0, 80),
        crop: f.crop.slice(0, 60),
        acres: f.acres,
        soilType: f.soilType,
        latitude: f.latitude,
        longitude: f.longitude,
        locationLabel: f.locationLabel.slice(0, 120),
        soilTemp: f.soilTemp,
        soilMoisture: f.soilMoisture,
        phLevel: f.phLevel,
        microbialActivity: f.microbialActivity,
        humidity: f.humidity,
        batteryLevel: f.batteryLevel,
        signalStrength: f.signalStrength,
        soilHealthScore: f.soilHealthScore,
        npkN: f.npk.n,
        npkP: f.npk.p,
        npkK: f.npk.k,
        pumpOn: f.pumpOn,
        autoIrrigation: f.autoIrrigation,
        moistureThreshold: f.moistureThreshold,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function addSensorReadingDoc(
  uid: string,
  fieldId: string,
  reading: Omit<SensorReadingRecord, 'id'>
): Promise<string> {
  const safeFieldId = sanitizeId(fieldId);
  const readingId = sanitizeId(`rd-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`);
  const path = `fields/${safeFieldId}/readings/${readingId}`;
  try {
    await setDoc(doc(db, 'fields', safeFieldId, 'readings', readingId), {
      ownerId: uid,
      fieldId: safeFieldId,
      moisture: reading.moisture,
      ph: reading.ph,
      temperature: reading.temperature,
      humidity: reading.humidity,
      microbialActivity: reading.microbialActivity,
      npkN: reading.npkN,
      npkP: reading.npkP,
      npkK: reading.npkK,
      batteryLevel: reading.batteryLevel,
      signalStrength: reading.signalStrength,
      source: reading.source,
      recordedAtMs: reading.recordedAtMs,
      createdAt: serverTimestamp(),
    });
    return readingId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateSensorReadingDoc(
  fieldId: string,
  readingId: string,
  patch: Partial<Omit<SensorReadingRecord, 'id' | 'fieldId'>>
): Promise<void> {
  const safeFieldId = sanitizeId(fieldId);
  const safeReadingId = sanitizeId(readingId);
  const path = `fields/${safeFieldId}/readings/${safeReadingId}`;
  try {
    await updateDoc(doc(db, 'fields', safeFieldId, 'readings', safeReadingId), patch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteSensorReadingDoc(fieldId: string, readingId: string): Promise<void> {
  const safeFieldId = sanitizeId(fieldId);
  const safeReadingId = sanitizeId(readingId);
  const path = `fields/${safeFieldId}/readings/${safeReadingId}`;
  try {
    await deleteDoc(doc(db, 'fields', safeFieldId, 'readings', safeReadingId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeToFieldReadings(
  uid: string,
  fieldId: string,
  onData: (readings: SensorReadingRecord[]) => void,
  onError: (err: Error) => void
) {
  const safeFieldId = sanitizeId(fieldId);
  const path = `fields/${safeFieldId}/readings`;
  const q = query(
    collection(db, 'fields', safeFieldId, 'readings'),
    where('ownerId', '==', uid),
    orderBy('recordedAtMs', 'desc'),
    limit(120)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: SensorReadingRecord[] = snap.docs.map((d) => {
        const raw = d.data();
        return {
          id: d.id,
          fieldId: String(raw.fieldId || safeFieldId),
          moisture: Number(raw.moisture ?? 48),
          ph: Number(raw.ph ?? 6.6),
          temperature: Number(raw.temperature ?? 26),
          humidity: Number(raw.humidity ?? 60),
          microbialActivity: Number(raw.microbialActivity ?? 40),
          npkN: Number(raw.npkN ?? 115),
          npkP: Number(raw.npkP ?? 48),
          npkK: Number(raw.npkK ?? 98),
          batteryLevel: Number(raw.batteryLevel ?? 88),
          signalStrength: Number(raw.signalStrength ?? 80),
          source:
            raw.source === 'manual' || raw.source === 'csv-upload' || raw.source === 'iot-probe'
              ? raw.source
              : 'iot-probe',
          recordedAtMs: Number(raw.recordedAtMs ?? Date.now()),
        };
      });
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (e) {
        onError(e as Error);
      }
    }
  );
}

export async function addActivityLogDoc(
  uid: string,
  fieldId: string,
  fieldName: string,
  message: string,
  category: ActivityEvent['category']
): Promise<string> {
  const safeFieldId = sanitizeId(fieldId);
  const logId = sanitizeId(`log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
  const path = `activityLogs/${logId}`;
  try {
    await setDoc(doc(db, 'activityLogs', logId), {
      ownerId: uid,
      fieldId: safeFieldId,
      fieldName: fieldName.slice(0, 80) || 'Field',
      message: message.slice(0, 240),
      category,
      createdAt: serverTimestamp(),
    });
    return logId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteActivityLogDoc(logId: string): Promise<void> {
  const safeId = sanitizeId(logId);
  const path = `activityLogs/${safeId}`;
  try {
    await deleteDoc(doc(db, 'activityLogs', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeToActivityLogs(
  uid: string,
  onData: (events: ActivityEvent[]) => void,
  onError: (err: Error) => void
) {
  const path = 'activityLogs';
  const q = query(
    collection(db, path),
    where('ownerId', '==', uid),
    orderBy('createdAt', 'desc'),
    limit(40)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: ActivityEvent[] = snap.docs.map((d) => {
        const raw = d.data();
        const ts = raw.createdAt instanceof Timestamp ? raw.createdAt.toDate() : new Date();
        return {
          id: d.id,
          fieldId: typeof raw.fieldId === 'string' ? raw.fieldId : undefined,
          time: ts.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }),
          message: String(raw.message || ''),
          category:
            raw.category === 'pump' || raw.category === 'sensor' || raw.category === 'alert'
              ? raw.category
              : 'sensor',
        };
      });
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (e) {
        onError(e as Error);
      }
    }
  );
}

// --- AI Agronomy Lab Firestore Persistence (chatMessages, analyzedDocs, decisionLogs) ---

export interface StoredChatMessage {
  id: string;
  fieldId: string;
  role: 'user' | 'assistant';
  content: string;
  usedGoogleSearch: boolean;
  time: string;
}

export interface StoredAnalyzedDoc {
  id: string;
  fieldId: string;
  fileName: string;
  mimeType: string;
  summary: string;
  riskLevel: 'Low' | 'Moderate' | 'High';
  keyFindings: string[];
  recommendedActions: string[];
  time: string;
}

export interface StoredDecisionLog {
  id: string;
  fieldId: string;
  subject: string;
  priorityRoute: string;
  severityScore: number;
  interventionProb: number;
  confidence: number;
  time: string;
}

export async function addChatMessageDoc(
  uid: string,
  fieldId: string,
  role: 'user' | 'assistant',
  content: string,
  usedGoogleSearch: boolean
): Promise<string> {
  const safeFieldId = sanitizeId(fieldId);
  const id = sanitizeId(`msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
  const path = `chatMessages/${id}`;
  try {
    await setDoc(doc(db, 'chatMessages', id), {
      ownerId: uid,
      fieldId: safeFieldId,
      role,
      content: content.slice(0, 4000) || '...',
      usedGoogleSearch: Boolean(usedGoogleSearch),
      createdAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export function subscribeToChatMessages(
  uid: string,
  onData: (msgs: StoredChatMessage[]) => void,
  onError: (err: Error) => void
) {
  const path = 'chatMessages';
  const q = query(
    collection(db, path),
    where('ownerId', '==', uid),
    orderBy('createdAt', 'asc'),
    limit(60)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: StoredChatMessage[] = snap.docs.map((d) => {
        const raw = d.data();
        const ts = raw.createdAt instanceof Timestamp ? raw.createdAt.toDate() : new Date();
        return {
          id: d.id,
          fieldId: String(raw.fieldId || 'north-field'),
          role: raw.role === 'user' ? 'user' : 'assistant',
          content: String(raw.content || ''),
          usedGoogleSearch: Boolean(raw.usedGoogleSearch),
          time: ts.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }),
        };
      });
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (e) {
        onError(e as Error);
      }
    }
  );
}

export async function deleteChatMessageDoc(messageId: string): Promise<void> {
  const safeId = sanitizeId(messageId);
  const path = `chatMessages/${safeId}`;
  try {
    await deleteDoc(doc(db, 'chatMessages', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function addAnalyzedDocRecord(
  uid: string,
  fieldId: string,
  docData: Omit<StoredAnalyzedDoc, 'id' | 'fieldId' | 'time'>
): Promise<string> {
  const safeFieldId = sanitizeId(fieldId);
  const id = sanitizeId(`doc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
  const path = `analyzedDocs/${id}`;
  try {
    await setDoc(doc(db, 'analyzedDocs', id), {
      ownerId: uid,
      fieldId: safeFieldId,
      fileName: docData.fileName.slice(0, 140) || 'document',
      mimeType: docData.mimeType.slice(0, 80) || 'text/plain',
      summary: docData.summary.slice(0, 2000) || 'Document analyzed.',
      riskLevel:
        docData.riskLevel === 'High' || docData.riskLevel === 'Moderate' ? docData.riskLevel : 'Low',
      keyFindings: (docData.keyFindings ?? []).slice(0, 10).map((s) => String(s).slice(0, 300)),
      recommendedActions: (docData.recommendedActions ?? [])
        .slice(0, 10)
        .map((s) => String(s).slice(0, 300)),
      createdAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export function subscribeToAnalyzedDocs(
  uid: string,
  onData: (docs: StoredAnalyzedDoc[]) => void,
  onError: (err: Error) => void
) {
  const path = 'analyzedDocs';
  const q = query(
    collection(db, path),
    where('ownerId', '==', uid),
    orderBy('createdAt', 'desc'),
    limit(25)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: StoredAnalyzedDoc[] = snap.docs.map((d) => {
        const raw = d.data();
        const ts = raw.createdAt instanceof Timestamp ? raw.createdAt.toDate() : new Date();
        return {
          id: d.id,
          fieldId: String(raw.fieldId || 'north-field'),
          fileName: String(raw.fileName || 'file'),
          mimeType: String(raw.mimeType || 'text/plain'),
          summary: String(raw.summary || ''),
          riskLevel:
            raw.riskLevel === 'High' || raw.riskLevel === 'Moderate' ? raw.riskLevel : 'Low',
          keyFindings: Array.isArray(raw.keyFindings) ? raw.keyFindings.map(String) : [],
          recommendedActions: Array.isArray(raw.recommendedActions)
            ? raw.recommendedActions.map(String)
            : [],
          time: ts.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }),
        };
      });
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (e) {
        onError(e as Error);
      }
    }
  );
}

export async function deleteAnalyzedDocRecord(docId: string): Promise<void> {
  const safeId = sanitizeId(docId);
  const path = `analyzedDocs/${safeId}`;
  try {
    await deleteDoc(doc(db, 'analyzedDocs', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function addDecisionLogRecord(
  uid: string,
  fieldId: string,
  record: Omit<StoredDecisionLog, 'id' | 'fieldId' | 'time'>
): Promise<string> {
  const safeFieldId = sanitizeId(fieldId);
  const id = sanitizeId(`dec-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
  const path = `decisionLogs/${id}`;
  try {
    await setDoc(doc(db, 'decisionLogs', id), {
      ownerId: uid,
      fieldId: safeFieldId,
      subject: record.subject.slice(0, 160) || 'Field Triage',
      priorityRoute: record.priorityRoute.slice(0, 60) || 'routine_monitoring',
      severityScore: Math.max(0, Math.min(4, Number(record.severityScore) || 0)),
      interventionProb: Math.max(0, Math.min(1, Number(record.interventionProb) || 0)),
      confidence: Math.max(0, Math.min(1, Number(record.confidence) || 0)),
      createdAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export function subscribeToDecisionLogs(
  uid: string,
  onData: (logs: StoredDecisionLog[]) => void,
  onError: (err: Error) => void
) {
  const path = 'decisionLogs';
  const q = query(
    collection(db, path),
    where('ownerId', '==', uid),
    orderBy('createdAt', 'desc'),
    limit(25)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: StoredDecisionLog[] = snap.docs.map((d) => {
        const raw = d.data();
        const ts = raw.createdAt instanceof Timestamp ? raw.createdAt.toDate() : new Date();
        return {
          id: d.id,
          fieldId: String(raw.fieldId || 'north-field'),
          subject: String(raw.subject || ''),
          priorityRoute: String(raw.priorityRoute || 'routine_monitoring'),
          severityScore: Number(raw.severityScore ?? 0),
          interventionProb: Number(raw.interventionProb ?? 0),
          confidence: Number(raw.confidence ?? 0),
          time: ts.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }),
        };
      });
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (e) {
        onError(e as Error);
      }
    }
  );
}

export async function deleteDecisionLogRecord(decisionId: string): Promise<void> {
  const safeId = sanitizeId(decisionId);
  const path = `decisionLogs/${safeId}`;
  try {
    await deleteDoc(doc(db, 'decisionLogs', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
