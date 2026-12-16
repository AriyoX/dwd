# Planned-night memories

Open **Memories** from Tonight to see the live album. After the host ends the night, use **History → Memories**. The recap has no photo section. Standalone and linked Quick Log screens never show the album or photo prompt.

## Invitations and limits

The server uses the current planned start and end. Nights of two hours or more ask hourly. Shorter nights ask every 30 minutes, or halfway through a night under an hour. Only the most recent interval can be open. Extending a night recalculates its schedule. The invitation ends at the planned finish or when the host ends the night, whichever happens first.

Web and mobile check while Tonight is visible and on return. These are in-app invitations. **Not now** skips the interval on this device. A successful upload consumes the interval across devices. The web picker accepts a batch. Each user has five uploads for the whole night, including pending, rejected and subsequently removed photos. Each photo must fit the existing 5 MB limit. Removing a photo still removes its file.

Only the uploader sees a pending or rejected image. The existing [operator review](moderation-operations.md) determines when it becomes visible to others. Current account members can react to approved photos during the night. One choice per account and photo can be changed or removed. The album shows aggregate counts and the viewer’s own choice. Blocked accounts are excluded. History retains counts and owner deletion.

Apply `20261215172650_active_night_memories.sql` after earlier migrations, including the moderation rules. Older clients that only offer uploads in recaps will need an update. The database rejects new uploads on ended nights.

## Cloudflare R2 feasibility

**Moderate effort for new uploads. Moving old files and account cleanup adds most of the rollout risk.** The event project already signs uploads and reads, validates staged objects and removes files in `apps/web/src/lib/link-up/r2.ts`. Its configuration pins the bucket to `the-link-up-memories`. Its reservation, organizer access, anonymous participation and 4 MB image pipeline are event-specific.

Reuse the server-side S3 client and signing logic. Prefer a separate private bucket and bucket-scoped credentials for nights. If sharing the events bucket, isolate night objects under a dedicated prefix and verify that event listings, exports, cleanup jobs, lifecycle rules and admin operations cannot include them. The local code does not establish the live bucket configuration.

1. Keep membership, block checks, review, reactions, upload counts and object keys in Postgres. Introduce a provider field defaulting to Supabase and authenticated reservation and completion endpoints for both clients. Reserve capacity under the existing per-user lock, expire abandoned reservations and reuse the photo ID on retry.
2. Issue short-lived [R2 signed URLs](https://developers.cloudflare.com/r2/api/s3/presigned-urls/) only after checking permissions. Keep keys server-side. Sign a temporary upload path, verify its size and image type at completion, then promote it to an immutable object. Configure [bucket CORS](https://developers.cloudflare.com/r2/buckets/cors/) and the website’s content security policy. Keep view URLs short-lived.
3. Replace the registration checks against `storage.objects` with trusted completion checks for R2. Update both gallery clients, native draft recovery, moderation tooling and the account-deletion worker. Verify removal of temporary and permanent files before completing deletion.
4. Read both providers during rollout. Start with new files, test blocked and departed participants, concurrent uploads, lost responses, signed URL expiry and deletion. If migrating existing photos, verify copies by size and checksum before switching each metadata record. Retain the old read path until verification and cleanup finish.

This change keeps Supabase Storage. No R2 objects or bucket settings were changed.
