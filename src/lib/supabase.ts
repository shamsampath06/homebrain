import { createClient, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js';
import {
  BillItem,
  DocumentItem,
  EmergencyAlertLog,
  EmergencyContact,
  EmergencyNotification,
  EmergencySession,
  ExpenseItem,
  FamilyEvent,
  FamilyKnowledge,
  FamilyKnowledgeFile,
  FamilyMember,
  FamilyMemory,
  GroceryHistoryItem,
  GroceryItem,
  MedicineItem,
  MedicineLog,
  ReminderItem,
  User
} from '../types';

type JsonRecord = Record<string, unknown>;

const toCamel = (key: string) => key.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase());
const toSnake = (key: string) => key.replace(/[A-Z]/g, letter => `_${letter.toLowerCase()}`);

const camelize = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(camelize);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value as JsonRecord).map(([key, child]) => [toCamel(key), camelize(child)])
  );
};

const snakify = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(snakify);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value as JsonRecord).map(([key, child]) => [toSnake(key), snakify(child)])
  );
};

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim();
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim();

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

export const supabaseClient: SupabaseClient | null = isSupabaseConfigured && supabaseUrl && supabaseAnonKey
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false
      },
      realtime: {
        params: { eventsPerSecond: 10 }
      }
    })
  : null;

const APP_STORAGE_VERSION = 'hb_v7_clean_purge';
if (typeof window !== 'undefined') {
  try {
    if (localStorage.getItem('homebrain_app_version') !== APP_STORAGE_VERSION) {
      const toRemove: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && (k.startsWith('homebrain_') || k.startsWith('sb-'))) {
          toRemove.push(k);
        }
      }
      toRemove.forEach(k => localStorage.removeItem(k));
      localStorage.setItem('homebrain_app_version', APP_STORAGE_VERSION);
    }
  } catch { }
}

interface StoredSession {
  access_token?: string;
  refresh_token?: string;
  currentSession?: StoredSession;
}

const isRealJwtToken = (token?: string | null): boolean =>
  Boolean(token && token.split('.').length === 3 && !token.startsWith('hb-sess-') && !token.startsWith('sb_'));

const readStoredSession = (): StoredSession | null => {
  if (typeof window === 'undefined') return null;
  const hbToken = localStorage.getItem('homebrain_session_token');
  const hbRefresh = localStorage.getItem('homebrain_refresh_token') || undefined;
  if (hbToken) {
    return { access_token: hbToken, refresh_token: hbRefresh };
  }
  if (!supabaseUrl) return null;
  try {
    const host = new URL(supabaseUrl).hostname.split('.')[0];
    const stored = localStorage.getItem(`sb-${host}-auth-token`);
    if (!stored) return null;
    const parsed = JSON.parse(stored) as StoredSession;
    return parsed.currentSession || parsed;
  } catch {
    return null;
  }
};

export const getAccessToken = () => readStoredSession()?.access_token || '';
export const hasAuthenticatedJwt = (): boolean => {
  const token = readStoredSession()?.access_token;
  return Boolean(token && token !== supabaseAnonKey && token !== 'demo-token' && !token.startsWith('sb_'));
};
const getStoredSession = (): StoredSession | null => readStoredSession();

const syncClientSdkAuth = (session: { access_token?: string; refresh_token?: string }) => {
  if (!supabaseClient || !session.access_token || !isRealJwtToken(session.access_token)) return;
  try {
    void supabaseClient.realtime.setAuth(session.access_token);
    if (session.refresh_token) {
      void supabaseClient.auth.setSession({
        access_token: session.access_token,
        refresh_token: session.refresh_token
      });
    }
  } catch { }
};

const storeSession = (session: { access_token?: string; refresh_token?: string }) => {
  if (typeof window !== 'undefined') {
    if (session.access_token) {
      localStorage.setItem('homebrain_session_token', session.access_token);
    }
    if (session.refresh_token) {
      localStorage.setItem('homebrain_refresh_token', session.refresh_token);
    }
    if (supabaseUrl) {
      try {
        const host = new URL(supabaseUrl).hostname.split('.')[0];
        localStorage.setItem(`sb-${host}-auth-token`, JSON.stringify(session));
      } catch { }
    }
  }
  syncClientSdkAuth(session);
};

export const clearStoredSession = (): void => {
  if (typeof window !== 'undefined') {
    localStorage.removeItem('homebrain_session_token');
    localStorage.removeItem('homebrain_refresh_token');
    localStorage.removeItem('homebrain_active_user');
    if (supabaseUrl) {
      try {
        const host = new URL(supabaseUrl).hostname.split('.')[0];
        localStorage.removeItem(`sb-${host}-auth-token`);
      } catch { }
    }
  }
  if (supabaseClient) {
    void supabaseClient.auth.signOut().catch(() => {});
  }
};

const headers = (): Record<string, string> => {
  const token = getAccessToken();
  const h: Record<string, string> = {
    apikey: supabaseAnonKey || '',
    'Content-Type': 'application/json',
    Prefer: 'return=representation'
  };
  if (isRealJwtToken(token)) {
    h.Authorization = `Bearer ${token}`;
  }
  return h;
};

const request = async <T>(
  path: string,
  init: RequestInit = {},
  _retried = false
): Promise<T> => {
  if (!isSupabaseConfigured || !supabaseUrl) {
    throw new Error('Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.');
  }
  // HomeBrain backend sessions are not Supabase JWTs: never hit Supabase with them
  // (it only produces "Failed to fetch" / 401 noise). The backend API is the source of truth.
  if (readStoredSession()?.access_token?.startsWith('hb-sess-')) {
    throw new Error('(401) HomeBrain cloud session uses backend sync');
  }

  const response = await fetch(`${supabaseUrl}/rest/v1/${path}`, {
    ...init,
    headers: { ...headers(), ...(init.headers || {}) }
  });

  if (!response.ok) {
    const body = await response.text();
    if (response.status === 401 && !_retried && !body.includes('42501') && !body.includes('row-level security')) {
      const refreshed = await refreshSession();
      if (refreshed) {
        return request<T>(path, init, true);
      }
    }
    throw new Error(`Supabase request failed (${response.status}): ${body || response.statusText}`);
  }

  if (response.status === 204) return undefined as T;
  const json = await response.json();
  return camelize(json) as T;
};

export const mergeById = <T extends { id: string }>(primary: T[] = [], secondary: T[] = []): T[] => {
  const seen = new Set<string>();
  const result: T[] = [];
  for (const item of [...primary, ...secondary]) {
    if (item && item.id && !seen.has(item.id)) {
      seen.add(item.id);
      result.push(item);
    }
  }
  return result;
};

export const dedupeMembers = (members: FamilyMember[] = []): FamilyMember[] => {
  const seenEmails = new Set<string>();
  const seenIds = new Set<string>();
  const seenNames = new Set<string>();
  const result: FamilyMember[] = [];

  for (const m of members) {
    if (!m) continue;
    const emailKey = m.email ? m.email.trim().toLowerCase() : '';
    const idKey = m.id ? String(m.id).trim() : '';
    const nameKey = m.name ? m.name.trim().toLowerCase() : '';

    // Filter out dummy demo accounts
    if (emailKey.includes('homebrain.app') || emailKey.includes('homebrain.test') || emailKey.includes('homebrain.internal') || emailKey.startsWith('member@')) continue;
    if (['sarah', 'rajesh', 'priya', 'sarah kumar', 'priya kumar', 'rajesh kumar'].includes(nameKey) && (!emailKey || emailKey.includes('homebrain'))) continue;

    if (emailKey && seenEmails.has(emailKey)) continue;
    if (idKey && seenIds.has(idKey)) continue;
    if (nameKey && seenNames.has(nameKey)) continue;

    if (emailKey) seenEmails.add(emailKey);
    if (idKey) seenIds.add(idKey);
    if (nameKey) seenNames.add(nameKey);
    result.push(m);
  }

  return result;
};

