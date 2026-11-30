# Cinderblock v2 Supabase schema and Storage

v2 data lives in the Postgres schema **`cinderblock_v2`**, separate from production **`public`** jsonb tables (`user_training_logs`, `user_active_plan`, etc.). You can apply migrations on the same Supabase project (schema isolation) or on a dedicated staging project (stronger isolation).

## Apply migrations

1. Open the Supabase SQL editor (or use the CLI: `supabase db push` if linked).
2. Run migrations in order:
   - `supabase/migrations/001`–`005` — existing production schema (skip if already applied).
   - `supabase/migrations/006_v2_schema.sql` — `cinderblock_v2` tables + RLS.
   - `supabase/migrations/007_v2_storage.sql` — private bucket `cinderblock-v2-private` + RLS on `storage.objects`.
3. In **Project Settings → API**, expose schema `cinderblock_v2` if your client uses `.schema('cinderblock_v2')` (Supabase JS v2+).

### Dedicated project vs same project

| Approach | Pros | Cons |
|----------|------|------|
| Same project, `cinderblock_v2` schema | One auth pool, simpler local `.env` | Must not point v1 sync at v2 tables |
| Separate Supabase project | Hard boundary from prod jsonb | Second URL/keys for v2 branch deploys |

Recommended for **`feature/v2` branch deploys**: either a staging project or the same project with schema-only v2 tables. Do **not** migrate or drop `public` jsonb tables until cutover.

## Private Storage — signed upload pattern

Bucket: **`cinderblock-v2-private`** (not public).

Object paths:

- BCA: `{user_id}/bca/{scan_id}/{filename}`
- Form check: `{user_id}/form-checks/{check_id}/{filename}`

### Client upload (authenticated)

```ts
import { buildV2StoragePath, uploadToV2PrivateBucket } from '@/lib/v2/storage'

const path = buildV2StoragePath({ userId, kind: 'bca', entityId: scanId, fileName: 'scan.jpg' })
await uploadToV2PrivateBucket(path, file, { contentType: 'image/jpeg' })
```

Flow:

1. Client calls `supabase.storage.from('cinderblock-v2-private').createSignedUploadUrl(path)` (or upload directly if RLS insert policy allows `storage.from().upload()`).
2. Client PUTs the file to the signed URL (no Lambda; avoids the 6 MB Function URL limit).
3. Client inserts/updates `cinderblock_v2.body_scans.raw_file_path` or `form_checks.video_path` with `path`.
4. Amplify Lambdas read the object with the **service role** key (`download` / generate signed read URL for Gemini `fileData` / `gs://` when using GCS bridge).

### Service role (Lambdas only)

Use `SUPABASE_SERVICE_ROLE_KEY` in Amplify secrets. Bypasses RLS; never ship to the PWA.

## RLS summary

All `cinderblock_v2.*` tables: `auth.uid() = user_id` (segments inherit via `body_scans`). Storage: first path segment must equal `auth.uid()`.

## TypeScript access

```ts
import { v2Supabase } from '@/lib/v2/client'
const { data } = await v2Supabase.from('body_scans').select('*').order('scanned_at', { ascending: false })
```

Types: `lib/v2/database.types.ts`. Hooks stubs: `hooks/use-v2-*.ts`.