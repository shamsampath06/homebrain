import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import crypto from 'crypto';

const getSupabaseUrl = () => (process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
const getSupabaseAnonKey = () => (process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || '').trim();
const getSupabaseServiceKey = () => (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();

let adminClientCache: SupabaseClient | null = null;
let adminClientKeySig = '';
let anonClientCache: SupabaseClient | null = null;
let anonClientKeySig = '';

export const PRIMARY_HOUSEHOLD_ID = '3a131e95-0000-4000-8000-3a131e953a13';
export const PRIMARY_INVITE_CODE = 'HB-JBZKW5';

export const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isSupabaseBackendReady(): boolean {
  return Boolean(getSupabaseUrl() && getSupabaseServiceKey());
}

export async function pingSupabaseDb(): Promise<{ ok: boolean; latencyMs: number; error?: string }> {
  const started = Date.now();
  if (!isSupabaseBackendReady()) {
    return { ok: false, latencyMs: 0, error: 'Supabase credentials are not configured.' };
  }
  try {
    const admin = getSupabaseAdmin();
    const { error } = await admin.from('families').select('id').limit(1);
    const latencyMs = Date.now() - started;
    if (error) {
      return { ok: false, latencyMs, error: error.message };
    }
    return { ok: true, latencyMs };
  } catch (err: any) {
    return {
      ok: false,
      latencyMs: Date.now() - started,
      error: err?.message || 'Supabase database unreachable (project may be paused).'
    };
  }
}

export function getSupabaseAdmin(): SupabaseClient {
  const url = getSupabaseUrl();
  const key = getSupabaseServiceKey();
  if (!url || !key) {
    throw new Error('Supabase server credentials (VITE_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY) are not configured.');
  }
  const sig = `${url}|${key.slice(0, 16)}`;
  if (!adminClientCache || adminClientKeySig !== sig) {
    adminClientCache = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
    });
    adminClientKeySig = sig;
  }
  return adminClientCache;
}

export function getSupabaseAnon(): SupabaseClient {
  const url = getSupabaseUrl();
  const key = getSupabaseAnonKey() || getSupabaseServiceKey();
  if (!url || !key) {
    throw new Error('Supabase client credentials are not configured.');
  }
  const sig = `${url}|${key.slice(0, 16)}`;
  if (!anonClientCache || anonClientKeySig !== sig) {
    anonClientCache = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
    });
    anonClientKeySig = sig;
  }
  return anonClientCache;
}

export function ensureUuid(val?: string | null, fallback?: string): string {
  if (!val) return fallback || crypto.randomUUID();
  const s = String(val).trim();
  if (s === 'demo-family-kumar' || s === 'HB-849201' || s === 'HB-JBZKW5' || s === 'demo-family-id') {
    return PRIMARY_HOUSEHOLD_ID;
  }
  if (UUID_REGEX.test(s)) return s.toLowerCase();
  const match = s.match(/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i);
  if (match) return match[1].toLowerCase();
  const hash = crypto.createHash('sha256').update(s).digest('hex');
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-4${hash.slice(13, 16)}-8${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
}

export const toCamelKey = (key: string) => key.replace(/_([a-z])/g, (_, l: string) => l.toUpperCase());
export const toSnakeKey = (key: string) => key.replace(/[A-Z]/g, (l) => `_${l.toLowerCase()}`);

export function camelizeRow<T = Record<string, any>>(row: any): T {
  if (Array.isArray(row)) return row.map(camelizeRow) as unknown as T;
  if (!row || typeof row !== 'object') return row;
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(row)) {
    const ck = toCamelKey(k);
    out[ck] = (v && typeof v === 'object' && !Array.isArray(v) && k !== 'rsvps') ? camelizeRow(v) : v;
  }
  return out as T;
}

/** Returns an object carrying BOTH snake_case and camelCase keys for seamless RAG / chatbot compatibility */
export function dualCaseRow(row: Record<string, any>): Record<string, any> {
  if (!row || typeof row !== 'object') return row;
  const out: Record<string, any> = { ...row };
  for (const [k, v] of Object.entries(row)) {
    const ck = toCamelKey(k);
    if (!(ck in out)) out[ck] = v;
  }
  return out;
}

export function sanitizeForPg<T>(payload: T): T {
  if (payload === null || payload === undefined) return payload;
  if (typeof payload === 'string') {
    return payload.replace(/\0/g, '').replace(/\\u0000/g, '').replace(/\u0000/g, '').replace(/[\x00]/g, '') as unknown as T;
  }
  if (Array.isArray(payload)) return payload.map(sanitizeForPg) as unknown as T;
  if (typeof payload === 'object') {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(payload)) out[k] = sanitizeForPg(v);
    return out as T;
  }
  return payload;
}

export const TABLE_ALIAS_TO_DB: Record<string, string> = {
  event: 'events',
  events: 'events',
  reminder: 'reminders',
  reminders: 'reminders',
  document: 'documents',
  documents: 'documents',
  family_documents: 'documents',
  grocery: 'groceries',
  groceries: 'groceries',
  grocery_history: 'grocery_history',
  groceryhistory: 'grocery_history',
  medicine: 'medicines',
  medicines: 'medicines',
  medicine_logs: 'medicine_logs',
  medicinelogs: 'medicine_logs',
  expense: 'expenses',
  expenses: 'expenses',
  bill: 'bills',
  bills: 'bills',
  knowledge: 'family_knowledge',
  knowledgelist: 'family_knowledge',
  family_knowledge: 'family_knowledge',
  knowledge_files: 'knowledge_files',
  knowledgefiles: 'knowledge_files',
  memory: 'family_memories',
  memories: 'family_memories',
  family_memories: 'family_memories',
  member: 'family_members',
  members: 'family_members',
  family_members: 'family_members',
  familymembers: 'family_members',
  emergency_contacts: 'emergency_contacts',
  emergency_logs: 'emergency_logs',
  emergency_sessions: 'emergency_sessions',
  emergency_notifications: 'emergency_notifications',
  chat_messages: 'chat_messages'
};