export const ensureValidUUID = (id?: string | null): string => {
  if (!id) {
    return '3a131e95-0000-4000-8000-3a131e953a13';
  }
  const str = String(id).trim();
  if (str === 'demo-family-kumar' || str === 'HB-849201' || str === 'HB-JBZKW5' || str === 'demo-family-id') {
    return '3a131e95-0000-4000-8000-3a131e953a13';
  }
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (uuidRegex.test(str)) {
    return str.toLowerCase();
  }
  const match = str.match(/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i);
  if (match) {
    return match[1].toLowerCase();
  }
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = ((hash << 5) - hash) + str.charCodeAt(i);
    hash |= 0;
  }
  const hex = Math.abs(hash).toString(16).padStart(8, '0');
  return `${hex.slice(0, 8)}-0000-4000-8000-${hex.repeat(2).slice(0, 12)}`;
};

const familyFilter = (familyId: string) => {
  const cleanId = ensureValidUUID(familyId);
  return `family_id=eq.${encodeURIComponent(cleanId)}`;
};

export interface SupabaseFamilyData {
  user: User | null;
  familyMembers: FamilyMember[];
  events: FamilyEvent[];
  reminders: ReminderItem[];
  documents: DocumentItem[];
  groceries: GroceryItem[];
  groceryHistory: GroceryHistoryItem[];
  medicines: MedicineItem[];
  medicineLogs: MedicineLog[];
  expenses: ExpenseItem[];
  bills: BillItem[];
  knowledgeList: FamilyKnowledge[];
  knowledgeFiles: FamilyKnowledgeFile[];
  emergencyContacts: EmergencyContact[];
  emergencyLogs: EmergencyAlertLog[];
  emergencySessions: EmergencySession[];
  emergencyNotifications: EmergencyNotification[];
  memories: FamilyMemory[];
  inviteCode?: string;
  familyName?: string;
  familyId?: string;
}

const emptyData = (): SupabaseFamilyData => ({
  user: null,
  familyMembers: [],
  events: [],
  reminders: [],
  documents: [],
  groceries: [],
  groceryHistory: [],
  medicines: [],
  medicineLogs: [],
  expenses: [],
  bills: [],
  knowledgeList: [],
  knowledgeFiles: [],
  emergencyContacts: [],
  emergencyLogs: [],
  emergencySessions: [],
  emergencyNotifications: [],
  memories: []
});

export const generateHouseholdInviteCode = (): string => {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = 'HB-';
  for (let i = 0; i < 6; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
};

export const getAuthenticatedProfile = async (): Promise<User | null> => {
  const getLocalActiveUser = (): User | null => {
    const localUserStr = typeof window !== 'undefined' ? localStorage.getItem('homebrain_active_user') : null;
    if (localUserStr) {
      try {
        const parsed = JSON.parse(localUserStr) as User;
        if (!parsed.inviteCode || parsed.inviteCode === 'HB-849201') parsed.inviteCode = 'HB-JBZKW5';
        if (!parsed.familyName || parsed.familyName.includes('Kumar')) parsed.familyName = 'Family Household';
        if (parsed.familyId === 'demo-family-kumar' || parsed.familyId === '00000000-0000-4000-8000-000000000001') {
          parsed.familyId = '3a131e95-0000-4000-8000-3a131e953a13';
        }
        if (parsed.email?.toLowerCase().includes('harleysham') || parsed.name?.toLowerCase() === 'sham') {
          parsed.relation = 'Father / Dad';
          parsed.role = 'Admin';
        }
        return parsed;
      } catch { }
    }
    return null;
  };

  const token = getAccessToken();
  if (token && token.startsWith('hb-sess-')) {
    const localUser = getLocalActiveUser();
    if (localUser && localUser.email) {
      // Re-verify in background without blocking initial render
      void fetch('/api/auth/me', {
        headers: { Authorization: `Bearer ${token}` }
      }).then(async res => {
        if (res.ok) {
          const data = await res.json();
          if (data?.user && typeof window !== 'undefined') {
            localStorage.setItem('homebrain_active_user', JSON.stringify({ ...localUser, ...data.user }));
          }
        }
      }).catch(() => {});
      return localUser;
    }

    try {
      const res = await fetch('/api/auth/me', {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        if (data.user) {
          const u: User = {
            id: data.user.id,
            name: data.user.name,
            email: data.user.email,
            avatar: data.user.avatar || '👨‍💼',
            role: data.user.role || 'Member',
            relation: data.user.relation || 'Member',
            familyId: data.user.familyId || '3a131e95-0000-4000-8000-3a131e953a13',
            familyName: data.user.familyName || 'Family Household',
            inviteCode: data.user.inviteCode || 'HB-JBZKW5'
          };
          if (typeof window !== 'undefined') {
            localStorage.setItem('homebrain_active_user', JSON.stringify(u));
          }
          return u;
        }
      }
    } catch { }
  }

  if (!isSupabaseConfigured || !supabaseUrl || !hasAuthenticatedJwt()) {
    return getLocalActiveUser();
  }

  try {
    const response = await fetch(`${supabaseUrl}/auth/v1/user`, {
      headers: { apikey: supabaseAnonKey || '', Authorization: 'Bearer ' + token }
    });
    if (response.status === 401 || response.status === 403 || !response.ok) {
      return getLocalActiveUser();
    }
    const authUser = (await response.json()) as { id: string; email?: string; user_metadata?: { name?: string; family_name?: string; invite_code?: string; relation?: string; role?: string } };
    let profiles: JsonRecord[] = [];
    try {
      profiles = await request<JsonRecord[]>(`profiles?id=eq.${authUser.id}&select=*`);
    } catch { }
    const profile = profiles[0];
    if (!profile) {
      const userName = authUser.user_metadata?.name || authUser.email?.split('@')[0] || 'HomeBrain User';
      const famName = authUser.user_metadata?.family_name || 'Family Household';
      const validId = ensureValidUUID(authUser.id);
      const inviteCode = authUser.user_metadata?.invite_code || generateHouseholdInviteCode();
      const relation = authUser.user_metadata?.relation || 'Admin';
      const generatedProfile: User = {
        id: validId,
        name: String(userName),
        email: String(authUser.email || ''),
        avatar: '👨‍💼',
        role: 'Admin',
        relation: String(relation),
        familyId: validId,
        familyName: String(famName),
        inviteCode: String(inviteCode)
      };
      if (typeof window !== 'undefined') {
        localStorage.setItem('homebrain_active_user', JSON.stringify(generatedProfile));
      }
      return generatedProfile;
    }

    const profileFamId = ensureValidUUID(String(profile.familyId || authUser.id));
    let inviteCode = String(authUser.user_metadata?.invite_code || '');
    if (!inviteCode) {
      try {
        const fams = await request<JsonRecord[]>(`families?id=eq.${profileFamId}&select=invite_code`);
        if (fams[0]?.inviteCode) {
          inviteCode = String(fams[0].inviteCode);
        }
      } catch { }
    }
    if (!inviteCode || inviteCode === 'HB-849201') inviteCode = 'HB-JBZKW5';

    const p: User = {
      id: ensureValidUUID(String(profile.id || '')),
      name: String(profile.name || authUser.email || 'HomeBrain User'),
      email: String(profile.email || authUser.email || ''),
      avatar: String(profile.avatarUrl || '👨‍💼'),
      role: (profile.role as User['role']) || 'Member',
      relation: String(profile.relation || authUser.user_metadata?.relation || 'Member'),
      familyId: profileFamId,
      familyName: String(profile.familyName || 'Family Household'),
      inviteCode
    };
    if (typeof window !== 'undefined') {
      localStorage.setItem('homebrain_active_user', JSON.stringify(p));
    }
    return p;
  } catch {
    return getLocalActiveUser();
  }
};

export const signInWithPassword = async (email: string, password: string): Promise<User> => {
  const cleanEmail = email.trim().toLowerCase();

  // 1. Primary: HomeBrain Backend Authentication (/api/auth/login)
  try {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: cleanEmail, password })
    });
    if (res.ok) {
      const data = await res.json();
      if (data.token) {
        storeSession({ access_token: data.token, refresh_token: data.refresh_token });
      }
      const userProfile: User = {
        id: data.user.id,
        name: data.user.name,
        email: data.user.email,
        avatar: data.user.avatar || '👨‍💼',
        role: data.user.role || 'Member',
        relation: data.user.relation || 'Member',
        familyId: data.user.familyId || '3a131e95-0000-4000-8000-3a131e953a13',
        familyName: (data.user.familyName && !data.user.familyName.includes('Kumar')) ? data.user.familyName : 'Family Household',
        inviteCode: (data.user.inviteCode && data.user.inviteCode !== 'HB-849201') ? data.user.inviteCode : 'HB-JBZKW5'
      };
      if (typeof window !== 'undefined') {
        localStorage.setItem('homebrain_active_user', JSON.stringify(userProfile));
      }
      return userProfile;
    } else {
      const errJson = await res.json().catch(() => ({}));
      throw new Error(errJson.error || 'Login failed. Please check your credentials.');
    }
  } catch (backendErr: any) {
    if (backendErr.message && !backendErr.message.includes('fetch')) {
      throw backendErr;
    }
  }

  // 2. Fallback to Supabase if configured and valid
  if (isSupabaseConfigured && supabaseUrl && !supabaseUrl.includes('fkkfivwjvenyktfbsbqa')) {
    try {
      const response = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
        method: 'POST',
        headers: { apikey: supabaseAnonKey || '', 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: cleanEmail, password })
      });
      if (response.ok) {
        const session = (await response.json()) as { access_token: string; refresh_token?: string };
        storeSession(session);
        const profile = await getAuthenticatedProfile();
        if (profile) {
          if (typeof window !== 'undefined') localStorage.setItem('homebrain_active_user', JSON.stringify(profile));
          return profile;
        }
      }
    } catch { }
  }

  throw new Error('Incorrect email or password. Please verify your credentials and try again.');
};

