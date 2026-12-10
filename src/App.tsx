import React, { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  Activity,
  BarChart3,
  Box,
  Cloud,
  Database,
  Droplets,
  FlaskConical,
  Info,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  Sparkles,
  Sprout,
  X,
} from 'lucide-react';
import {
  ActivityEvent,
  AppModule,
  DEFAULT_USER,
  FieldProfile,
  INITIAL_FIELDS,
  UserProfile,
} from './data/agriData';
import {
  addActivityLogDoc,
  addAnalyzedDocRecord,
  addChatMessageDoc,
  addDecisionLogRecord,
  addSensorReadingDoc,
  auth,
  createFieldDoc,
  deleteActivityLogDoc,
  deleteAnalyzedDocRecord,
  deleteChatMessageDoc,
  deleteDecisionLogRecord,
  deleteFieldDoc,
  deleteSensorReadingDoc,
  loadFarmerProfile,
  seedStarterFieldsToCloud,
  signInWithGoogleFirebase,
  signOutFirebase,
  StoredAnalyzedDoc,
  StoredChatMessage,
  StoredDecisionLog,
  subscribeToActivityLogs,
  subscribeToAnalyzedDocs,
  subscribeToChatMessages,
  subscribeToDecisionLogs,
  subscribeToFieldReadings,
  subscribeToFields,
  updateFieldMetadataDoc,
  updateFieldPumpDoc,
  updateFieldSensorSnapshotDoc,
  updateSensorReadingDoc,
  upsertFarmerProfile,
} from './lib/firebase';
import {
  computeSoilHealthScore,
  evaluateAutoIrrigation,
  LiveWeatherData,
  SensorReadingRecord,
} from './utils/farmLogic';
import { ResilientImage, SmartKisanLogo } from './components/BrandMark';
import { LoginView } from './components/LoginView';
import { MonitoringView } from './components/MonitoringView';
import { IoTSensorsView } from './components/IoTSensorsView';
import { CropPredictionsView } from './components/CropPredictionsView';
import { IrrigationView } from './components/IrrigationView';
import { CropAdvisoryView } from './components/CropAdvisoryView';
import { FertilizerView } from './components/FertilizerView';
import { FieldDataManagerModal } from './components/FieldDataManagerModal';
import { Farm3DSceneView } from './components/Farm3DSceneView';
import { AIAgronomyLabView } from './components/AIAgronomyLabView';

const STORAGE_USER_KEY = 'smart_kisan_auth_user_v2';
const STORAGE_FIELDS_KEY = 'smart_kisan_local_fields_v2';