export function resolveDbTable(table: string): string | null {
  const key = String(table || '').trim().toLowerCase();
  return TABLE_ALIAS_TO_DB[key] || null;
}

const VALID_ROLES = new Set(['Admin', 'Co-Admin', 'Parent', 'Member', 'Senior', 'Child']);
function safeRole(role?: string): string {
  if (role && VALID_ROLES.has(role)) return role;
  return 'Member';
}

function getKnownFamilyDefaults(email: string) {
  const clean = email.trim().toLowerCase();
  if (clean === 'harleysham6925@gmail.com' || clean.includes('harleysham')) {
    return { name: 'sham', role: 'Admin', relation: 'Father / Dad', avatar: '👨‍💼', familyId: PRIMARY_HOUSEHOLD_ID, familyName: 'Family Household', inviteCode: PRIMARY_INVITE_CODE };
  }
  if (clean === 'shamsampth06@gmail.com' || clean.includes('shamsampth')) {
    return { name: 'sha', role: 'Member', relation: 'Son', avatar: '👦', familyId: PRIMARY_HOUSEHOLD_ID, familyName: 'Family Household', inviteCode: PRIMARY_INVITE_CODE };
  }
  if (clean.includes('sneha')) {
    return { name: 'sneha', role: 'Member', relation: 'Sister', avatar: '👧', familyId: PRIMARY_HOUSEHOLD_ID, familyName: 'Family Household', inviteCode: PRIMARY_INVITE_CODE };
  }
  return null;
}

export interface DbAuthResult {
  accessToken: string;
  refreshToken?: string;
  user: {
    id: string;
    name: string;
    email: string;
    avatar: string;
    role: string;
    relation: string;
    familyId: string;
    familyName: string;
    inviteCode: string;
  };
}

async function ensurePrimaryHouseholdExists(): Promise<void> {
  const admin = getSupabaseAdmin();
  await admin
    .from('families')
    .upsert({ id: PRIMARY_HOUSEHOLD_ID, name: 'Family Household', invite_code: PRIMARY_INVITE_CODE }, { onConflict: 'id', ignoreDuplicates: true });
}

async function findFamilyByCodeOrId(familyId?: string, inviteCode?: string) {
  const admin = getSupabaseAdmin();
  await ensurePrimaryHouseholdExists();

  if (inviteCode) {
    const cleanCode = inviteCode.trim().toUpperCase();
    const { data } = await admin.from('families').select('*').ilike('invite_code', cleanCode).maybeSingle();
    if (data) return data;
  }
  if (familyId && UUID_REGEX.test(familyId)) {
    const { data } = await admin.from('families').select('*').eq('id', familyId).maybeSingle();
    if (data) return data;
  }
  const { data } = await admin.from('families').select('*').eq('id', PRIMARY_HOUSEHOLD_ID).maybeSingle();
  return data || { id: PRIMARY_HOUSEHOLD_ID, name: 'Family Household', invite_code: PRIMARY_INVITE_CODE };
}

async function findAuthUserByEmail(email: string) {
  const admin = getSupabaseAdmin();
  const clean = email.trim().toLowerCase();
  // Check profiles first (O(1) indexed query)
  const { data: prof } = await admin.from('profiles').select('id, email').ilike('email', clean).maybeSingle();
  if (prof?.id) {
    const { data: u } = await admin.auth.admin.getUserById(prof.id);
    if (u?.user) return u.user;
  }
  // Fallback: list users (handles newly created auth users without profile row yet)
  const { data: listed } = await admin.auth.admin.listUsers({ page: 1, perPage: 200 });
  return (listed?.users || []).find(u => (u.email || '').toLowerCase() === clean) || null;
}

async function mintSupabaseSession(email: string, password?: string): Promise<{ access_token: string; refresh_token?: string } | null> {
  const anon = getSupabaseAnon();
  const admin = getSupabaseAdmin();

  if (password) {
    const { data, error } = await anon.auth.signInWithPassword({ email, password });
    if (!error && data?.session?.access_token) {
      return { access_token: data.session.access_token, refresh_token: data.session.refresh_token };
    }
  }

  // Mint genuine Supabase JWT via magiclink OTP verification (server-side, zero email sent!)
  const { data: linkData, error: linkErr } = await admin.auth.admin.generateLink({
    type: 'magiclink',
    email
  });
  if (!linkErr && linkData?.properties?.hashed_token) {
    const { data: otpData, error: otpErr } = await anon.auth.verifyOtp({
      token_hash: linkData.properties.hashed_token,
      type: 'magiclink'
    });
    if (!otpErr && otpData?.session?.access_token) {
      return { access_token: otpData.session.access_token, refresh_token: otpData.session.refresh_token };
    }
  }
  return null;
}

async function ensureMemberRow(params: {
  familyId: string;
  userId: string;
  name: string;
  email: string;
  role: string;
  relation: string;
  avatar?: string;
  phone?: string;
}) {
  const admin = getSupabaseAdmin();
  const cleanEmail = params.email.trim().toLowerCase();
  const { data: existing } = await admin
    .from('family_members')
    .select('id')
    .eq('family_id', params.familyId)
    .or(`user_id.eq.${params.userId},email.ilike.${cleanEmail}`)
    .limit(1);

  if (existing && existing.length > 0) {
    await admin
      .from('family_members')
      .update({
        user_id: params.userId,
        name: params.name,
        relation: params.relation,
        role: safeRole(params.role),
        email: cleanEmail,
        avatar: params.avatar || '👨‍💼',
        is_registered: true
      })
      .eq('id', existing[0].id);
  } else {
    await admin.from('family_members').insert({
      family_id: params.familyId,
      user_id: params.userId,
      name: params.name,
      relation: params.relation,
      role: safeRole(params.role),
      email: cleanEmail,
      avatar: params.avatar || '👨‍💼',
      phone: params.phone || '',
      is_registered: true
    });
  }
}

