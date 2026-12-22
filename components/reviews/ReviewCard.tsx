import { Avatar } from '@/components/ui/Avatar';
import { Photo } from '@/components/ui/Photo';
import { Stars } from '@/components/ui/Stars';
import { CURRENT_USER_ID } from '@/lib/data/seed';
import { formatDate } from '@/lib/format';
import type { Review, User } from '@/lib/types';

export function ReviewCard({ review, author, targetName }: { review: Review; author?: User; targetName?: string }) {
  // Without accounts (Supabase mode) this browser's own reviews have no user record: they belong to the guest.
  const name = author?.name ?? (review.authorId === CURRENT_USER_ID ? 'Guest' : 'RESTO member');
  return (
    <article className="flex flex-col gap-4 rounded-3xl bg-card p-5 md:p-6">
      <header className="flex items-center gap-3">
        <Avatar name={name} hue={author?.hue ?? 30} size={40} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{name}</p>
          <p className="text-xs text-muted">
            {author ? `@${author.handle} · ` : ''}
            {formatDate(review.createdAt)}
            {targetName ? ` · ${targetName}` : ''}
          </p>
        </div>
        <Stars value={review.rating} size={12} />
      </header>
      <p className="font-serif text-[17px] leading-relaxed text-ink/90">“{review.text}”</p>
      {review.photos.length > 0 && (
        <div className="grid grid-cols-3 gap-2">
          {review.photos.slice(0, 3).map((src, i) => (
            <Photo key={i} src={src} alt={`Review photo ${i + 1}`} aspect="aspect-square" className="rounded-xl" />
          ))}
        </div>
      )}
    </article>
  );
}