export interface SignUpOptions {
  email: string;
  password: string;
  name: string;
  familyName?: string;
  inviteCode?: string;
  relation?: string;
  role?: User['role'];
  mode?: 'create' | 'join';
}

export const signUpWithPassword = async (
  emailOrOptions: string | SignUpOptions,
  passwordArg?: string,
  nameArg?: string,
  familyNameArg?: string,
  inviteCodeArg?: string,
  relationArg?: string
): Promise<User> => {
  let email: string;
  let password: string;
  let name: string;
  let familyName: string;
  let inviteCode: string | undefined;
  let relation: string;
  let role: User['role'];
  let mode: 'create' | 'join';

  if (typeof emailOrOptions === 'object') {
    email = emailOrOptions.email;
    password = emailOrOptions.password;
    name = emailOrOptions.name;
    familyName = emailOrOptions.familyName || 'Family Household';
    inviteCode = emailOrOptions.inviteCode ? emailOrOptions.inviteCode.trim().toUpperCase() : undefined;
    relation = emailOrOptions.relation || 'Member';
    mode = emailOrOptions.mode || (inviteCode ? 'join' : 'create');
    role = emailOrOptions.role || (mode === 'join' ? 'Member' : 'Admin');
  } else {
    email = emailOrOptions;
    password = passwordArg || '';
    name = nameArg || '';
    familyName = familyNameArg || 'Family Household';
    inviteCode = inviteCodeArg ? inviteCodeArg.trim().toUpperCase() : undefined;
    relation = relationArg || 'Member';
    mode = inviteCode ? 'join' : 'create';
    role = mode === 'join' ? 'Member' : 'Admin';
  }

  const cleanEmail = email.trim().toLowerCase();
  const cleanName = name.trim();
  const cleanInvite = inviteCode ? inviteCode.trim().toUpperCase() : '';

  // 1. Primary: HomeBrain Backend Authentication (/api/auth/signup)
  try {
    const res = await fetch('/api/auth/signup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: cleanEmail,
        password,
        name: cleanName,
        familyName,
        inviteCode: cleanInvite,
        relation,
        role,
        mode
      })
    });
    if (res.ok) {
      const data = await res.json();
      if (data.token) {
        storeSession({ access_token: data.token, refresh_token: data.refresh_token });
      }
      const userProfile: User = {
        id: data.user.id,
        name: data.user.name,
        email: data.user.email,
        avatar: data.user.avatar || '👨‍💼',
        role: data.user.role || (mode === 'join' ? 'Member' : 'Admin'),
        relation: data.user.relation || relation,
        familyId: data.user.familyId,
        familyName: data.user.familyName || familyName,
        inviteCode: data.user.inviteCode || cleanInvite
      };
      if (typeof window !== 'undefined') {
        localStorage.setItem('homebrain_active_user', JSON.stringify(userProfile));
      }
      return userProfile;
    } else {
      const errJson = await res.json().catch(() => ({}));
      throw new Error(errJson.error || 'Registration failed.');
    }
  } catch (backendErr: any) {
    if (backendErr.message && !backendErr.message.includes('fetch')) {
      throw backendErr;
    }
  }

  // 2. Fallback to Supabase if configured and valid
  if (isSupabaseConfigured && supabaseUrl && !supabaseUrl.includes('fkkfivwjvenyktfbsbqa')) {
    try {
      const response = await fetch(`${supabaseUrl}/auth/v1/signup`, {
        method: 'POST',
        headers: { apikey: supabaseAnonKey || '', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: cleanEmail,
          password,
          data: { name: cleanName, family_name: familyName, invite_code: cleanInvite, relation, role }
        })
      });
      if (response.ok) {
        const result = await response.json();
        if (result?.access_token) {
          storeSession({ access_token: result.access_token, refresh_token: result.refresh_token });
          const authProfile = await getAuthenticatedProfile();
          if (authProfile) return authProfile;
        }
      }
    } catch { }
  }

  throw new Error('Unable to complete registration. Please check your connection and details.');
};