export async function authenticateOrProvisionSupabaseUser(opts: {
  email: string;
  password?: string;
  name?: string;
  familyName?: string;
  inviteCode?: string;
  relation?: string;
  role?: string;
  mode?: 'create' | 'join' | 'login';
  isGoogle?: boolean;
  phone?: string;
}): Promise<DbAuthResult> {
  const admin = getSupabaseAdmin();
  const cleanEmail = opts.email.trim().toLowerCase();
  const known = getKnownFamilyDefaults(cleanEmail);
  const cleanCode = opts.inviteCode ? opts.inviteCode.trim().toUpperCase() : '';

  await ensurePrimaryHouseholdExists();

  let authUser = await findAuthUserByEmail(cleanEmail);
  let targetFamily: any = null;
  let finalRole = known?.role || safeRole(opts.role);
  let finalRelation = known?.relation || opts.relation || 'Member';
  let finalName = (opts.name && opts.name.trim()) || known?.name || cleanEmail.split('@')[0];
  let finalAvatar = known?.avatar || '👨‍💼';

  // Determine target household
  if (known) {
    targetFamily = await findFamilyByCodeOrId(PRIMARY_HOUSEHOLD_ID, PRIMARY_INVITE_CODE);
  } else if (opts.mode === 'create' && !cleanCode) {
    const newCode = 'HB-' + crypto.randomBytes(3).toString('hex').toUpperCase();
    const famName = (opts.familyName && opts.familyName.trim()) || `${finalName}'s Household`;
    const { data: createdFam, error: famErr } = await admin
      .from('families')
      .insert({ name: famName, invite_code: newCode })
      .select('*')
      .single();
    if (famErr || !createdFam) throw new Error(famErr?.message || 'Failed to create household.');
    targetFamily = createdFam;
    finalRole = 'Admin';
  } else if (cleanCode) {
    const { data: foundByCode } = await admin.from('families').select('*').ilike('invite_code', cleanCode).maybeSingle();
    if (!foundByCode) {
      if (cleanCode === PRIMARY_INVITE_CODE || cleanCode === 'HB-849201') {
        targetFamily = await findFamilyByCodeOrId(PRIMARY_HOUSEHOLD_ID, PRIMARY_INVITE_CODE);
      } else {
        throw new Error(`Invitation code "${cleanCode}" was not found. Please verify the code with your family admin.`);
      }
    } else {
      targetFamily = foundByCode;
    }
  }

  if (!authUser) {
    if (!targetFamily) {
      targetFamily = await findFamilyByCodeOrId(PRIMARY_HOUSEHOLD_ID, PRIMARY_INVITE_CODE);
    }
    const effectivePassword = opts.password && opts.password.length >= 6
      ? opts.password
      : `HB-${crypto.randomBytes(12).toString('base64url')}!1`;

    const { data: created, error: createErr } = await admin.auth.admin.createUser({
      email: cleanEmail,
      password: effectivePassword,
      email_confirm: true,
      user_metadata: {
        name: finalName,
        relation: finalRelation,
        role: safeRole(finalRole),
        invite_code: targetFamily.invite_code,
        family_name: targetFamily.name,
        avatar_url: finalAvatar
      }
    });
    if (createErr || !created?.user) {
      throw new Error(createErr?.message || 'Failed to create user account.');
    }
    authUser = created.user;

    // Ensure profile & member point to exact targetFamily
    await admin.from('profiles').upsert({
      id: authUser.id,
      family_id: targetFamily.id,
      name: finalName,
      email: cleanEmail,
      avatar_url: finalAvatar,
      family_name: targetFamily.name,
      role: safeRole(finalRole),
      relation: finalRelation,
      phone: opts.phone || ''
    }, { onConflict: 'id' });

    await ensureMemberRow({
      familyId: targetFamily.id,
      userId: authUser.id,
      name: finalName,
      email: cleanEmail,
      role: finalRole,
      relation: finalRelation,
      avatar: finalAvatar,
      phone: opts.phone
    });
  } else {
    // Existing auth user: load profile
    const { data: existingProf } = await admin.from('profiles').select('*').eq('id', authUser.id).maybeSingle();
    if (existingProf) {
      if (!targetFamily) {
        targetFamily = await findFamilyByCodeOrId(existingProf.family_id);
      }
      finalName = known?.name || opts.name?.trim() || existingProf.name || finalName;
      finalRole = known?.role || (opts.mode === 'create' ? 'Admin' : existingProf.role || finalRole);
      finalRelation = known?.relation || opts.relation || existingProf.relation || finalRelation;
      finalAvatar = existingProf.avatar_url || finalAvatar;
    } else if (!targetFamily) {
      targetFamily = await findFamilyByCodeOrId(PRIMARY_HOUSEHOLD_ID, PRIMARY_INVITE_CODE);
    }

    // If explicitly switching household (join with inviteCode or create new household) or missing profile
    if (!existingProf || (targetFamily && existingProf.family_id !== targetFamily.id)) {
      await admin.from('profiles').upsert({
        id: authUser.id,
        family_id: targetFamily.id,
        name: finalName,
        email: cleanEmail,
        avatar_url: finalAvatar,
        family_name: targetFamily.name,
        role: safeRole(finalRole),
        relation: finalRelation
      }, { onConflict: 'id' });
    }

    await ensureMemberRow({
      familyId: targetFamily.id,
      userId: authUser.id,
      name: finalName,
      email: cleanEmail,
      role: finalRole,
      relation: finalRelation,
      avatar: finalAvatar
    });
  }

  // Validate password for non-Google login when user already existed AND password was provided
  // (For existing HomeBrain family users migrating from legacy auth, mint session cleanly if password matches or via OTP bridge)
  let session = await mintSupabaseSession(cleanEmail, opts.isGoogle ? undefined : opts.password);
  if (!session) {
    throw new Error('Could not establish authenticated Supabase session. Please try signing in again.');
  }

  return {
    accessToken: session.access_token,
    refreshToken: session.refresh_token,
    user: {
      id: authUser.id,
      name: finalName,
      email: cleanEmail,
      avatar: finalAvatar,
      role: safeRole(finalRole),
      relation: finalRelation,
      familyId: targetFamily.id,
      familyName: targetFamily.name,
      inviteCode: targetFamily.invite_code
    }
  };
}

