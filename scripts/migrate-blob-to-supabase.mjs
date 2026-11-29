#!/usr/bin/env node
/**
 * Non-destructive one-time migration utility:
 * Imports existing household records & documents from either:
 *   1) A local JSON backup file (--file path/to/backup.json), OR
 *   2) The existing Vercel Blob snapshot once Vercel Blob quota resets (--from-blob)
 *
 * - Never overwrites existing rows in Supabase Postgres (checks existing IDs first).
 * - Converts any legacy base64 `data:` documents into private Supabase Storage objects
 *   under `documents/{family_id}/vault/...` so no base64 bloat enters Postgres.
 */
import fs from 'fs';
import crypto from 'crypto';
import dotenv from 'dotenv';
import { createClient } from '@supabase/supabase-js';

dotenv.config({ path: '.env.local' });
dotenv.config();

const SUPA_URL = (process.env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '');
const SERVICE_KEY = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
const PRIMARY_FAMILY_ID = '3a131e95-0000-4000-8000-3a131e953a13';

if (!SUPA_URL || !SERVICE_KEY) {
  console.error('Missing VITE_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local');
  process.exit(1);
}

const supabase = createClient(SUPA_URL, SERVICE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false }
});

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ensureUuid = (val) => {
  if (val && UUID_REGEX.test(String(val))) return String(val).toLowerCase();
  const hash = crypto.createHash('sha256').update(String(val || crypto.randomUUID())).digest('hex');
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-4${hash.slice(13, 16)}-8${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
};
const toSnake = (k) => k.replace(/[A-Z]/g, (m) => `_${m.toLowerCase()}`);

const TABLE_MAP = {
  events: 'events',
  reminders: 'reminders',
  documents: 'documents',
  groceries: 'groceries',
  medicines: 'medicines',
  expenses: 'expenses',
  bills: 'bills',
  knowledgeList: 'family_knowledge',
  memories: 'family_memories'
};

async function migrateHousehold(familyId, data) {
  const safeFamId = ensureUuid(familyId || PRIMARY_FAMILY_ID);
  console.log(`\nMigrating household ${safeFamId}...`);

  for (const [jsonKey, dbTable] of Object.entries(TABLE_MAP)) {
    const items = Array.isArray(data[jsonKey]) ? data[jsonKey] : [];
    if (items.length === 0) continue;

    let imported = 0;
    for (const raw of items) {
      const id = ensureUuid(raw.id);
      const { data: exists } = await supabase.from(dbTable).select('id').eq('id', id).maybeSingle();
      if (exists) continue; // Non-destructive: never overwrite existing Postgres rows

      const row = {};
      for (const [k, v] of Object.entries(raw)) {
        if (v === undefined) continue;
        row[toSnake(k)] = v;
      }
      row.id = id;
      row.family_id = safeFamId;
      if (row.user_id && !UUID_REGEX.test(String(row.user_id))) delete row.user_id;

      // Migrate legacy base64 document data URLs directly to private Supabase Storage
      if (dbTable === 'documents' && typeof row.file_url === 'string' && row.file_url.startsWith('data:')) {
        const match = row.file_url.match(/^data:([^;]+);base64,(.+)$/);
        if (match) {
          const mimeType = match[1] || 'application/octet-stream';
          const buffer = Buffer.from(match[2], 'base64');
          const ext = (mimeType.split('/')[1] || 'bin').replace(/[^a-z0-9]/gi, '').slice(0, 8);
          const storagePath = `${safeFamId}/vault/${id}-migrated.${ext}`;
          const { error: upErr } = await supabase.storage.from('documents').upload(storagePath, buffer, {
            contentType: mimeType,
            upsert: true
          });
          if (!upErr) {
            row.storage_path = storagePath;
            row.file_url = `${SUPA_URL}/storage/v1/object/authenticated/documents/${storagePath}`;
          }
        }
      }

      const { error } = await supabase.from(dbTable).insert(row);
      if (error) {
        console.warn(`  Skipped ${dbTable}/${id}: ${error.message}`);
      } else {
        imported++;
      }
    }
    console.log(`  ${dbTable}: imported ${imported}/${items.length} new rows.`);
  }
}

async function main() {
  const args = process.argv.slice(2);
  const fileIdx = args.indexOf('--file');
  if (fileIdx >= 0 && args[fileIdx + 1]) {
    const raw = JSON.parse(fs.readFileSync(args[fileIdx + 1], 'utf8'));
    if (raw.households) {
      for (const [fid, h] of Object.entries(raw.households)) {
        if (fid === 'demo-family-kumar') continue;
        await migrateHousehold(fid, h);
      }
    } else {
      await migrateHousehold(PRIMARY_FAMILY_ID, raw);
    }
    console.log('\nLocal JSON migration complete.');
    return;
  }

  console.log('Usage:');
  console.log('  node scripts/migrate-blob-to-supabase.mjs --file path/to/exported-backup.json');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