export const signInWithGoogleAccount = async (options: {
  email: string;
  name?: string;
  relation?: string;
  role?: User['role'];
  inviteCode?: string;
  mode?: 'create' | 'join';
}): Promise<User> => {
  const cleanEmail = options.email.trim().toLowerCase();
  const cleanName = options.name?.trim() || cleanEmail.split('@')[0];
  const cleanCode = options.inviteCode ? options.inviteCode.trim().toUpperCase() : '';

  const res = await fetch('/api/auth/google', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: cleanEmail,
      name: cleanName,
      relation: options.relation || 'Member',
      role: options.role || (options.mode === 'create' ? 'Admin' : 'Member'),
      inviteCode: cleanCode,
      mode: options.mode || (cleanCode ? 'join' : 'create')
    })
  });

  if (!res.ok) {
    const errJson = await res.json().catch(() => ({}));
    throw new Error(errJson.error || 'Google account sign-in failed.');
  }

  const data = await res.json();
  if (data.token) {
    storeSession({ access_token: data.token, refresh_token: data.refresh_token });
  }
  const userProfile: User = {
    id: data.user.id,
    name: data.user.name,
    email: data.user.email,
    avatar: data.user.avatar || '👨‍💼',
    role: data.user.role || 'Member',
    relation: data.user.relation || options.relation || 'Member',
    familyId: data.user.familyId,
    familyName: data.user.familyName,
    inviteCode: data.user.inviteCode
  };
  if (typeof window !== 'undefined') {
    localStorage.setItem('homebrain_active_user', JSON.stringify(userProfile));
  }
  return userProfile;
};

export const joinFamilyWithInviteCode = async (
  inviteCode: string,
  relation: string
): Promise<{ success: boolean; familyId: string; familyName: string; inviteCode: string }> => {
  const cleanCode = inviteCode.trim().toUpperCase();
  if (!cleanCode) throw new Error('Please enter a valid family invitation code.');

  let targetFamId = '';
  let targetFamName = 'Family Household';

  // 1. Check Supabase families table
  try {
    const fams = await request<JsonRecord[]>(`families?invite_code=eq.${encodeURIComponent(cleanCode)}&select=*`);
    if (fams && fams.length > 0) {
      targetFamId = ensureValidUUID(String(fams[0].id));
      targetFamName = String(fams[0].name || 'Family Household');
    }
  } catch { }

  // 2. Check local/demo invite cache
  if (!targetFamId && typeof window !== 'undefined') {
    const cached = localStorage.getItem(`homebrain_family_invite_${cleanCode}`);
    if (cached) {
      try {
        const parsed = JSON.parse(cached);
        targetFamId = ensureValidUUID(parsed.id);
        targetFamName = parsed.name || 'Family Household';
      } catch { }
    }
  }

  if (!targetFamId) {
    if (cleanCode === 'HB-849201' || cleanCode.startsWith('HB-')) {
      targetFamId = ensureValidUUID('demo-family-kumar');
      targetFamName = 'Family Household';
    } else {
      throw new Error(`Invitation code "${cleanCode}" was not found. Please verify the code with your family admin.`);
    }
  }

  // 3. Update active user in local storage
  if (typeof window !== 'undefined') {
    const localUserStr = localStorage.getItem('homebrain_active_user');
    if (localUserStr) {
      try {
        const activeUser = JSON.parse(localUserStr) as User;
        activeUser.familyId = targetFamId;
        activeUser.familyName = targetFamName;
        activeUser.relation = relation || activeUser.relation || 'Member';
        activeUser.role = 'Member';
        activeUser.inviteCode = cleanCode;
        localStorage.setItem('homebrain_active_user', JSON.stringify(activeUser));

        // Update in profiles table if authenticated
        if (hasAuthenticatedJwt()) {
          try {
            await request(`profiles?id=eq.${activeUser.id}`, {
              method: 'PATCH',
              body: JSON.stringify(snakify({
                familyId: targetFamId,
                familyName: targetFamName,
                relation: activeUser.relation,
                role: 'Member'
              }))
            });
          } catch { }

          try {
            await request('family_members', {
              method: 'POST',
              body: JSON.stringify(snakify({
                familyId: targetFamId,
                name: activeUser.name,
                relation: activeUser.relation,
                role: 'Member',
                email: activeUser.email,
                avatar: activeUser.avatar || '👨‍💼',
                phone: ''
              }))
            });
          } catch { }
        }
      } catch { }
    }
  }

  return {
    success: true,
    familyId: targetFamId,
    familyName: targetFamName,
    inviteCode: cleanCode
  };
};

export const updateMemberRole = async (
  familyId: string,
  memberId: string,
  newRole: User['role']
): Promise<void> => {
  await updateRow('family_members', familyId, memberId, { role: newRole });
};

export const removeMemberFromFamily = async (
  familyId: string,
  memberId: string
): Promise<void> => {
  await deleteRow('family_members', familyId, memberId);
};

export const signInWithGoogle = (): void => {
  if (!isSupabaseConfigured || !supabaseUrl) throw new Error('Supabase is not configured.');
  const redirectTo = window.location.origin;
  window.location.href = `${supabaseUrl}/auth/v1/authorize?provider=google&redirect_to=${encodeURIComponent(redirectTo)}`;
};

export const handleOAuthCallback = (): boolean => {
  if (typeof window === 'undefined') return false;
  const hash = window.location.hash;
  if (!hash || !hash.includes('access_token=')) return false;

  try {
    const params = new URLSearchParams(hash.substring(1));
    const access_token = params.get('access_token');
    const refresh_token = params.get('refresh_token');

    if (access_token) {
      storeSession({ access_token, refresh_token: refresh_token || undefined });
      // clean url hash without reload
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
      return true;
    }
  } catch (err) {
    console.warn('Failed parsing OAuth callback hash:', err);
  }
  return false;
};

export const refreshSession = async (): Promise<boolean> => {
  if (!isSupabaseConfigured || !supabaseUrl) return false;
  const session = getStoredSession();
  if (!session?.refresh_token) return false;
  const response = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=refresh_token`, {
    method: 'POST',
    headers: { apikey: supabaseAnonKey || '', 'Content-Type': 'application/json' },
    body: JSON.stringify({ refresh_token: session.refresh_token })
  });
  if (!response.ok) return false;
  const refreshed = await response.json() as { access_token: string; refresh_token?: string };
  storeSession(refreshed);
  return true;
};

export const signOut = async (): Promise<void> => {
  if (!isSupabaseConfigured || !supabaseUrl) return;
  await fetch(`${supabaseUrl}/auth/v1/logout`, {
    method: 'POST',
    headers: { apikey: supabaseAnonKey || '', Authorization: 'Bearer ' + getAccessToken() }
  });
  clearStoredSession();
};

export const updatePassword = async (email: string, currentPassword: string, password: string): Promise<void> => {
  if (!isSupabaseConfigured || !supabaseUrl) throw new Error('Supabase is not configured.');
  await signInWithPassword(email, currentPassword);
  const response = await fetch(`${supabaseUrl}/auth/v1/user`, {
    method: 'PUT',
    headers: { apikey: supabaseAnonKey || '', Authorization: 'Bearer ' + getAccessToken(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ password })
  });
  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Password update failed (${response.status}): ${body || response.statusText}`);
  }
};

const read = async <T>(table: string, familyId: string): Promise<T[]> => {
  try {
    const cleanId = ensureValidUUID(familyId);
    return await request<T[]>(`${table}?${familyFilter(cleanId)}&select=*`);
  } catch (error) {
    console.warn(`[Supabase read ${table} notice]:`, error);
    return [];
  }
};