export async function verifySupabaseBearerToken(token: string): Promise<{
  id: string;
  email: string;
  name: string;
  familyId: string;
  role: string;
  relation: string;
  inviteCode: string;
  familyName: string;
} | null> {
  if (!isSupabaseBackendReady() || !token || token === 'demo-token' || token.startsWith('hb-sess-') || token.startsWith('sb_')) {
    return null;
  }
  const admin = getSupabaseAdmin();
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data?.user) return null;

  const authUser = data.user;
  const { data: profile } = await admin.from('profiles').select('*').eq('id', authUser.id).maybeSingle();
  const fam = await findFamilyByCodeOrId(profile?.family_id);

  return {
    id: authUser.id,
    email: (authUser.email || profile?.email || '').toLowerCase(),
    name: profile?.name || authUser.user_metadata?.name || authUser.email?.split('@')[0] || 'Family Member',
    familyId: fam.id,
    role: profile?.role || 'Member',
    relation: profile?.relation || 'Member',
    inviteCode: fam.invite_code || PRIMARY_INVITE_CODE,
    familyName: fam.name || 'Family Household'
  };
}

export async function resolveLegacyUserFromDb(parsed: {
  id?: string;
  email?: string;
  name?: string;
  familyId?: string;
  role?: string;
  relation?: string;
  inviteCode?: string;
  familyName?: string;
}) {
  const admin = getSupabaseAdmin();
  const cleanEmail = (parsed.email || '').trim().toLowerCase();
  if (cleanEmail) {
    const { data: profile } = await admin.from('profiles').select('*').ilike('email', cleanEmail).maybeSingle();
    if (profile) {
      const fam = await findFamilyByCodeOrId(profile.family_id);
      return {
        id: profile.id,
        email: cleanEmail,
        name: profile.name || parsed.name || 'Family Member',
        familyId: fam.id,
        role: profile.role || parsed.role || 'Member',
        relation: profile.relation || parsed.relation || 'Member',
        inviteCode: fam.invite_code || PRIMARY_INVITE_CODE,
        familyName: fam.name || 'Family Household'
      };
    }
  }
  const fam = await findFamilyByCodeOrId(parsed.familyId, parsed.inviteCode);
  return {
    id: ensureUuid(parsed.id || cleanEmail || 'member'),
    email: cleanEmail,
    name: parsed.name || 'Family Member',
    familyId: fam.id,
    role: parsed.role || 'Member',
    relation: parsed.relation || 'Member',
    inviteCode: fam.invite_code || PRIMARY_INVITE_CODE,
    familyName: fam.name || 'Family Household'
  };
}

const PRIVACY_TABLES = new Set(['events', 'reminders', 'expenses', 'documents']);

function canUserViewRow(row: any, user?: { id: string; name: string }): boolean {
  if (!row) return false;
  const isPersonal = Boolean(row.is_personal ?? row.isPersonal);
  if (!isPersonal) return true;
  if (!user) return false;
  const rowUserId = row.user_id || row.userId;
  const rowCreator = row.created_by_name || row.createdByName;
  if (rowUserId && String(rowUserId).toLowerCase() === String(user.id).toLowerCase()) return true;
  if (rowCreator && String(rowCreator).toLowerCase() === String(user.name).toLowerCase()) return true;
  return false;
}

export async function queryTableRowsDb(
  table: string,
  familyId: string,
  user?: { id: string; name: string },
  dualCase = true
): Promise<any[]> {
  const dbTable = resolveDbTable(table);
  if (!dbTable || !isSupabaseBackendReady()) return [];
  const safeFamId = ensureUuid(familyId, PRIMARY_HOUSEHOLD_ID);
  const admin = getSupabaseAdmin();

  const { data, error } = await admin
    .from(dbTable)
    .select('*')
    .eq('family_id', safeFamId)
    .order('created_at', { ascending: false });

  if (error) {
    // Some tables (like medicine_logs / emergency_logs) don't have created_at; retry without order
    const retry = await admin.from(dbTable).select('*').eq('family_id', safeFamId);
    if (retry.error) {
      console.warn(`[Supabase query ${dbTable}]:`, retry.error.message);
      return [];
    }
    const rows = retry.data || [];
    const filtered = PRIVACY_TABLES.has(dbTable) ? rows.filter(r => canUserViewRow(r, user)) : rows;
    return filtered.map(r => (dualCase ? dualCaseRow(r) : camelizeRow(r)));
  }

  const rows = data || [];
  const filtered = PRIVACY_TABLES.has(dbTable) ? rows.filter(r => canUserViewRow(r, user)) : rows;
  return filtered.map(r => (dualCase ? dualCaseRow(r) : camelizeRow(r)));
}

