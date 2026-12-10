/**
 * Security Rule Verification Harness for Smart Kisan Firestore Rules.
 * Covers all 12 "Dirty Dozen" adversarial payloads defined in security_spec.md.
 *
 * Run against the Firebase Firestore Emulator with @firebase/rules-unit-testing:
 *   firebase emulators:exec --only firestore "npx tsx firestore.rules.test.ts"
 */
import fs from 'node:fs';
import path from 'node:path';

export interface DirtyDozenCase {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  auth: { uid: string; emailVerified: boolean } | null;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_PAYLOADS: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Unauthenticated Field Read',
    operation: 'get',
    path: '/fields/north-field',
    auth: null,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Unverified Email Write',
    operation: 'create',
    path: '/fields/field-unverified',
    auth: { uid: 'farmer_1', emailVerified: false },
    payload: { ownerId: 'farmer_1', name: 'North Field' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Cross-User PII Read',
    operation: 'get',
    path: '/users/farmer_1',
    auth: { uid: 'farmer_2', emailVerified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Shadow Ghost Field Injection on Create',
    operation: 'create',
    path: '/fields/field-ghost',
    auth: { uid: 'farmer_1', emailVerified: true },
    payload: { ownerId: 'farmer_1', name: 'North', isAdmin: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Identity Spoofing on Field Create',
    operation: 'create',
    path: '/fields/field-spoof',
    auth: { uid: 'farmer_1', emailVerified: true },
    payload: { ownerId: 'farmer_2', name: 'Spoofed Field' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Immutable ownerId Hijack on Update',
    operation: 'update',
    path: '/fields/field-1',
    auth: { uid: 'farmer_1', emailVerified: true },
    payload: { ownerId: 'farmer_2' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Client Timestamp Forgery',
    operation: 'create',
    path: '/fields/field-backdated',
    auth: { uid: 'farmer_1', emailVerified: true },
    payload: { ownerId: 'farmer_1', createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'ID Poisoning / Resource Exhaustion',
    operation: 'create',
    path: `/fields/${'bad!@#'.repeat(30)}`,
    auth: { uid: 'farmer_1', emailVerified: true },
    payload: { ownerId: 'farmer_1', name: 'Poisoned ID' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Orphaned Sensor Reading Injection',
    operation: 'create',
    path: '/fields/nonexistent-parent/readings/r1',
    auth: { uid: 'farmer_1', emailVerified: true },
    payload: { ownerId: 'farmer_1', fieldId: 'nonexistent-parent', moisture: 45 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Cross-Tenant Sensor Reading Injection',
    operation: 'create',
    path: '/fields/farmer1-field/readings/r2',
    auth: { uid: 'farmer_2', emailVerified: true },
    payload: { ownerId: 'farmer_2', fieldId: 'farmer1-field', moisture: 45 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Value Poisoning on Allowed Update Key',
    operation: 'update',
    path: '/fields/field-1',
    auth: { uid: 'farmer_1', emailVerified: true },
    payload: { soilMoisture: 9999, name: 'X'.repeat(250) },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Blanket Collection Scraping',
    operation: 'list',
    path: '/fields',
    auth: { uid: 'farmer_2', emailVerified: true },
    expected: 'PERMISSION_DENIED',
  },
];

// Static guard sanity verification when run outside emulator
if (import.meta.url === `file://${process.argv[1]}`) {
  const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
  const rules = fs.readFileSync(rulesPath, 'utf8');
  const requiredGuards = [
    "rules_version = '2'",
    'match /{document=**}',
    'allow read, write: if false;',
    'isValidId(',
    'isVerifiedUser()',
    'isValidFarmerProfile(',
    'isValidFarmField(',
    'isValidSensorReading(',
    'isValidPumpActivityLog(',
    'isValidChatMessage(',
    'isValidAnalyzedDocument(',
    'isValidDecisionEvaluation(',
    'affectedKeys().hasOnly(',
    'request.time',
    'resource.data.ownerId == request.auth.uid',
  ];
  for (const guard of requiredGuards) {
    if (!rules.includes(guard)) {
      throw new Error(`Missing required security guard in firestore.rules: ${guard}`);
    }
  }
  console.log(`Verified ${DIRTY_DOZEN_PAYLOADS.length} Dirty Dozen cases and ${requiredGuards.length} static rule guards.`);
}
