import { Trash2 } from 'lucide-react';
import { MEMORY_REACTIONS, type MemoryReaction, type NightPhoto } from '@dwd/core';
import { ContentControls } from '@/features/support/content-controls';

export type VisiblePhoto = NightPhoto & { url: string };

export function PhotoCollection({
  photos,
  currentUserId,
  deleting = null,
  onReact,
  reacting,
  onView,
  onDelete,
}: {
  photos: VisiblePhoto[];
  currentUserId: string;
  deleting?: string | null;
  onReact?: ((id: string, reaction: MemoryReaction | null) => Promise<void>) | undefined;
  reacting?: boolean;
  onView: (id: string) => void;
  onDelete: (photo: VisiblePhoto) => void;
}) {
  function photoCard(photo: VisiblePhoto, index: number) {
    return (
      <figure className="memory-photo" key={photo.id}>
        <button
          type="button"
          className="memory-preview"
          aria-label={`View photo by ${photo.uploaderName}`}
          onClick={() => onView(photo.id)}
        >
          {/* Short-lived signed URLs keep real night photos private. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={photo.url}
            alt={`Uploaded by ${photo.uploaderName}`}
            loading={index === 0 ? 'eager' : 'lazy'}
          />
        </button>
        <figcaption>
          <span>{photo.uploaderName}</span>
          <time dateTime={photo.createdAt}>
            {new Date(photo.createdAt).toLocaleDateString('en', {
              day: 'numeric',
              month: 'short',
              year: 'numeric',
              timeZone: 'UTC',
            })}
          </time>
          {photo.uploadedByUserId === currentUserId && (
            <button
              type="button"
              disabled={deleting !== null}
              onClick={() => onDelete(photo)}
              aria-label="Delete your photo"
            >
              <Trash2 size={17} aria-hidden="true" />
            </button>
          )}
        </figcaption>
        {photo.uploadedByUserId === currentUserId && photo.moderationStatus !== 'approved' ? (
          <p className="small muted">
            {photo.moderationStatus === 'rejected'
              ? 'This photo was not approved for sharing.'
              : 'Only you can see this photo until it has been reviewed.'}
          </p>
        ) : null}
        {photo.moderationStatus === 'approved' && (
          <div
            className="memory-reactions"
            role="group"
            aria-label={`Reactions to ${photo.uploaderName}’s photo`}
          >
            {MEMORY_REACTIONS.map(({ id, emoji, label }) => {
              const count = photo.reactions?.[id] ?? 0;
              const selected = photo.myReaction === id;
              if (!onReact)
                return count ? (
                  <span key={id} aria-label={`${label}, ${count}`}>
                    {emoji} {count}
                  </span>
                ) : null;
              return (
                <button
                  key={id}
                  type="button"
                  className="button button-ghost"
                  aria-label={`${label}, ${count}`}
                  aria-pressed={selected}
                  disabled={reacting}
                  onClick={() => void onReact(photo.id, selected ? null : id)}
                >
                  {emoji}
                  {count ? ` ${count}` : ''}
                </button>
              );
            })}
          </div>
        )}
        <ContentControls
          nightId={photo.nightId}
          photoId={photo.id}
          userId={photo.uploadedByUserId === currentUserId ? null : photo.uploadedByUserId}
          label="Report photo or block uploader"
        />
      </figure>
    );
  }
  return (
    <>
      <div className="memory-collage" data-count={Math.min(photos.length, 3)}>
        {photos.slice(0, 3).map(photoCard)}
      </div>
      {photos.length > 3 && (
        <details className="memory-more">
          <summary>See all {photos.length} photos</summary>
          <div className="memory-grid">
            {photos.slice(3).map((photo, index) => photoCard(photo, index + 3))}
          </div>
        </details>
      )}
    </>
  );
}