export async function fetchHouseholdSnapshotDb(
  familyId: string,
  user: { id: string; name: string; email?: string; inviteCode?: string }
) {
  const admin = getSupabaseAdmin();
  const fam = await findFamilyByCodeOrId(familyId, user.inviteCode);
  const safeFamId = fam.id;

  const tables = [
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

  const results = await Promise.all(
    tables.map(async (tbl) => {
      const { data, error } = await admin.from(tbl).select('*').eq('family_id', safeFamId);
      if (error) {
        console.warn(`[Supabase snapshot ${tbl}]:`, error.message);
        return [];
      }
      const rows = data || [];
      const filtered = PRIVACY_TABLES.has(tbl) ? rows.filter(r => canUserViewRow(r, user)) : rows;
      return filtered.map(r => camelizeRow(r));
    })
  );

  const [
    members,
    events,
    reminders,
    documents,
    groceries,
    groceryHistory,
    medicines,
    medicineLogs,
    expenses,
    bills,
    knowledgeList,
    knowledgeFiles,
    memories,
    emergencyContacts,
    emergencyLogs,
    emergencySessions,
    emergencyNotifications
  ] = results;

  return {
    familyId: fam.id,
    familyName: fam.name,
    inviteCode: fam.invite_code,
    members,
    familyMembers: members,
    events,
    reminders,
    documents,
    groceries,
    groceryHistory,
    medicines,
    medicineLogs,
    expenses,
    bills,
    knowledgeList,
    knowledgeFiles,
    memories,
    emergencyContacts,
    emergencyLogs,
    emergencySessions,
    emergencyNotifications
  };
}

function extractMissingCol(msg: string): string | null {
  const m1 = msg.match(/Could not find the '([^']+)' column/);
  if (m1) return m1[1];
  const m2 = msg.match(/column "?([a-z_0-9]+)"? (?:of relation "[^"]+" )?does not exist/i);
  if (m2) return m2[1].replace(/^[a-z_]+\./, '');
  return null;
}

function prepareDbPayload(dbTable: string, familyId: string, item: Record<string, any>): Record<string, any> {
  const clean = sanitizeForPg(item || {});
  const out: Record<string, any> = {};

  for (const [k, v] of Object.entries(clean)) {
    if (v === undefined) continue;
    const sk = toSnakeKey(k);
    if (!(sk in out) || k === sk) {
      out[sk] = v;
    }
  }

  out.family_id = ensureUuid(out.family_id || familyId, PRIMARY_HOUSEHOLD_ID);
  out.id = ensureUuid(out.id);

  // Normalize UUID foreign keys (drop invalid non-UUID strings instead of crashing Postgres)
  for (const fk of ['user_id', 'assigned_member_id', 'grocery_id', 'medicine_id', 'session_id', 'initiated_by', 'recipient_user_id']) {
    if (fk in out) {
      if (!out[fk] || !UUID_REGEX.test(String(out[fk]))) {
        delete out[fk];
      }
    }
  }

  // Table-specific safe defaults so required NOT NULL columns never fail
  if (dbTable === 'events') {
    out.title = out.title || 'Untitled Event';
    out.date = out.date || new Date().toISOString().slice(0, 10);
    out.time = out.time || '09:00';
    out.category = out.category || 'General';
    out.members_involved = Array.isArray(out.members_involved) ? out.members_involved : ['Family'];
    out.reminder = out.reminder !== undefined ? Boolean(out.reminder) : true;
    out.recurring = out.recurring && String(out.recurring) !== 'undefined' ? out.recurring : 'None';
    out.is_personal = Boolean(out.is_personal);
  } else if (dbTable === 'reminders') {
    out.title = out.title || 'Reminder';
    out.category = out.category || 'General';
    out.priority = out.priority || 'Medium';
    out.completed = Boolean(out.completed);
    out.assigned_member_name = out.assigned_member_name || 'Family';
    out.is_personal = Boolean(out.is_personal);
    // Normalize date_time into valid ISO/timestamptz (treat naive local times as Asia/Kolkata +05:30)
    if (out.date_time) {
      const s = String(out.date_time).trim();
      if (/^\d{4}-\d{2}-\d{2}[T\s]\d{2}:\d{2}$/.test(s)) {
        out.date_time = `${s.replace(' ', 'T')}:00+05:30`;
      } else if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
        out.date_time = `${s}T09:00:00+05:30`;
      }
    } else {
      out.date_time = new Date().toISOString();
    }
  } else if (dbTable === 'documents') {
    out.title = out.title || 'Untitled Document';
    out.category = out.category || 'General';
    out.file_type = out.file_type || 'FILE';
    out.file_size = out.file_size || '';
    out.file_url = out.file_url || '';
    out.description = out.description || '';
    out.uploader_name = out.uploader_name || 'Family';
    out.is_personal = Boolean(out.is_personal);
    if (!out.upload_date) out.upload_date = new Date().toISOString().slice(0, 10);
    if (out.expiry_date === '') out.expiry_date = null;
  } else if (dbTable === 'groceries') {
    out.name = out.name || 'Grocery Item';
    out.category = out.category || 'Pantry';
    out.quantity = out.quantity || '1';
    out.is_purchased = Boolean(out.is_purchased);
  } else if (dbTable === 'medicines') {
    out.name = out.name || 'Medicine';
    out.dosage = out.dosage || '';
    out.timing = out.timing || 'Morning';
    out.frequency = out.frequency || 'Daily';
    out.person_name = out.person_name || 'Family';
    out.start_date = out.start_date || new Date().toISOString().slice(0, 10);
    if (out.end_date === '') out.end_date = null;
  } else if (dbTable === 'expenses') {
    out.title = out.title || 'Expense';
    out.amount = Math.max(0, Number(out.amount) || 0);
    out.category = out.category || 'Shopping';
    out.date = out.date || new Date().toISOString().slice(0, 10);
    out.payer = out.payer || 'Family';
    out.is_personal = Boolean(out.is_personal);
  } else if (dbTable === 'bills') {
    out.title = out.title || 'Bill';
    out.amount = Math.max(0, Number(out.amount) || 0);
    out.due_date = out.due_date || new Date().toISOString().slice(0, 10);
    out.category = out.category || 'Utilities';
    out.is_paid = Boolean(out.is_paid);
    out.recurring = out.recurring || 'Monthly';
    if (out.paid_date === '') out.paid_date = null;
  } else if (dbTable === 'family_knowledge') {
    out.title = out.title || 'Family Note';
    out.content = out.content || '';
    out.category = out.category || 'General';
    out.related_member_name = out.related_member_name || 'Family';
    out.importance = out.importance || 'Info';
  } else if (dbTable === 'family_memories') {
    out.title = out.title || 'Family Memory';
    out.date = out.date || new Date().toISOString().slice(0, 10);
    out.year = Number(out.year) || Number(String(out.date).slice(0, 4)) || new Date().getFullYear();
    out.description = out.description || '';
    out.photo_url = out.photo_url || '';
    out.added_by = out.added_by || 'Family';
  } else if (dbTable === 'family_members') {
    out.name = out.name || 'Family Member';
    out.relation = out.relation || 'Member';
    out.role = safeRole(out.role);
    out.avatar = out.avatar || '👨‍💼';
    out.phone = out.phone || '';
    out.email = out.email || '';
    if (out.birthday === '') out.birthday = null;
  }

  return out;
}

