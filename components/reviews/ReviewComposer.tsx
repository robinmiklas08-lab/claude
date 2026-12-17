'use client';

import Link from 'next/link';
import { useId, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { useAppStore } from '@/lib/store';
import type { ReviewTarget } from '@/lib/types';

const MIN_CHARS = 12;

/**
 * Writes a review for ONE target. Restaurant and dish reviews use this same
 * component with different targets, so the two ratings can never be mixed.
 */
export function ReviewComposer({
  target,
  targetName,
  alreadyReviewed,
}: {
  target: ReviewTarget;
  targetName: string;
  /** True when the current user already has a review for this exact target. */
  alreadyReviewed: boolean;
}) {
  const { addReview } = useAppStore();
  const [rating, setRating] = useState(0);
  const [hover, setHover] = useState(0);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [posted, setPosted] = useState(false);
  const id = useId();
  const isRestaurant = target.type === 'restaurant';

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (rating === 0) return setError('Choose a star rating.');
    if (text.trim().length < MIN_CHARS) return setError(`Write at least ${MIN_CHARS} characters so others learn something.`);
    setError(null);
    addReview({ target, rating, text: text.trim(), targetName });
    setRating(0);
    setText('');
    setPosted(true);
  };

  if (alreadyReviewed) {
    return (
      <div className="flex flex-col gap-2 rounded-3xl border border-ink/15 p-5">
        <p className="font-serif text-lg">You’ve reviewed {isRestaurant ? 'this restaurant' : 'this dish'}</p>
        <p className="text-sm text-muted">
          Thanks for sharing. Your review is in{' '}
          <Link href="/profile?tab=reviews" className="text-accentText underline-offset-4 hover:underline">
            Profile → Reviews
          </Link>
          .
        </p>
      </div>
    );
  }

  return (
    <form
      onSubmit={submit}
      className="flex flex-col gap-4 rounded-3xl bg-card p-5 md:p-6"
      aria-labelledby={`${id}-title`}
    >
      <div>
        <p id={`${id}-title`} className="font-serif text-xl">
          {isRestaurant ? `Review ${targetName}` : `Rate ${targetName}`}
        </p>
        <p className="text-xs text-muted">
          {isRestaurant
            ? 'Rate the restaurant as a whole: food, service and atmosphere. Dish ratings are separate.'
            : 'Rate this dish only. The restaurant has its own rating.'}{' '}
          Reviews earn +50 points.
        </p>
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="text-sm font-medium">Your rating</legend>
        <div className="flex gap-1" role="radiogroup" aria-label="Star rating">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={rating === n}
              aria-label={`${n} star${n > 1 ? 's' : ''}`}
              onMouseEnter={() => setHover(n)}
              onMouseLeave={() => setHover(0)}
              onClick={() => {
                setRating(n);
                setError(null);
              }}
              className={`rounded-md p-0.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accentText ${(hover || rating) >= n ? 'text-accent' : 'text-ink/25'}`}
            >
              <Icon name="star" size={28} className="fill-current" />
            </button>
          ))}
        </div>
      </fieldset>

      <div className="flex flex-col gap-2">
        <label htmlFor={`${id}-text`} className="text-sm font-medium">
          Your review
        </label>
        <textarea
          id={`${id}-text`}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setError(null);
          }}
          rows={4}
          aria-describedby={`${id}-hint`}
          placeholder={
            isRestaurant
              ? 'How was the room, the service, the overall meal?'
              : 'What did it taste like, how was the portion, would you order it again?'
          }
          className="w-full rounded-2xl border border-ink/10 bg-canvas p-4 text-sm placeholder:text-muted focus:border-accent focus:outline-none focus:ring-4 focus:ring-accent/15"
        />
        <p id={`${id}-hint`} className="text-xs text-muted">
          {text.trim().length}/{MIN_CHARS}+ characters
        </p>
      </div>

      {error && (
        <p role="alert" className="text-sm text-red-800">
          {error}
        </p>
      )}
      {posted && !error && (
        <p role="status" className="text-sm text-emerald-900">
          Review posted. Thank you.
        </p>
      )}
      <div className="flex justify-end">
        <Button type="submit">Post review</Button>
      </div>
    </form>
  );
}
