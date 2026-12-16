import { execFileSync } from 'node:child_process';

function fixture(nightId: string, sql: string) {
  const container = process.env['E2E_AUTH_DB_CONTAINER'] ?? 'supabase_db_dwd-e2e';
  if (!/^supabase_db_dwd-(?:e2e|browser-ci)$/.test(container) || !/^[0-9a-f-]{36}$/.test(nightId))
    throw new Error('Local test night required.');
  execFileSync('docker', [
    'exec',
    container,
    'psql',
    '-U',
    'supabase_admin',
    '-d',
    'postgres',
    '-v',
    'ON_ERROR_STOP=1',
    '-c',
    sql,
  ]);
}

// Move only this test night. The server owns prompt timing and upload permission.
export function openMemoryInterval(nightId: string, minutes = 65) {
  if (!Number.isSafeInteger(minutes)) throw new Error('Invalid minutes');
  fixture(
    nightId,
    `update public.nights set starts_at=now()-interval '${minutes} minutes' where id='${nightId}'`,
  );
}

export function approveMemory(nightId: string) {
  fixture(
    nightId,
    `update public.night_photos set moderation_status='approved' where night_id='${nightId}'`,
  );
}

export function moveMemoryToPreviousInterval(nightId: string) {
  fixture(
    nightId,
    `update public.night_photos set created_at=now()-interval '10 minutes' where night_id='${nightId}'`,
  );
}