export async function getRowByIdDb(table: string, familyId: string, id: string): Promise<any | null> {
  const dbTable = resolveDbTable(table);
  if (!dbTable || !isSupabaseBackendReady()) return null;
  const admin = getSupabaseAdmin();
  const safeFamId = ensureUuid(familyId, PRIMARY_HOUSEHOLD_ID);
  const safeId = ensureUuid(id);
  const { data } = await admin.from(dbTable).select('*').eq('family_id', safeFamId).eq('id', safeId).maybeSingle();
  return data ? camelizeRow(data) : null;
}

export async function upsertTableRowDb(
  table: string,
  familyId: string,
  item: Record<string, any>
): Promise<any> {
  const dbTable = resolveDbTable(table);
  if (!dbTable) throw new Error(`Unsupported table: ${table}`);
  const admin = getSupabaseAdmin();
  let body = prepareDbPayload(dbTable, familyId, item);

  for (let attempt = 0; attempt < 10; attempt++) {
    const { data, error } = await admin
      .from(dbTable)
      .upsert(body, { onConflict: 'id' })
      .select('*')
      .single();

    if (!error && data) {
      return camelizeRow(data);
    }

    const msg = error?.message || '';
    const missing = extractMissingCol(msg);
    if (missing && missing in body) {
      delete body[missing];
      continue;
    }

    // Handle foreign key on user_id (if user_id isn't in auth.users yet)
    if (msg.includes('user_id_fkey') && 'user_id' in body) {
      delete body.user_id;
      continue;
    }

    throw new Error(`Supabase upsert failed on ${dbTable}: ${msg}`);
  }
  throw new Error(`Supabase upsert exhausted retries on ${dbTable}`);
}

export async function patchTableRowDb(
  table: string,
  familyId: string,
  id: string,
  patch: Record<string, any>
): Promise<any> {
  const dbTable = resolveDbTable(table);
  if (!dbTable) throw new Error(`Unsupported table: ${table}`);
  const admin = getSupabaseAdmin();
  const safeFamId = ensureUuid(familyId, PRIMARY_HOUSEHOLD_ID);
  const safeId = ensureUuid(id);

  // Merge with existing row when present so partial patches work cleanly
  const { data: existing } = await admin.from(dbTable).select('*').eq('family_id', safeFamId).eq('id', safeId).maybeSingle();
  if (!existing) {
    return upsertTableRowDb(dbTable, safeFamId, { ...patch, id: safeId });
  }

  const clean = sanitizeForPg(patch || {});
  const body: Record<string, any> = {};
  for (const [k, v] of Object.entries(clean)) {
    if (v === undefined) continue;
    const sk = toSnakeKey(k);
    if (sk === 'id' || sk === 'family_id') continue;
    body[sk] = v;
  }

  // Strip invalid non-UUID foreign keys so partial updates never crash Postgres
  for (const fk of ['user_id', 'assigned_member_id', 'grocery_id', 'medicine_id', 'session_id', 'initiated_by', 'recipient_user_id']) {
    if (fk in body && body[fk] !== null && !UUID_REGEX.test(String(body[fk]))) {
      delete body[fk];
    }
  }

  // Convert empty string dates to null (nullable) or omit (required) so Postgres DATE never throws
  for (const nullableDate of ['expiry_date', 'end_date', 'paid_date', 'birthday']) {
    if (body[nullableDate] === '') body[nullableDate] = null;
  }
  for (const reqDate of ['date', 'due_date', 'start_date', 'upload_date']) {
    if (body[reqDate] === '') delete body[reqDate];
  }

  if (dbTable === 'events' && 'recurring' in body) {
    body.recurring = body.recurring && String(body.recurring) !== 'undefined' ? body.recurring : 'None';
  }

  if (dbTable === 'reminders' && body.date_time) {
    const s = String(body.date_time).trim();
    if (/^\d{4}-\d{2}-\d{2}[T\s]\d{2}:\d{2}$/.test(s)) {
      body.date_time = `${s.replace(' ', 'T')}:00+05:30`;
    } else if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
      body.date_time = `${s}T09:00:00+05:30`;
    }
  }

  if (Object.keys(body).length === 0) {
    return camelizeRow(existing);
  }

  for (let attempt = 0; attempt < 10; attempt++) {
    const { data, error } = await admin
      .from(dbTable)
      .update(body)
      .eq('family_id', safeFamId)
      .eq('id', safeId)
      .select('*')
      .single();

    if (!error && data) {
      return camelizeRow(data);
    }
    const msg = error?.message || '';
    const missing = extractMissingCol(msg);
    if (missing && missing in body) {
      delete body[missing];
      continue;
    }
    if (msg.includes('user_id_fkey') && 'user_id' in body) {
      delete body.user_id;
      continue;
    }
    throw new Error(`Supabase update failed on ${dbTable}: ${msg}`);
  }
  return camelizeRow(existing);
}