const INITIAL_ACTIVITIES: ActivityEvent[] = [
  { id: 'act-1', fieldId: 'north-field', time: '08:55 AM', message: 'Pump turned ON (Auto Mode)', category: 'pump' },
  { id: 'act-2', fieldId: 'north-field', time: '07:40 AM', message: 'Sensor data updated across North Field', category: 'sensor' },
  { id: 'act-3', fieldId: 'north-field', time: '06:30 AM', message: 'Pump turned OFF after target moisture reached', category: 'pump' },
];

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<UserProfile | null>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('autostart') === '1') {
        return { ...DEFAULT_USER, authMode: 'local' };
      }
      const saved = localStorage.getItem(STORAGE_USER_KEY);
      return saved ? (JSON.parse(saved) as UserProfile) : null;
    } catch {
      return null;
    }
  });

  const [activeModule, setActiveModule] = useState<AppModule>('monitoring');
  const [fields, setFields] = useState<FieldProfile[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_FIELDS_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as FieldProfile[];
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore
    }
    return INITIAL_FIELDS;
  });

  const [selectedFieldId, setSelectedFieldId] = useState<string>(INITIAL_FIELDS[0].id);
  const [readings, setReadings] = useState<SensorReadingRecord[]>([]);
  const [activities, setActivities] = useState<ActivityEvent[]>(INITIAL_ACTIVITIES);
  const [chatMessages, setChatMessages] = useState<StoredChatMessage[]>([]);
  const [analyzedDocs, setAnalyzedDocs] = useState<StoredAnalyzedDoc[]>([]);
  const [decisionLogs, setDecisionLogs] = useState<StoredDecisionLog[]>([]);
  const [sseConnected, setSseConnected] = useState<boolean>(false);
  const [cloudError, setCloudError] = useState<string | null>(null);

  const [weather, setWeather] = useState<LiveWeatherData | null>(null);
  const [weatherLoading, setWeatherLoading] = useState<boolean>(false);
  const [weatherError, setWeatherError] = useState<string | null>(null);

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [modalView, setModalView] = useState<'settings' | 'about' | null>(null);
  const [dataManagerOpen, setDataManagerOpen] = useState(false);

  const selectedField = fields.find((f) => f.id === selectedFieldId) ?? fields[0] ?? INITIAL_FIELDS[0];
  const isCloudSynced = Boolean(user?.authMode === 'firebase' && user?.uid);

  // Refs for stable SSE handler access without reconnecting EventSource
  const fieldsRef = useRef(fields);
  fieldsRef.current = fields;
  const userRef = useRef(user);
  userRef.current = user;
  const weatherRef = useRef(weather);
  weatherRef.current = weather;

  // Firebase Auth state subscription
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (fbUser && fbUser.emailVerified) {
        const baseProfile: UserProfile = {
          uid: fbUser.uid,
          name: fbUser.displayName || DEFAULT_USER.name,
          email: fbUser.email || DEFAULT_USER.email,
          farmName: DEFAULT_USER.farmName,
          role: DEFAULT_USER.role,
          avatarUrl: fbUser.photoURL || DEFAULT_USER.avatarUrl,
          authMode: 'firebase',
          defaultLatitude: DEFAULT_USER.defaultLatitude,
          defaultLongitude: DEFAULT_USER.defaultLongitude,
          defaultLocationLabel: DEFAULT_USER.defaultLocationLabel,
        };
        try {
          const stored = await loadFarmerProfile(fbUser.uid);
          const merged = { ...baseProfile, ...(stored ?? {}), uid: fbUser.uid, authMode: 'firebase' as const };
          setUser(merged);
          await upsertFarmerProfile(fbUser.uid, merged);
        } catch (err) {
          console.error('Profile sync error:', err);
          setUser(baseProfile);
        }
      }
      setAuthReady(true);
    });
    return unsub;
  }, []);

  // Persist local preview session and local fields
  useEffect(() => {
    try {
      if (user && user.authMode === 'local') {
        localStorage.setItem(STORAGE_USER_KEY, JSON.stringify(user));
      } else if (!user) {
        localStorage.removeItem(STORAGE_USER_KEY);
      }
    } catch {
      // ignore
    }
  }, [user]);

  useEffect(() => {
    if (!isCloudSynced) {
      try {
        localStorage.setItem(STORAGE_FIELDS_KEY, JSON.stringify(fields));
      } catch {
        // ignore
      }
    }
  }, [fields, isCloudSynced]);

  // Firestore real-time subscriptions when signed into Firebase
  const firebaseUid = isCloudSynced ? user?.uid ?? null : null;

  useEffect(() => {
    if (!authReady || !firebaseUid) return;
    setCloudError(null);
    const unsubFields = subscribeToFields(
      firebaseUid,
      INITIAL_FIELDS,
      (cloudFields) => {
        if (cloudFields.length > 0) {
          setFields(cloudFields);
          setSelectedFieldId((prev) =>
            cloudFields.some((f) => f.id === prev) ? prev : cloudFields[0].id
          );
        } else {
          setFields([]);
        }
      },
      (err) => setCloudError(err.message)
    );

    const unsubLogs = subscribeToActivityLogs(
      firebaseUid,
      (cloudLogs) => {
        setActivities(cloudLogs);
      },
      (err) => setCloudError(err.message)
    );

    const unsubChat = subscribeToChatMessages(
      firebaseUid,
      (cloudMsgs) => setChatMessages(cloudMsgs),
      (err) => setCloudError(err.message)
    );

    const unsubDocs = subscribeToAnalyzedDocs(
      firebaseUid,
      (cloudDocs) => setAnalyzedDocs(cloudDocs),
      (err) => setCloudError(err.message)
    );

    const unsubDecisions = subscribeToDecisionLogs(
      firebaseUid,
      (cloudDecs) => setDecisionLogs(cloudDecs),
      (err) => setCloudError(err.message)
    );

    return () => {
      unsubFields();
      unsubLogs();
      unsubChat();
      unsubDocs();
      unsubDecisions();
    };
  }, [authReady, firebaseUid]);

  useEffect(() => {
    if (!authReady || !firebaseUid || !selectedField?.id) return;
    const unsubReadings = subscribeToFieldReadings(
      firebaseUid,
      selectedField.id,
      (cloudReadings) => {
        setReadings((prev) => {
          const otherFields = prev.filter((r) => r.fieldId !== selectedField.id);
          return [...cloudReadings, ...otherFields];
        });
      },
      (err) => setCloudError(err.message)
    );
    return unsubReadings;
  }, [authReady, firebaseUid, selectedField?.id]);

  // Live Open-Meteo Weather Fetch whenever field coordinates change
  const fetchLiveWeather = useCallback(async (lat: number, lon: number) => {
    setWeatherLoading(true);
    setWeatherError(null);
    try {
      const res = await fetch(`/api/weather?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}`);
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Weather service unavailable.');
      }
      setWeather(data.weather as LiveWeatherData);
    } catch (err: unknown) {
      setWeatherError(err instanceof Error ? err.message : 'Unable to reach Open-Meteo.');
    } finally {
      setWeatherLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!user || !selectedField) return;
    fetchLiveWeather(selectedField.latitude, selectedField.longitude);
  }, [user, selectedField?.id, selectedField?.latitude, selectedField?.longitude, fetchLiveWeather]);

  const formatNow = () =>
    new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });

  const recordActivity = useCallback(
    async (fieldId: string, fieldName: string, message: string, category: ActivityEvent['category']) => {
      const currentUser = userRef.current;
      if (currentUser?.authMode === 'firebase' && currentUser.uid) {
        try {
          await addActivityLogDoc(currentUser.uid, fieldId, fieldName, message, category);
          return;
        } catch (err) {
          console.error('Activity log cloud write error:', err);
        }
      }
      setActivities((prev) => [
        { id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`, fieldId, time: formatNow(), message, category },
        ...prev,
      ]);
    },
    []
  );

  // Process an incoming live IoT reading (updates snapshot, checks auto-irrigation, syncs to Firestore)
  const applyIncomingSensorReading = useCallback(
    async (reading: SensorReadingRecord, persistToCloud: boolean) => {
      setReadings((prev) => {
        if (prev.some((r) => r.id === reading.id)) return prev;
        return [reading, ...prev].slice(0, 250);
      });

      const targetField = fieldsRef.current.find((f) => f.id === reading.fieldId);
      if (!targetField) return;

      const autoEval = evaluateAutoIrrigation({
        autoIrrigation: targetField.autoIrrigation,
        moisture: reading.moisture,
        moistureThreshold: targetField.moistureThreshold,
        rainfallRiskLevel: weatherRef.current?.rainfallRisk.level,
        currentlyPumpOn: targetField.pumpOn,
      });

      const nextPumpOn = autoEval.shouldTrigger
        ? true
        : autoEval.shouldStop
        ? false
        : targetField.pumpOn;

      const nextHealth = computeSoilHealthScore({
        moisture: reading.moisture,
        ph: reading.ph,
        npkN: reading.npkN,
        npkP: reading.npkP,
        npkK: reading.npkK,
      });

      setFields((prev) =>
        prev.map((f) =>
          f.id === targetField.id
            ? {
                ...f,
                soilTemp: reading.temperature,
                soilMoisture: reading.moisture,
                phLevel: reading.ph,
                humidity: reading.humidity,
                microbialActivity: reading.microbialActivity,
                batteryLevel: reading.batteryLevel,
                signalStrength: reading.signalStrength,
                soilHealthScore: nextHealth,
                pumpOn: nextPumpOn,
                npk: { n: reading.npkN, p: reading.npkP, k: reading.npkK },
              }
            : f
        )
      );

      if (autoEval.shouldTrigger || autoEval.shouldStop) {
        await recordActivity(targetField.id, targetField.name, autoEval.reason, 'pump');
      } else {
        await recordActivity(
          targetField.id,
          targetField.name,
          `Live ${reading.source} reading: ${reading.moisture}% moisture, pH ${reading.ph}`,
          'sensor'
        );
      }

      const currentUser = userRef.current;
      if (persistToCloud && currentUser?.authMode === 'firebase' && currentUser.uid) {
        try {
          await addSensorReadingDoc(currentUser.uid, targetField.id, {
            fieldId: targetField.id,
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
          });
          await updateFieldSensorSnapshotDoc(targetField.id, {
            soilTemp: reading.temperature,
            soilMoisture: reading.moisture,
            phLevel: reading.ph,
            microbialActivity: reading.microbialActivity,
            humidity: reading.humidity,
            batteryLevel: reading.batteryLevel,
            signalStrength: reading.signalStrength,
            soilHealthScore: nextHealth,
            npkN: reading.npkN,
            npkP: reading.npkP,
            npkK: reading.npkK,
            pumpOn: nextPumpOn,
          });
        } catch (err) {
          console.error('Failed to sync SSE reading to Firestore:', err);
        }
      }
    },
    [recordActivity]
  );

  // Live Server-Sent Events (SSE) subscription for real IoT probes
  useEffect(() => {
    if (!user) return;
    const es = new EventSource('/api/sensors/stream');

    es.onopen = () => setSseConnected(true);
    es.onerror = () => setSseConnected(false);

    es.addEventListener('init', (evt) => {
      try {
        const parsed = JSON.parse((evt as MessageEvent).data) as { readings?: SensorReadingRecord[] };
        if (Array.isArray(parsed.readings) && parsed.readings.length > 0) {
          setReadings((prev) => {
            const ids = new Set(prev.map((r) => r.id));
            const merged = [...prev];
            for (const r of parsed.readings!) {
              if (!ids.has(r.id)) merged.push(r);
            }
            return merged.sort((a, b) => b.recordedAtMs - a.recordedAtMs).slice(0, 250);
          });
        }
      } catch {
        // ignore parse error
      }
    });

    es.addEventListener('reading', (evt) => {
      try {
        const rec = JSON.parse((evt as MessageEvent).data) as SensorReadingRecord;
        applyIncomingSensorReading(rec, true);
      } catch {
        // ignore
      }
    });

    es.addEventListener('readings_batch', (evt) => {
      try {
        const batch = JSON.parse((evt as MessageEvent).data) as SensorReadingRecord[];
        if (Array.isArray(batch)) {
          batch.forEach((rec) => applyIncomingSensorReading(rec, false));
        }
      } catch {
        // ignore
      }
    });

    es.addEventListener('reading_updated', (evt) => {
      try {
        const updated = JSON.parse((evt as MessageEvent).data) as SensorReadingRecord;
        setReadings((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      } catch {
        // ignore
      }
    });

    es.addEventListener('reading_deleted', (evt) => {
      try {
        const payload = JSON.parse((evt as MessageEvent).data) as { id: string };
        setReadings((prev) => prev.filter((r) => r.id !== payload.id));
      } catch {
        // ignore
      }
    });

    return () => {
      es.close();
      setSseConnected(false);
    };
  }, [user, applyIncomingSensorReading]);

  // --- Pump & Automation Handlers ---
  const handleTogglePump = async () => {
    const next = !selectedField.pumpOn;
    setFields((prev) => prev.map((f) => (f.id === selectedField.id ? { ...f, pumpOn: next } : f)));
    if (isCloudSynced) {
      await updateFieldPumpDoc(selectedField.id, {
        pumpOn: next,
        autoIrrigation: selectedField.autoIrrigation,
        moistureThreshold: selectedField.moistureThreshold,
      });
    }
    await recordActivity(
      selectedField.id,
      selectedField.name,
      next ? `Pump turned ON manually (${selectedField.name})` : `Pump turned OFF (${selectedField.name})`,
      'pump'
    );
  };

  const handleToggleAutoIrrigation = async () => {
    const next = !selectedField.autoIrrigation;
    setFields((prev) =>
      prev.map((f) => (f.id === selectedField.id ? { ...f, autoIrrigation: next } : f))
    );
    if (isCloudSynced) {
      await updateFieldPumpDoc(selectedField.id, {
        pumpOn: selectedField.pumpOn,
        autoIrrigation: next,
        moistureThreshold: selectedField.moistureThreshold,
      });
    }
    await recordActivity(
      selectedField.id,
      selectedField.name,
      next
        ? `Auto Irrigation enabled for moisture < ${selectedField.moistureThreshold}%`
        : 'Auto Irrigation paused',
      'pump'
    );
  };

  const handleUpdateThreshold = async (threshold: number) => {
    setFields((prev) =>
      prev.map((f) => (f.id === selectedField.id ? { ...f, moistureThreshold: threshold } : f))
    );
    if (isCloudSynced) {
      await updateFieldPumpDoc(selectedField.id, {
        pumpOn: selectedField.pumpOn,
        autoIrrigation: selectedField.autoIrrigation,
        moistureThreshold: threshold,
      });
    }
  };

  const handleRunIrrigationNow = async () => {
    const nextMoisture = Math.min(72, Number((selectedField.soilMoisture + 2.5).toFixed(1)));
    setFields((prev) =>
      prev.map((f) =>
        f.id === selectedField.id ? { ...f, pumpOn: true, soilMoisture: nextMoisture } : f
      )
    );
    if (isCloudSynced) {
      await updateFieldPumpDoc(selectedField.id, {
        pumpOn: true,
        autoIrrigation: selectedField.autoIrrigation,
        moistureThreshold: selectedField.moistureThreshold,
        soilMoisture: nextMoisture,
      });
    }
    await recordActivity(
      selectedField.id,
      selectedField.name,
      `20 mm irrigation cycle triggered for ${selectedField.name}`,
      'pump'
    );
  };

  // --- Full CRUD Handlers for Fields, Sensor Readings, and Activity Logs ---
  const handleCreateField = async (input: {
    name: string;
    crop: string;
    acres: number;
    soilType: string;
    latitude: number;
    longitude: number;
    locationLabel: string;
    moistureThreshold: number;
  }) => {
    const slug = `${input.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 24)}-${Date.now().toString(36)}`;
    const template = INITIAL_FIELDS[0];
    const newField: FieldProfile = {
      ...template,
      id: slug,
      ...input,
      pumpOn: false,
      autoIrrigation: true,
    };

    if (isCloudSynced && user?.uid) {
      const createdId = await createFieldDoc(user.uid, newField);
      setSelectedFieldId(createdId);
      await recordActivity(createdId, newField.name, `Added field "${newField.name}" (${newField.crop})`, 'sensor');
    } else {
      setFields((prev) => [...prev, newField]);
      setSelectedFieldId(newField.id);
      await recordActivity(newField.id, newField.name, `Added field "${newField.name}" (${newField.crop})`, 'sensor');
    }
  };

  const handleUpdateField = async (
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
  ) => {
    setFields((prev) => prev.map((f) => (f.id === fieldId ? { ...f, ...patch } : f)));
    if (isCloudSynced) {
      await updateFieldMetadataDoc(fieldId, patch);
    }
    await recordActivity(fieldId, patch.name, `Updated field settings for "${patch.name}"`, 'sensor');
  };

  const handleUpdateFieldCoords = async (
    fieldId: string,
    coords: { latitude: number; longitude: number; locationLabel: string }
  ) => {
    const target = fields.find((f) => f.id === fieldId);
    if (!target) return;
    await handleUpdateField(fieldId, {
      name: target.name,
      crop: target.crop,
      acres: target.acres,
      soilType: target.soilType,
      moistureThreshold: target.moistureThreshold,
      ...coords,
    });
    await fetchLiveWeather(coords.latitude, coords.longitude);
  };

  const handleDeleteField = async (fieldId: string) => {
    if (isCloudSynced) {
      await deleteFieldDoc(fieldId);
    }
    setFields((prev) => {
      const remaining = prev.filter((f) => f.id !== fieldId);
      if (selectedFieldId === fieldId && remaining.length > 0) {
        setSelectedFieldId(remaining[0].id);
      }
      return remaining;
    });
  };

  const handleUploadReadings = async (
    fieldId: string,
    rows: Omit<SensorReadingRecord, 'id'>[]
  ) => {
    // Also push to backend batch ingest so SSE broadcasts to connected tabs
    const res = await fetch('/api/sensors/ingest-batch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ readings: rows }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Batch ingest failed.');
    }

    if (isCloudSynced && user?.uid) {
      for (const r of rows) {
        await addSensorReadingDoc(user.uid, fieldId, r);
      }
    }

    const latest = rows[rows.length - 1];
    if (latest) {
      const target = fields.find((f) => f.id === fieldId);
      if (target) {
        await recordActivity(
          fieldId,
          target.name,
          `Uploaded ${rows.length} sensor readings to ${target.name}`,
          'sensor'
        );
      }
    }
  };

  const handleUpdateReading = async (
    fieldId: string,
    readingId: string,
    patch: Partial<Omit<SensorReadingRecord, 'id' | 'fieldId'>>
  ) => {
    setReadings((prev) => prev.map((r) => (r.id === readingId ? { ...r, ...patch } : r)));
    if (isCloudSynced) {
      await updateSensorReadingDoc(fieldId, readingId, patch);
    }
    await fetch(`/api/sensors/readings/${encodeURIComponent(readingId)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    }).catch(() => {});
  };

  const handleDeleteReading = async (fieldId: string, readingId: string) => {
    setReadings((prev) => prev.filter((r) => r.id !== readingId));
    if (isCloudSynced) {
      await deleteSensorReadingDoc(fieldId, readingId);
    }
    await fetch(`/api/sensors/readings/${encodeURIComponent(readingId)}`, {
      method: 'DELETE',
    }).catch(() => {});
  };

  const handleDeleteActivity = async (logId: string) => {
    setActivities((prev) => prev.filter((a) => a.id !== logId));
    if (isCloudSynced) {
      await deleteActivityLogDoc(logId);
    }
  };

  // --- AI Agronomy Lab Persistence Handlers (Firestore synced when signed in, local state in preview) ---
  const handleSaveChatMessage = async (
    fieldId: string,
    role: 'user' | 'assistant',
    content: string,
    usedGoogleSearch: boolean
  ) => {
    if (isCloudSynced && user?.uid) {
      await addChatMessageDoc(user.uid, fieldId, role, content, usedGoogleSearch);
      return;
    }
    setChatMessages((prev) => [
      ...prev,
      {
        id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        fieldId,
        role,
        content,
        usedGoogleSearch,
        time: formatNow(),
      },
    ]);
  };

  const handleDeleteChatMessage = async (messageId: string) => {
    setChatMessages((prev) => prev.filter((m) => m.id !== messageId));
    if (isCloudSynced) {
      await deleteChatMessageDoc(messageId);
    }
  };

  const handleSaveAnalyzedDoc = async (
    fieldId: string,
    docData: Omit<StoredAnalyzedDoc, 'id' | 'fieldId' | 'time'>
  ) => {
    if (isCloudSynced && user?.uid) {
      await addAnalyzedDocRecord(user.uid, fieldId, docData);
      return;
    }
    setAnalyzedDocs((prev) => [
      {
        id: `doc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        fieldId,
        ...docData,
        time: formatNow(),
      },
      ...prev,
    ]);
  };

  const handleDeleteAnalyzedDoc = async (docId: string) => {
    setAnalyzedDocs((prev) => prev.filter((d) => d.id !== docId));
    if (isCloudSynced) {
      await deleteAnalyzedDocRecord(docId);
    }
  };

  const handleSaveDecisionLog = async (
    fieldId: string,
    record: Omit<StoredDecisionLog, 'id' | 'fieldId' | 'time'>
  ) => {
    if (isCloudSynced && user?.uid) {
      await addDecisionLogRecord(user.uid, fieldId, record);
      return;
    }
    setDecisionLogs((prev) => [
      {
        id: `dec-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        fieldId,
        ...record,
        time: formatNow(),
      },
      ...prev,
    ]);
  };

  const handleDeleteDecisionLog = async (decisionId: string) => {
    setDecisionLogs((prev) => prev.filter((d) => d.id !== decisionId));
    if (isCloudSynced) {
      await deleteDecisionLogRecord(decisionId);
    }
  };

  const handleLogout = async () => {
    if (isCloudSynced) {
      await signOutFirebase();
    }
    setUser(null);
  };

  const handleSwitchToCloudSync = async () => {
    try {
      const fbUser = await signInWithGoogleFirebase();
      const nextProfile: UserProfile = {
        uid: fbUser.uid,
        name: fbUser.displayName || user?.name || DEFAULT_USER.name,
        email: fbUser.email || DEFAULT_USER.email,
        farmName: user?.farmName || DEFAULT_USER.farmName,
        role: user?.role || DEFAULT_USER.role,
        avatarUrl: fbUser.photoURL || DEFAULT_USER.avatarUrl,
        authMode: 'firebase',
        defaultLatitude: selectedField.latitude,
        defaultLongitude: selectedField.longitude,
        defaultLocationLabel: selectedField.locationLabel,
      };
      setUser(nextProfile);
      await upsertFarmerProfile(fbUser.uid, nextProfile);
      setModalView(null);
    } catch (err: unknown) {
      setCloudError(err instanceof Error ? err.message : 'Google Cloud Sync sign-in failed.');
    }
  };

  if (!user) {
    return <LoginView onLogin={(loggedInUser) => setUser(loggedInUser)} />;
  }

  const navItems: { id: AppModule; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'monitoring', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'iot', label: 'IoT Sensors', icon: Activity },
    { id: 'twin3d', label: '3D Digital Twin', icon: Box },
    { id: 'ailab', label: 'AI Agronomy Lab', icon: Sparkles },
    { id: 'predictions', label: 'Crop Predictions', icon: BarChart3 },
    { id: 'irrigation', label: 'Irrigation Support', icon: Droplets },
    { id: 'advisory', label: 'Crop Advisory', icon: Sprout },
    { id: 'fertilizer', label: 'Fertilizer Advisor', icon: FlaskConical },
  ];

  return (
    <div className="min-h-screen flex bg-[#F4F7F5] text-[#0F2418]">
      {/* Deep Forest Green Left Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-[#0A4A28] text-white select-none">
        <div className="px-5 py-6 border-b border-white/10">
          <SmartKisanLogo size={36} lightText />
          <p className="mt-1.5 text-[11px] text-emerald-200/80 font-medium">
            AgriSense Precision Suite
          </p>
        </div>

        <nav aria-label="Primary modules" className="flex-1 px-3 py-5 space-y-1.5 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeModule === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveModule(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[#1D9D4B] text-white shadow-sm font-semibold'
                    : 'text-emerald-100/85 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}

          <div className="pt-4 mt-4 border-t border-white/10 space-y-1">
            <button
              type="button"
              onClick={() => setDataManagerOpen(true)}
              className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium text-emerald-100/85 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
            >
              <Database className="w-4 h-4 shrink-0" />
              <span>Data Manager</span>
            </button>
            <button
              type="button"
              onClick={() => setModalView('settings')}
              className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium text-emerald-100/85 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
            >
              <Settings className="w-4 h-4 shrink-0" />
              <span>Settings</span>
            </button>
            <button
              type="button"
              onClick={() => setModalView('about')}
              className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium text-emerald-100/85 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
            >
              <Info className="w-4 h-4 shrink-0" />
              <span>About</span>
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium text-emerald-100/85 hover:bg-rose-500/20 hover:text-rose-100 transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4 shrink-0" />
              <span>Logout</span>
            </button>
          </div>
        </nav>

        <div className="px-5 py-5 border-t border-white/10 text-center space-y-1">
          <Sprout className="w-6 h-6 text-emerald-300 mx-auto mb-1" />
          <p className="font-display text-sm font-semibold text-white">Grow Smarter</p>
          <p className="text-xs text-emerald-200/80">
            {isCloudSynced ? 'Firestore Cloud Sync On' : 'Local Preview Mode'}
          </p>
        </div>
      </aside>

      {/* Mobile Top Header & Drawer */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        <header className="lg:hidden sticky top-0 z-30 bg-[#0A4A28] text-white px-4 py-3 flex items-center justify-between shadow-sm">
          <SmartKisanLogo size={30} lightText />
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setDataManagerOpen(true)}
              aria-label="Open Data Manager"
              className="p-2 rounded-lg hover:bg-white/10 cursor-pointer"
            >
              <Database className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="p-2 rounded-lg hover:bg-white/10 cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
          </div>
        </header>

        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <div
              className="fixed inset-0 bg-black/50"
              onClick={() => setMobileMenuOpen(false)}
              aria-hidden="true"
            />
            <div className="relative z-10 w-72 max-w-[80vw] bg-[#0A4A28] text-white h-full flex flex-col p-4">
              <div className="flex items-center justify-between pb-4 border-b border-white/10">
                <SmartKisanLogo size={32} lightText />
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Close navigation menu"
                  className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <nav className="flex-1 py-4 space-y-1.5 overflow-y-auto">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const active = activeModule === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setActiveModule(item.id);
                        setMobileMenuOpen(false);
                      }}
                      className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium cursor-pointer ${
                        active ? 'bg-[#1D9D4B] text-white font-semibold' : 'text-emerald-100 hover:bg-white/10'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </nav>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  handleLogout();
                }}
                className="flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium text-rose-100 hover:bg-rose-500/20 cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>Logout</span>
              </button>
            </div>
          </div>
        )}

        {/* Active Module Viewport */}
        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto space-y-4">
          {cloudError && (
            <div role="alert" className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-2.5 text-xs text-amber-900 flex items-center justify-between gap-2">
              <span className="truncate">Cloud sync notice: {cloudError}</span>
              <button
                type="button"
                onClick={() => setCloudError(null)}
                className="font-semibold underline cursor-pointer shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          {isCloudSynced && fields.length === 0 && (
            <div className="rounded-2xl bg-white border border-emerald-200 p-6 flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900">
                  Welcome to Smart Kisan Cloud Sync
                </h2>
                <p className="text-xs text-slate-600 mt-1">
                  Your Firestore workspace is ready. Seed 3 starter farm fields or create your first custom field in the Data Manager.
                </p>
              </div>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => user.uid && seedStarterFieldsToCloud(user.uid, INITIAL_FIELDS)}
                  className="px-4 py-2 rounded-lg bg-[#167F39] hover:bg-[#11642D] text-white text-xs font-semibold cursor-pointer"
                >
                  Seed Starter Fields
                </button>
                <button
                  type="button"
                  onClick={() => setDataManagerOpen(true)}
                  className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  Add Custom Field
                </button>
              </div>
            </div>
          )}

          {activeModule === 'monitoring' && (
            <MonitoringView
              field={selectedField}
              fields={fields.length > 0 ? fields : INITIAL_FIELDS}
              onSelectField={setSelectedFieldId}
              user={user}
              pumpOn={selectedField.pumpOn}
              autoIrrigation={selectedField.autoIrrigation}
              onTogglePump={handleTogglePump}
              onToggleAutoIrrigation={handleToggleAutoIrrigation}
              onUpdateThreshold={handleUpdateThreshold}
              onRunIrrigationNow={handleRunIrrigationNow}
              activities={activities}
              onDeleteActivity={handleDeleteActivity}
              readings={readings}
              sseConnected={sseConnected}
              isCloudSynced={isCloudSynced}
              weather={weather}
              onOpenDataManager={() => setDataManagerOpen(true)}
            />
          )}

          {activeModule === 'iot' && (
            <IoTSensorsView
              field={selectedField}
              fields={fields.length > 0 ? fields : INITIAL_FIELDS}
              onSelectField={setSelectedFieldId}
              readings={readings}
              sseConnected={sseConnected}
              onOpenDataManager={() => setDataManagerOpen(true)}
            />
          )}

          {activeModule === 'predictions' && <CropPredictionsView field={selectedField} />}

          {activeModule === 'irrigation' && (
            <IrrigationView
              field={selectedField}
              fields={fields.length > 0 ? fields : INITIAL_FIELDS}
              onSelectField={setSelectedFieldId}
              onRunIrrigationNow={handleRunIrrigationNow}
              onUpdateFieldCoords={handleUpdateFieldCoords}
              weather={weather}
              weatherLoading={weatherLoading}
              weatherError={weatherError}
              onRefreshWeather={() => fetchLiveWeather(selectedField.latitude, selectedField.longitude)}
            />
          )}

          {activeModule === 'advisory' && (
            <CropAdvisoryView user={user} field={selectedField} weather={weather} />
          )}

          {activeModule === 'fertilizer' && <FertilizerView />}

          {activeModule === 'twin3d' && (
            <Farm3DSceneView
              field={selectedField}
              fields={fields.length > 0 ? fields : INITIAL_FIELDS}
              onSelectField={setSelectedFieldId}
              onTogglePump={handleTogglePump}
              weather={weather}
            />
          )}

          {activeModule === 'ailab' && (
            <AIAgronomyLabView
              field={selectedField}
              fields={fields.length > 0 ? fields : INITIAL_FIELDS}
              weather={weather}
              activities={activities}
              isCloudSynced={isCloudSynced}
              chatMessages={chatMessages}
              analyzedDocs={analyzedDocs}
              decisionLogs={decisionLogs}
              onSaveChatMessage={handleSaveChatMessage}
              onDeleteChatMessage={handleDeleteChatMessage}
              onSaveAnalyzedDoc={handleSaveAnalyzedDoc}
              onDeleteAnalyzedDoc={handleDeleteAnalyzedDoc}
              onSaveDecisionLog={handleSaveDecisionLog}
              onDeleteDecisionLog={handleDeleteDecisionLog}
            />
          )}
        </main>
      </div>

      {/* Upload / Create / Update / Delete Data Manager Modal */}
      <FieldDataManagerModal
        isOpen={dataManagerOpen}
        onClose={() => setDataManagerOpen(false)}
        fields={fields}
        selectedField={selectedField}
        readings={readings}
        isCloudSynced={isCloudSynced}
        onCreateField={handleCreateField}
        onUpdateField={handleUpdateField}
        onDeleteField={handleDeleteField}
        onUploadReadings={handleUploadReadings}
        onUpdateReading={handleUpdateReading}
        onDeleteReading={handleDeleteReading}
        onSeedCloudFields={
          user.uid ? () => seedStarterFieldsToCloud(user.uid!, INITIAL_FIELDS) : undefined
        }
      />

      {/* Settings / About Modal */}
      {modalView && (
        <div
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-slate-900">
                {modalView === 'settings' ? 'Farm Workspace Settings' : 'About Smart Kisan'}
              </h3>
              <button
                type="button"
                onClick={() => setModalView(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {modalView === 'settings' ? (
              <div className="space-y-4 text-sm">
                <div className="flex items-center gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <ResilientImage
                    src={user.avatarUrl}
                    alt={user.name}
                    className="w-11 h-11 rounded-full object-cover"
                  />
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900 truncate">{user.name}</p>
                    <p className="text-xs text-slate-500 truncate">{user.email}</p>
                    <p className="text-[11px] font-semibold text-emerald-700 mt-0.5">
                      {isCloudSynced ? 'Connected to Firebase Firestore' : 'Local Preview Storage'}
                    </p>
                  </div>
                </div>

                <div>
                  <label htmlFor="settings-farm-name" className="block text-xs font-semibold text-slate-600 mb-1">
                    Active Farm Name
                  </label>
                  <input
                    id="settings-farm-name"
                    type="text"
                    value={user.farmName}
                    onChange={(e) => setUser({ ...user, farmName: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>

                {!isCloudSynced && (
                  <button
                    type="button"
                    onClick={handleSwitchToCloudSync}
                    className="w-full py-2.5 px-4 rounded-lg bg-[#111315] hover:bg-[#1E2226] text-white text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Cloud className="w-4 h-4 text-emerald-400" />
                    <span>Sign in with Google to Enable Cloud Sync</span>
                  </button>
                )}

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={async () => {
                      if (isCloudSynced && user.uid) {
                        await upsertFarmerProfile(user.uid, user);
                      }
                      setModalView(null);
                    }}
                    className="px-4 py-2 rounded-lg bg-[#167F39] text-white text-xs font-semibold cursor-pointer"
                  >
                    Save Preferences
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3 text-sm text-slate-600 leading-relaxed">
                <SmartKisanLogo size={36} />
                <p>
                  Smart Kisan unifies Open-Meteo live weather forecasting, real-time IoT probe
                  ingestion over Server-Sent Events (SSE), Firebase Firestore cross-device sync,
                  web-grounded commodity market rates, and weather-aware AI crop advisory.
                </p>
                <button
                  type="button"
                  onClick={() => setModalView(null)}
                  className="w-full py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold cursor-pointer"
                >
                  Close
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