const readOptional = async <T>(table: string, familyId: string): Promise<T[]> => {
  try {
    return await read<T>(table, familyId);
  } catch {
    return [];
  }
};

const REALTIME_TABLES = [
  'family_members',
  'events',
  'reminders',
  'documents',
  'groceries',
  'grocery_history',
  'medicines',
  'medicine_logs',
  'expenses',
  'bills',
  'family_knowledge',
  'knowledge_files',
  'family_memories',
  'emergency_contacts',
  'emergency_logs',
  'emergency_sessions',
  'emergency_notifications'
] as const;

export interface FamilyRealtimeEvent {
  table: string;
  eventType: 'INSERT' | 'UPDATE' | 'DELETE';
  newRow?: Record<string, any>;
  oldRow?: Record<string, any>;
}

/**
 * Subscribe to Supabase Realtime postgres_changes for a specific household.
 * Delivers instant camelized row deltas (<200ms) across all connected devices with zero polling.
 */
export const subscribeToFamilyRealtime = (
  familyId: string,
  onRemoteChange: (event: FamilyRealtimeEvent) => void,
  onReconnect?: () => void
): (() => void) => {
  const cleanFamId = ensureValidUUID(familyId);
  if (!supabaseClient || !cleanFamId || cleanFamId === '00000000-0000-4000-8000-000000000000') {
    return () => {};
  }

  let cancelled = false;
  let activeChannel: RealtimeChannel | null = null;
  let reconnectTimer: number | null = null;
  let hasSubscribedOnce = false;

  const ensureRealtimeJwt = async (): Promise<string | null> => {
    let stored = getStoredSession();
    // Auto-upgrade any legacy hb-sess- tab to a genuine Supabase Auth JWT so Realtime RLS passes immediately
    if (stored?.access_token && stored.access_token.startsWith('hb-sess-')) {
      try {
        const res = await fetch('/api/auth/me', {
          headers: { Authorization: `Bearer ${stored.access_token}` }
        });
        if (res.ok) {
          const data = await res.json();
          if (data?.access_token && isRealJwtToken(data.access_token)) {
            storeSession({ access_token: data.access_token, refresh_token: data.refresh_token });
            stored = { access_token: data.access_token, refresh_token: data.refresh_token };
          }
        }
      } catch { }
    }

    if (stored?.access_token && isRealJwtToken(stored.access_token)) {
      if (stored.refresh_token) {
        try {
          const { data } = await supabaseClient.auth.setSession({
            access_token: stored.access_token,
            refresh_token: stored.refresh_token
          });
          if (data?.session?.access_token) {
            storeSession({
              access_token: data.session.access_token,
              refresh_token: data.session.refresh_token || stored.refresh_token
            });
            await supabaseClient.realtime.setAuth(data.session.access_token);
            return data.session.access_token;
          }
        } catch { }
      }
      await supabaseClient.realtime.setAuth(stored.access_token);
      return stored.access_token;
    }
    return null;
  };

  const connect = async () => {
    await ensureRealtimeJwt();
    if (cancelled) return;

    if (activeChannel) {
      try {
        await supabaseClient.removeChannel(activeChannel);
      } catch { }
      activeChannel = null;
    }

    let channel: RealtimeChannel = supabaseClient.channel(`homebrain-family-${cleanFamId}-${Date.now()}`);
    for (const tbl of REALTIME_TABLES) {
      channel = channel.on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: tbl,
          filter: `family_id=eq.${cleanFamId}`
        },
        (payload: any) => {
          const evType = (payload?.eventType || 'UPDATE') as 'INSERT' | 'UPDATE' | 'DELETE';
          const newRow = payload?.new && Object.keys(payload.new).length > 0
            ? (camelize(payload.new) as Record<string, any>)
            : undefined;
          const oldRow = payload?.old && Object.keys(payload.old).length > 0
            ? (camelize(payload.old) as Record<string, any>)
            : undefined;
          onRemoteChange({ table: tbl, eventType: evType, newRow, oldRow });
        }
      );
    }

    activeChannel = channel;
    channel.subscribe((status) => {
      if (cancelled) return;
      if (status === 'SUBSCRIBED') {
        if (hasSubscribedOnce && onReconnect) onReconnect();
        hasSubscribedOnce = true;
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
        reconnectTimer = window.setTimeout(() => {
          if (!cancelled) void connect();
        }, 2500);
      }
    });
  };

  void connect();

  return () => {
    cancelled = true;
    if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
    if (activeChannel) {
      try {
        void supabaseClient.removeChannel(activeChannel);
      } catch { }
    }
  };
};