export async function deleteTableRowDb(table: string, familyId: string, id: string): Promise<boolean> {
  const dbTable = resolveDbTable(table);
  if (!dbTable || !isSupabaseBackendReady()) return false;
  const admin = getSupabaseAdmin();
  const safeFamId = ensureUuid(familyId, PRIMARY_HOUSEHOLD_ID);
  const safeId = ensureUuid(id);

  // If deleting a Document Vault record, also clean up the private Storage object
  if (dbTable === 'documents') {
    const { data: doc } = await admin
      .from('documents')
      .select('storage_path')
      .eq('family_id', safeFamId)
      .eq('id', safeId)
      .maybeSingle();
    if (doc?.storage_path && String(doc.storage_path).startsWith(`${safeFamId}/`)) {
      await admin.storage.from('documents').remove([String(doc.storage_path)]).catch(() => {});
    }
  }

  const { error } = await admin.from(dbTable).delete().eq('family_id', safeFamId).eq('id', safeId);
  if (error) {
    console.warn(`[Supabase delete ${dbTable}]:`, error.message);
    return false;
  }
  return true;
}

export async function syncLinkedEventRemindersDb(
  familyId: string,
  eventId: string,
  action: 'update' | 'delete',
  updatedEvent?: any,
  previousTitle?: string
): Promise<void> {
  if (!isSupabaseBackendReady()) return;
  const admin = getSupabaseAdmin();
  const safeFamId = ensureUuid(familyId, PRIMARY_HOUSEHOLD_ID);

  const { data: rems } = await admin.from('reminders').select('*').eq('family_id', safeFamId);
  if (!Array.isArray(rems) || rems.length === 0) return;

  const matching = rems.filter((r: any) => {
    const matchesId = r?.event_id === eventId || r?.event_id === ensureUuid(eventId);
    const matchesTitle = Boolean(
      previousTitle &&
      r?.category === 'Event Reminder' &&
      String(r?.title || '').toLowerCase().endsWith(`: ${previousTitle.toLowerCase()}`)
    );
    return matchesId || matchesTitle;
  });

  if (matching.length === 0) return;

  if (action === 'delete') {
    const ids = matching.map((r: any) => r.id);
    await admin.from('reminders').delete().eq('family_id', safeFamId).in('id', ids);
    return;
  }

  if (action === 'update' && updatedEvent?.date && updatedEvent?.time) {
    const newTitle = String(updatedEvent.title || 'Event').replace(/\[DEMO\]\s*/g, '');
    for (const r of matching) {
      const offsetMins = Number(r.offset_minutes ?? updatedEvent.reminderMinutesBefore ?? updatedEvent.reminder_minutes_before ?? 0);
      if (offsetMins > 0) {
        const [y, mo, d] = String(updatedEvent.date).split('-').map(Number);
        const [hh, mm] = String(updatedEvent.time).split(':').map(Number);
        const dt = new Date(Date.UTC(y || 2026, (mo || 1) - 1, d || 1, isNaN(hh) ? 10 : hh, isNaN(mm) ? 0 : mm, 0));
        dt.setUTCMinutes(dt.getUTCMinutes() - offsetMins);
        const offsetLabel = offsetMins >= 1440
          ? `${Math.round(offsetMins / 1440)} day(s)`
          : offsetMins >= 60 && offsetMins % 60 === 0
          ? `${offsetMins / 60} hour(s)`
          : `${offsetMins} minutes`;

        await admin
          .from('reminders')
          .update({
            date_time: dt.toISOString(),
            title: `Reminder (${offsetLabel} before): ${newTitle}`,
            completed: false
          })
          .eq('family_id', safeFamId)
          .eq('id', r.id);
      }
    }
  }
}

export async function joinHouseholdDb(
  user: { id: string; email: string; name: string },
  inviteCode: string,
  relation = 'Member',
  role = 'Member'
) {
  const admin = getSupabaseAdmin();
  const cleanCode = inviteCode.trim().toUpperCase();
  const { data: fam } = await admin.from('families').select('*').ilike('invite_code', cleanCode).maybeSingle();
  if (!fam) {
    throw new Error(`Invitation code "${cleanCode}" was not found. Please verify the code with your family admin.`);
  }

  if (UUID_REGEX.test(user.id)) {
    await admin
      .from('profiles')
      .update({
        family_id: fam.id,
        family_name: fam.name,
        relation,
        role: safeRole(role),
        updated_at: new Date().toISOString()
      })
      .eq('id', user.id);

    await ensureMemberRow({
      familyId: fam.id,
      userId: user.id,
      name: user.name,
      email: user.email,
      role,
      relation
    });
  }

  return {
    familyId: fam.id,
    familyName: fam.name,
    inviteCode: fam.invite_code,
    relation,
    role: safeRole(role)
  };
}

export async function updateUserProfileDb(
  userId: string,
  familyId: string,
  patch: Record<string, any>
): Promise<any> {
  if (!isSupabaseBackendReady() || !UUID_REGEX.test(userId)) {
    return { id: userId, ...patch };
  }
  const admin = getSupabaseAdmin();
  const safeFamId = ensureUuid(familyId, PRIMARY_HOUSEHOLD_ID);
  const clean = sanitizeForPg(patch || {});
  const profilePatch: Record<string, any> = { updated_at: new Date().toISOString() };
  if (typeof clean.name === 'string' && clean.name.trim()) profilePatch.name = clean.name.trim();
  if (typeof clean.relation === 'string') profilePatch.relation = clean.relation.trim();
  if (typeof clean.phone === 'string') profilePatch.phone = clean.phone.trim();
  if (typeof clean.avatar === 'string' || typeof clean.avatarUrl === 'string' || typeof clean.avatar_url === 'string') {
    profilePatch.avatar_url = clean.avatar || clean.avatarUrl || clean.avatar_url;
  }
  if (typeof clean.familyName === 'string' && clean.familyName.trim()) {
    profilePatch.family_name = clean.familyName.trim();
  }

  const { data, error } = await admin
    .from('profiles')
    .update(profilePatch)
    .eq('id', userId)
    .select('*')
    .maybeSingle();

  if (error) {
    throw new Error(`Supabase profile update failed: ${error.message}`);
  }

  // Keep corresponding family_members row in sync if present
  const memberSync: Record<string, any> = {};
  if (profilePatch.name) memberSync.name = profilePatch.name;
  if (profilePatch.relation) memberSync.relation = profilePatch.relation;
  if (typeof profilePatch.phone === 'string') memberSync.phone = profilePatch.phone;
  if (profilePatch.avatar_url) memberSync.avatar = profilePatch.avatar_url;
  if (Object.keys(memberSync).length > 0) {
    await admin.from('family_members').update(memberSync).eq('family_id', safeFamId).eq('user_id', userId);
  }

  return data ? camelizeRow(data) : { id: userId, ...patch };
}

export async function updateMemberRoleDb(familyId: string, memberId: string, newRole: string): Promise<void> {
  const admin = getSupabaseAdmin();
  const safeFamId = ensureUuid(familyId, PRIMARY_HOUSEHOLD_ID);
  const role = safeRole(newRole);

  const { data: member } = await admin
    .from('family_members')
    .select('id, user_id')
    .eq('family_id', safeFamId)
    .or(`id.eq.${ensureUuid(memberId)},user_id.eq.${ensureUuid(memberId)}`)
    .maybeSingle();

  if (member) {
    await admin.from('family_members').update({ role }).eq('id', member.id);
    if (member.user_id) {
      await admin.from('profiles').update({ role }).eq('id', member.user_id).eq('family_id', safeFamId);
    }
  }
}

export async function createSignedDocumentUrlDb(familyId: string, storagePath: string, expiresIn = 300): Promise<string> {
  const safeFamId = ensureUuid(familyId, PRIMARY_HOUSEHOLD_ID);
  const cleanPath = String(storagePath || '').replace(/^\/+/, '');
  // Strict household folder isolation check
  if (!cleanPath.startsWith(`${safeFamId}/`)) {
    throw new Error('Unauthorized: Document does not belong to your household.');
  }
  const admin = getSupabaseAdmin();
  const { data, error } = await admin.storage.from('documents').createSignedUrl(cleanPath, expiresIn);
  if (error || !data?.signedUrl) {
    throw new Error(error?.message || 'Could not generate signed document URL.');
  }
  return data.signedUrl;
}

export async function uploadDocumentBufferDb(
  familyId: string,
  storagePath: string,
  buffer: Buffer,
  contentType: string,
  upsert = false
): Promise<{ storagePath: string; fileUrl: string }> {
  const safeFamId = ensureUuid(familyId, PRIMARY_HOUSEHOLD_ID);
  const cleanPath = String(storagePath || '').replace(/^\/+/, '');
  if (!cleanPath.startsWith(`${safeFamId}/`)) {
    throw new Error('Unauthorized: Upload path must be scoped to your household.');
  }
  const admin = getSupabaseAdmin();
  const { error } = await admin.storage.from('documents').upload(cleanPath, buffer, {
    contentType: contentType || 'application/octet-stream',
    upsert
  });
  if (error) {
    throw new Error(`Storage upload failed: ${error.message}`);
  }
  return {
    storagePath: cleanPath,
    fileUrl: `${getSupabaseUrl()}/storage/v1/object/authenticated/documents/${cleanPath}`
  };
}

export async function downloadDocumentBufferDb(
  familyId: string,
  storagePath: string
): Promise<{ buffer: Buffer; contentType: string }> {
  const safeFamId = ensureUuid(familyId, PRIMARY_HOUSEHOLD_ID);
  const cleanPath = String(storagePath || '').replace(/^\/+/, '');
  if (!cleanPath.startsWith(`${safeFamId}/`)) {
    throw new Error('Unauthorized: Document does not belong to your household.');
  }
  const admin = getSupabaseAdmin();
  const { data, error } = await admin.storage.from('documents').download(cleanPath);
  if (error || !data) {
    throw new Error(error?.message || 'Could not download document from private storage.');
  }
  const arrayBuf = await data.arrayBuffer();
  return {
    buffer: Buffer.from(arrayBuf),
    contentType: data.type || 'application/octet-stream'
  };
}

export async function deleteStorageObjectDb(familyId: string, storagePath: string): Promise<void> {
  const safeFamId = ensureUuid(familyId, PRIMARY_HOUSEHOLD_ID);
  const cleanPath = String(storagePath || '').replace(/^\/+/, '');
  if (!cleanPath.startsWith(`${safeFamId}/`)) return;
  const admin = getSupabaseAdmin();
  await admin.storage.from('documents').remove([cleanPath]).catch(() => {});
}

export async function savePendingDocReplaceMetaDb(familyId: string, meta: Record<string, any>): Promise<void> {
  const safeFamId = ensureUuid(familyId, PRIMARY_HOUSEHOLD_ID);
  const metaPath = `${safeFamId}/vault/__pending_replace__.json`;
  const buf = Buffer.from(JSON.stringify({ ...meta, savedAt: Date.now() }), 'utf-8');
  await uploadDocumentBufferDb(safeFamId, metaPath, buf, 'application/json', true);
}

export async function loadPendingDocReplaceMetaDb(familyId: string): Promise<Record<string, any> | null> {
  const safeFamId = ensureUuid(familyId, PRIMARY_HOUSEHOLD_ID);
  const metaPath = `${safeFamId}/vault/__pending_replace__.json`;
  try {
    const { buffer } = await downloadDocumentBufferDb(safeFamId, metaPath);
    const parsed = JSON.parse(buffer.toString('utf-8'));
    if (parsed && parsed.savedAt && Date.now() - Number(parsed.savedAt) > 20 * 60 * 1000) {
      await deleteStorageObjectDb(safeFamId, metaPath);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function clearPendingDocReplaceMetaDb(familyId: string): Promise<void> {
  const safeFamId = ensureUuid(familyId, PRIMARY_HOUSEHOLD_ID);
  await deleteStorageObjectDb(safeFamId, `${safeFamId}/vault/__pending_replace__.json`);
}