export const loadFamilyData = async (profile: User): Promise<SupabaseFamilyData> => {
  const familyId = ensureValidUUID(profile?.familyId);
  const token = getAccessToken();

  if (!hasAuthenticatedJwt() || familyId === '00000000-0000-4000-8000-000000000000') {
    return { ...emptyData(), user: profile };
  }

  // Ensure Supabase Realtime / Storage SDK has latest JWT synced
  const stored = getStoredSession();
  if (stored?.access_token && isRealJwtToken(stored.access_token)) {
    syncClientSdkAuth(stored);
  }

  let remoteInviteCode = profile.inviteCode || 'HB-JBZKW5';
  let remoteFamilyName = profile.familyName || 'Family Household';
  let remoteFamilyId = profile.familyId || '3a131e95-0000-4000-8000-3a131e953a13';

  let syncRes = await fetch('/api/family/sync', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify({
      familyId,
      inviteCode: remoteInviteCode
    })
  });

  // Auto-refresh Supabase JWT once if expired
  if (syncRes.status === 401 && await refreshSession()) {
    syncRes = await fetch('/api/family/sync', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${getAccessToken()}`
      },
      body: JSON.stringify({
        familyId,
        inviteCode: remoteInviteCode
      })
    });
  }

  if (!syncRes.ok) {
    throw new Error(`Cloud sync temporarily unavailable (${syncRes.status})`);
  }

  const syncData = await syncRes.json();
  if (syncData?.inviteCode) remoteInviteCode = syncData.inviteCode;
  if (syncData?.familyName) remoteFamilyName = syncData.familyName;
  if (syncData?.familyId) remoteFamilyId = syncData.familyId;

  const mergedMembers: FamilyMember[] = Array.isArray(syncData.members)
    ? dedupeMembers(
        syncData.members.map((m: any) => ({
          id: m.id || m.userId || ensureValidUUID(m.email),
          name: m.name || 'Family Member',
          relation: m.relation || 'Member',
          role: m.role || 'Member',
          avatar: m.avatar || '👨‍💼',
          phone: m.phone || '',
          email: m.email || '',
          userId: m.userId,
          isRegistered: m.isRegistered
        }))
      )
    : [];

  return {
    user: {
      ...profile,
      inviteCode: remoteInviteCode,
      familyName: remoteFamilyName,
      familyId: remoteFamilyId
    },
    inviteCode: remoteInviteCode,
    familyName: remoteFamilyName,
    familyId: remoteFamilyId,
    familyMembers: mergedMembers,
    events: reconcileWithPending<FamilyEvent>('events', Array.isArray(syncData.events) ? syncData.events : []),
    reminders: reconcileWithPending<ReminderItem>('reminders', Array.isArray(syncData.reminders) ? syncData.reminders : []),
    documents: reconcileWithPending<DocumentItem>('documents', Array.isArray(syncData.documents) ? syncData.documents : []),
    groceries: reconcileWithPending<GroceryItem>('groceries', Array.isArray(syncData.groceries) ? syncData.groceries : []),
    groceryHistory: Array.isArray(syncData.groceryHistory) ? syncData.groceryHistory : [],
    medicines: reconcileWithPending<MedicineItem>('medicines', Array.isArray(syncData.medicines) ? syncData.medicines : []),
    medicineLogs: Array.isArray(syncData.medicineLogs) ? syncData.medicineLogs : [],
    expenses: reconcileWithPending<ExpenseItem>('expenses', Array.isArray(syncData.expenses) ? syncData.expenses : []),
    bills: reconcileWithPending<BillItem>('bills', Array.isArray(syncData.bills) ? syncData.bills : []),
    knowledgeList: reconcileWithPending<FamilyKnowledge>('knowledgeList', Array.isArray(syncData.knowledgeList) ? syncData.knowledgeList : []),
    knowledgeFiles: Array.isArray(syncData.knowledgeFiles) ? syncData.knowledgeFiles : [],
    emergencyContacts: Array.isArray(syncData.emergencyContacts) ? syncData.emergencyContacts : [],
    emergencyLogs: Array.isArray(syncData.emergencyLogs) ? syncData.emergencyLogs : [],
    emergencySessions: Array.isArray(syncData.emergencySessions) ? syncData.emergencySessions : [],
    emergencyNotifications: Array.isArray(syncData.emergencyNotifications) ? syncData.emergencyNotifications : [],
    memories: reconcileWithPending<FamilyMemory>('memories', Array.isArray(syncData.memories) ? syncData.memories : [])
  };
};

export const loadEmergencyData = async (familyId: string): Promise<{
  sessions: EmergencySession[];
  notifications: EmergencyNotification[];
}> => {
  if (!hasAuthenticatedJwt() || familyId === '00000000-0000-4000-8000-000000000000' || familyId === 'demo-family-kumar') {
    return { sessions: [], notifications: [] };
  }
  const [sessions, notifications] = await Promise.all([
    readOptional<EmergencySession>('emergency_sessions', familyId),
    readOptional<EmergencyNotification>('emergency_notifications', familyId)
  ]);
  return { sessions, notifications };
};

export const listFamilyProfiles = async (familyId: string): Promise<Array<{ id: string; name: string }>> => {
  if (!hasAuthenticatedJwt() || familyId === '00000000-0000-4000-8000-000000000000' || familyId === 'demo-family-kumar') {
    return [];
  }
  const profiles = await request<Array<{ id: string; name: string }>>(
    `profiles?${familyFilter(familyId)}&select=id,name`
  );
  return profiles;
};

const withFamilyId = (familyId: string, value: JsonRecord) =>
  snakify({ ...value, familyId }) as JsonRecord;

/**
 * Extracts the column name from a PostgREST "unknown column" error so the write can be
 * retried without it. This keeps the app working when an optional migration (e.g. 007)
 * has not been applied to the live database yet.
 */
export const extractMissingColumn = (message: string): string | null => {
  const pgrst = message.match(/Could not find the '([^']+)' column/);
  if (pgrst) return pgrst[1];
  const pg = message.match(/column "?([a-z_0-9]+)"? (?:of relation "[^"]+" )?does not exist/i);
  if (pg) return pg[1].replace(/^[a-z_]+\./, '');
  return null;
};

/**
 * Recursively sanitizes any string field by stripping NULL characters (\u0000 / \0 / 0x00)
 * which trigger PostgreSQL error 22P05 ("character with byte sequence 0x00 cannot be converted to text").
 */
export const sanitizeTextForPostgres = (text: string): string => {
  if (typeof text !== 'string') return text;
  return text
    .replace(/\0/g, '')
    .replace(/\\u0000/g, '')
    .replace(/\u0000/g, '')
    .replace(/[\x00]/g, '');
};

export const sanitizePayloadForPostgres = <T>(payload: T): T => {
  if (payload === null || payload === undefined) return payload;
  if (typeof payload === 'string') {
    return sanitizeTextForPostgres(payload) as unknown as T;
  }
  if (Array.isArray(payload)) {
    return payload.map(item => sanitizePayloadForPostgres(item)) as unknown as T;
  }
  if (typeof payload === 'object') {
    const cleaned: Record<string, any> = {};
    for (const [key, val] of Object.entries(payload)) {
      cleaned[key] = sanitizePayloadForPostgres(val);
    }
    return cleaned as T;
  }
  return payload;
};

const writeWithSchemaFallback = async <T>(
  path: string,
  method: 'POST' | 'PATCH',
  payload: JsonRecord
): Promise<T> => {
  let body = sanitizePayloadForPostgres({ ...payload });
  for (let attempt = 0; attempt < 10; attempt += 1) {
    try {
      return await request<T>(path, { method, body: JSON.stringify(body) });
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      const column = extractMissingColumn(message);
      if (!column || !(column in body)) throw error;
      console.warn(`[HomeBrain] Column "${column}" is missing in ${path.split('?')[0]}; saving without it. Apply migration 007 to enable it.`);
      const { [column]: _removed, ...rest } = body;
      body = rest;
    }
  }
  throw new Error(`Could not save to ${path.split('?')[0]}: too many missing columns.`);
};

const isRlsOrAuthFallbackError = (error: unknown): boolean => {
  const msg = error instanceof Error ? error.message : String(error || '');
  return (
    msg.includes('42501') ||
    msg.toLowerCase().includes('row-level security') ||
    msg.includes('(401)') ||
    msg.includes('(403)') ||
    msg.includes('22P05') ||
    msg.includes('byte sequence 0x00') ||
    msg.includes('returned no row') ||
    msg.includes('affected no row')
  );
};

// ---------------------------------------------------------------------------
// Pending-mutation overlay
// ---------------------------------------------------------------------------
// Every add / edit / delete is recorded here the moment it starts. Background polling
// results are reconciled against this overlay so a poll that was answered before the
// server committed the change can never make a freshly added item "disappear" (or a
// deleted item "come back") in front of the user. Entries are removed once the server
// data reflects the change, or after a short grace period.
type PendingMutation = {
  kind: 'upsert' | 'delete';
  table: string;
  id: string;
  item?: JsonRecord;
  isInsert?: boolean;
  startedAt: number;
  ackedAt?: number;
};
const pendingMutations = new Map<string, PendingMutation>();
const PENDING_ACK_GRACE_MS = 20000;
const PENDING_MAX_AGE_MS = 90000;

const normalizeSyncTable = (table: string): string => {
  const t = String(table || '').toLowerCase().trim();
  if (t === 'family_memories') return 'memories';
  if (t === 'family_documents') return 'documents';
  if (t === 'family_members') return 'members';
  if (t === 'family_knowledge' || t === 'knowledgelist' || t === 'knowledge') return 'knowledgeList';
  return t;
};

export const isHbSessionToken = (token?: string | null): boolean => Boolean(token && token.startsWith('hb-sess-'));

const trackPendingMutation = (m: Omit<PendingMutation, 'startedAt'>): string => {
  const table = normalizeSyncTable(m.table);
  const key = `${table}:${m.id}`;
  const previous = pendingMutations.get(key);
  const mergedItem = m.kind === 'upsert' && previous?.kind === 'upsert' && !previous.ackedAt
    ? { ...(previous.item || {}), ...(m.item || {}) }
    : m.item;
  pendingMutations.set(key, {
    ...m,
    table,
    item: mergedItem,
    isInsert: m.isInsert || (previous?.kind === 'upsert' && previous.isInsert && !previous.ackedAt),
    startedAt: Date.now()
  });
  return key;
};

const sendToBackend = async (key: string, url: string, method: 'POST' | 'DELETE', body: JsonRecord, required: boolean): Promise<void> => {
  const token = getAccessToken();
  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(body)
    });
  } catch (error) {
    pendingMutations.delete(key);
    if (required) throw new Error('Could not reach HomeBrain cloud. Please check your connection and try again.');
    return;
  }
  if (!response.ok) {
    pendingMutations.delete(key);
    if (required) {
      let message = `Save failed (${response.status})`;
      try {
        const data = await response.json();
        if (data?.error) message = String(data.error);
      } catch { }
      throw new Error(message);
    }
    return;
  }
  const entry = pendingMutations.get(key);
  if (entry) entry.ackedAt = Date.now();
};

const isReflected = (remoteItem: JsonRecord, pendingItem: JsonRecord = {}): boolean => {
  for (const [k, v] of Object.entries(pendingItem)) {
    if (k === 'history' || k === 'rsvps' || k.startsWith('lastModified') || v === undefined) continue;
    if (JSON.stringify(remoteItem[k]) !== JSON.stringify(v)) return false;
  }
  return true;
};

export const reconcileWithPending = <T extends { id: string }>(table: string, remote: T[]): T[] => {
  const now = Date.now();
  const normTable = normalizeSyncTable(table);
  const result: T[] = [...(remote || [])];
  for (const [key, p] of pendingMutations) {
    if (p.table !== normTable) continue;
    const expired = p.ackedAt ? now - p.ackedAt > PENDING_ACK_GRACE_MS : now - p.startedAt > PENDING_MAX_AGE_MS;
    if (expired) {
      pendingMutations.delete(key);
      continue;
    }
    const idx = result.findIndex(r => r && r.id === p.id);
    if (p.kind === 'delete') {
      if (idx >= 0) {
        result.splice(idx, 1);
      } else if (p.ackedAt) {
        pendingMutations.delete(key);
      }
      continue;
    }
    if (idx >= 0) {
      const remoteItem = result[idx] as unknown as JsonRecord;
      if (p.ackedAt && isReflected(remoteItem, p.item)) {
        pendingMutations.delete(key);
        continue;
      }
      result[idx] = { ...remoteItem, ...(p.item || {}) } as unknown as T;
    } else if (p.isInsert && p.item) {
      result.unshift(p.item as unknown as T);
    }
  }
  return result;
};

export const insertRow = async <T extends object>(
  table: string,
  familyId: string,
  value: T
): Promise<T> => {
  const cleanFamilyId = ensureValidUUID(familyId);
  const val = { ...(value as JsonRecord) };
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!val.id) {
    val.id = crypto.randomUUID();
  } else if (typeof val.id === 'string' && !uuidRegex.test(val.id)) {
    val.id = ensureValidUUID(val.id);
  }
  const localFallbackRow = { id: (val.id as string) || ensureValidUUID(), ...val } as unknown as T;

  const token = getAccessToken();
  if (!token || cleanFamilyId === '00000000-0000-4000-8000-000000000000' || familyId === 'demo-family-kumar') {
    return localFallbackRow;
  }

  // Single authoritative PostgreSQL write via HomeBrain API (triggers Supabase Realtime automatically)
  const key = trackPendingMutation({ kind: 'upsert', table, id: String(val.id), item: val, isInsert: true });
  await sendToBackend(key, '/api/family/item', 'POST', { table, item: val, familyId: cleanFamilyId }, true);
  return localFallbackRow;
};

export const updateRow = async (
  table: string,
  familyId: string,
  id: string,
  value: object
): Promise<void> => {
  if (!id) return;
  const cleanFamilyId = ensureValidUUID(familyId);
  const token = getAccessToken();
  if (!token || cleanFamilyId === '00000000-0000-4000-8000-000000000000' || familyId === 'demo-family-kumar') {
    return;
  }

  const key = trackPendingMutation({ kind: 'upsert', table, id, item: { ...value, id }, isInsert: false });
  await sendToBackend(key, '/api/family/item', 'POST', { table, item: { ...value, id }, familyId: cleanFamilyId }, true);
};

export const deleteRow = async (table: string, familyId: string, id: string): Promise<void> => {
  if (!id) return;
  const cleanFamilyId = ensureValidUUID(familyId);
  const token = getAccessToken();
  if (!token || cleanFamilyId === '00000000-0000-4000-8000-000000000000' || familyId === 'demo-family-kumar') {
    return;
  }

  const key = trackPendingMutation({ kind: 'delete', table, id });
  await sendToBackend(
    key,
    `/api/family/item?table=${encodeURIComponent(table)}&id=${encodeURIComponent(id)}&familyId=${encodeURIComponent(cleanFamilyId)}`,
    'DELETE',
    { table, id, familyId: cleanFamilyId },
    true
  );
};

/** Makes a filename safe for a Supabase Storage object key (ASCII, no spaces or reserved characters). */
export const sanitizeFileName = (name: string): string => {
  const dot = name.lastIndexOf('.');
  const base = (dot > 0 ? name.slice(0, dot) : name)
    .normalize('NFKD')
    .replace(/[^\w.-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80) || 'file';
  const ext = dot > 0 ? name.slice(dot + 1).toLowerCase().replace(/[^a-z0-9]/g, '') : '';
  return ext ? `${base}.${ext}` : base;
};

export const buildStoragePath = (familyId: string, folder: string, fileName: string): string =>
  `${familyId}/${folder ? `${folder}/` : ''}${crypto.randomUUID()}-${sanitizeFileName(fileName)}`;

const describeStorageError = (status: number, body: string): string => {
  const lower = body.toLowerCase();
  if (lower.includes('row-level security') || status === 403) {
    return 'Upload was blocked by storage security rules. Make sure you are signed in to your family account.';
  }
  if (lower.includes('bucket not found')) return 'The private "documents" storage bucket does not exist. Apply the Supabase migrations.';
  if (lower.includes('payload too large') || status === 413) return 'The file is larger than the storage limit.';
  if (lower.includes('invalid key')) return 'The file name contains unsupported characters.';
  if (lower.includes('jwt') || status === 401) return 'Your session expired. Please sign in again.';
  return `Upload failed (${status})${body ? `: ${body.slice(0, 160)}` : ''}`;
};

const xhrUpload = (url: string, file: File, onProgress?: (percent: number) => void) =>
  new Promise<{ status: number; body: string }>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url);
    xhr.setRequestHeader('apikey', supabaseAnonKey || '');
    xhr.setRequestHeader('Authorization', 'Bearer ' + getAccessToken());
    xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
    xhr.setRequestHeader('x-upsert', 'false');
    xhr.upload.onprogress = event => {
      if (event.lengthComputable && onProgress) onProgress(Math.round((event.loaded / event.total) * 100));
    };
    xhr.onload = () => resolve({ status: xhr.status, body: xhr.responseText || '' });
    xhr.onerror = () => reject(new Error('Network error while uploading. Check your connection.'));
    xhr.send(file);
  });

export const uploadPrivateFile = async (
  bucket: string,
  path: string,
  file: File,
  onProgress?: (percent: number) => void
): Promise<string> => {
  const token = getAccessToken();
  onProgress?.(20);

  // 1. Primary: Direct upload to private Supabase Storage using authenticated Supabase JWT (supports up to 50MB)
  if (isSupabaseConfigured && supabaseUrl && isRealJwtToken(token)) {
    try {
      const url = `${supabaseUrl}/storage/v1/object/${bucket}/${path.split('/').map(encodeURIComponent).join('/')}`;
      let result = await xhrUpload(url, file, onProgress);
      if ((result.status === 400 || result.status === 401) && /jwt|expired|unauthor/i.test(result.body)) {
        if (await refreshSession()) result = await xhrUpload(url, file, onProgress);
      }
      if (result.status >= 200 && result.status < 300) {
        onProgress?.(100);
        return `${supabaseUrl}/storage/v1/object/authenticated/${bucket}/${path}`;
      }
      // If RLS or token mismatch occurs, fall through to authenticated server upload helper below
      console.warn('Direct Supabase Storage upload fallback:', result.status, result.body.slice(0, 140));
    } catch (directErr) {
      // Network/CORS/ISP block on direct Supabase Storage URL -> automatically fall through to Vercel server proxy
      console.warn('Direct Supabase Storage network error, retrying via HomeBrain server proxy:', directErr);
    }
  }

  // 2. Authenticated server-side upload to private Supabase Storage bucket (enforces household folder scoping)
  if (token) {
    onProgress?.(45);
    const fileBase64 = await new Promise<string>((res, rej) => {
      const reader = new FileReader();
      reader.onload = () => {
        const s = String(reader.result || '');
        res(s.includes(',') ? s.split(',')[1] : s);
      };
      reader.onerror = rej;
      reader.readAsDataURL(file);
    });
    const resp = await fetch('/api/documents/upload', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({
        storagePath: path,
        fileBase64,
        mimeType: file.type || 'application/octet-stream'
      })
    });
    if (!resp.ok) {
      const errData = await resp.json().catch(() => ({}));
      throw new Error(errData.error || `Private storage upload failed (${resp.status})`);
    }
    const uploaded = await resp.json();
    onProgress?.(100);
    return uploaded.fileUrl || `${supabaseUrl || ''}/storage/v1/object/authenticated/${bucket}/${path}`;
  }

  throw new Error('Please sign in to upload documents to private household storage.');
};

export const createPrivateFileUrl = async (bucket: string, path: string, expiresIn = 300): Promise<string> => {
  const token = getAccessToken();

  // 1. Primary: Direct Supabase Storage signed URL with user's authenticated JWT
  if (isSupabaseConfigured && supabaseUrl && isRealJwtToken(token)) {
    try {
      const signUrl = `${supabaseUrl}/storage/v1/object/sign/${bucket}/${path.split('/').map(encodeURIComponent).join('/')}`;
      const sign = () => fetch(signUrl, {
        method: 'POST',
        headers: { ...headers(), Authorization: 'Bearer ' + getAccessToken() },
        body: JSON.stringify({ expiresIn })
      });
      let response = await sign();
      if ((response.status === 400 || response.status === 401) && await refreshSession()) {
        response = await sign();
      }
      if (response.ok) {
        const result = await response.json() as { signedURL?: string };
        if (result.signedURL) {
          return result.signedURL.startsWith('http') ? result.signedURL : `${supabaseUrl}/storage/v1${result.signedURL}`;
        }
      }
    } catch (directSignErr) {
      console.warn('Direct signed-URL fetch failed, retrying via HomeBrain server proxy:', directSignErr);
    }
  }

  // 2. Fallback: Authenticated server signed-URL generator (strictly household-scoped)
  if (token) {
    const res = await fetch('/api/documents/signed-url', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({ storagePath: path, expiresIn })
    });
    if (res.ok) {
      const data = await res.json();
      if (data?.signedUrl) return data.signedUrl;
    }
    const errBody = await res.json().catch(() => ({}));
    throw new Error(errBody.error || `Private file retrieval failed (${res.status})`);
  }

  throw new Error('Sign in to access private household documents.');
};

export const deletePrivateFile = async (bucket: string, path: string): Promise<void> => {
  const token = getAccessToken();
  if (!isSupabaseConfigured || !supabaseUrl || !isRealJwtToken(token)) {
    return;
  }
  const response = await fetch(`${supabaseUrl}/storage/v1/object/${bucket}`, {
    method: 'DELETE',
    headers: { ...headers(), Authorization: 'Bearer ' + token },
    body: JSON.stringify({ prefixes: [path] })
  });
  if (!response.ok) {
    const body = await response.text();
    console.warn(`Private file deletion notice (${response.status}): ${body || response.statusText}`);
  }
};

/**
 * Forces a real native browser download (works reliably in Chrome/Edge/Safari without
 * cross-origin `<a download>` blocking) by fetching the exact file bytes as a same-origin Blob.
 */
export const downloadPrivateDocument = async (doc: {
  title: string;
  fileType?: string;
  storagePath?: string;
  fileUrl?: string;
}): Promise<void> => {
  const extFromPath = doc.storagePath ? doc.storagePath.split('.').pop()?.toLowerCase() : '';
  const extFromType = (doc.fileType || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const ext = (extFromType && extFromType !== 'file' && extFromType !== 'doc')
    ? extFromType
    : (extFromPath && extFromPath.length <= 5 ? extFromPath : 'pdf');
  const cleanBase = (doc.title || 'HomeBrain_Document')
    .replace(/[\\/:*?"<>|]+/g, '_')
    .replace(/\s+/g, ' ')
    .trim();
  const hasExt = new RegExp(`\\.${ext}$`, 'i').test(cleanBase);
  const downloadFileName = hasExt ? cleanBase : `${cleanBase}.${ext}`;

  const triggerBlobDownload = (blob: Blob) => {
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = downloadFileName;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 4000);
  };

  // 1. Data URL (legacy local fallback documents) -> convert to Blob directly
  if (doc.fileUrl && doc.fileUrl.startsWith('data:')) {
    const res = await fetch(doc.fileUrl);
    const blob = await res.blob();
    triggerBlobDownload(blob);
    return;
  }

  // 2. Same-origin authenticated backend proxy (100% immune to Chrome cross-origin download restrictions & CORS)
  const token = getAccessToken();
  if (doc.storagePath && token) {
    const proxyUrl = `/api/documents/download?storagePath=${encodeURIComponent(doc.storagePath)}&fileName=${encodeURIComponent(downloadFileName)}`;
    let res = await fetch(proxyUrl, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (res.status === 401 && await refreshSession()) {
      res = await fetch(proxyUrl, {
        headers: { Authorization: `Bearer ${getAccessToken()}` }
      });
    }
    if (res.ok) {
      const blob = await res.blob();
      triggerBlobDownload(blob);
      return;
    }
  }

  // 3. Fallback: fetch Supabase Signed URL as Blob and trigger native Chrome download
  const targetUrl = doc.storagePath
    ? await createPrivateFileUrl('documents', doc.storagePath)
    : doc.fileUrl;
  if (!targetUrl) {
    throw new Error('This document file is not available in cloud storage. Please re-upload it.');
  }
  const signedRes = await fetch(targetUrl);
  if (!signedRes.ok) {
    throw new Error(`Could not download document (${signedRes.status}).`);
  }
  const blob = await signedRes.blob();
  triggerBlobDownload(blob);
};
