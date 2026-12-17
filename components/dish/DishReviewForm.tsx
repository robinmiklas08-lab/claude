'use client';

import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { useAppStore } from '@/lib/store';
import type { ReviewTarget } from '@/lib/types';

export function ReviewForm({ target, label }: { target: ReviewTarget; label: string }) {
  const { addReview } = useAppStore();
  const [rating, setRating] = useState(0);
  const [hover, setHover] = useState(0);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (rating === 0) return setError('Pick a rating first.');
    if (text.trim().length < 12) return setError('Tell us a little more (at least 12 characters).');
    setError(null);
    addReview({ target, rating, text: text.trim() });
    setRating(0);
    setText('');
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4 rounded-3xl bg-card p-5 md:p-6" aria-label={`Write a review for ${label}`}>
      <div>
        <p className="font-serif text-xl">Write a review</p>
        <p className="text-xs text-muted">Reviews earn +50 RESTO points.</p>
      </div>
      <div className="flex gap-1" role="radiogroup" aria-label="Rating">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={rating === n}
            aria-label={`${n} star${n > 1 ? 's' : ''}`}
            onMouseEnter={() => setHover(n)}
            onMouseLeave={() => setHover(0)}
            onClick={() => setRating(n)}
            className={(hover || rating) >= n ? 'text-accent' : 'text-muted/40'}
          >
            <Icon name="star" size={26} className="fill-current" />
          </button>
        ))}
      </div>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={4}
        placeholder="What did you order, what stood out, would you go back?"
        className="w-full rounded-2xl border border-ink/10 bg-canvas p-4 text-sm placeholder:text-muted/70 focus:border-accent focus:outline-none focus:ring-4 focus:ring-accent/15"
      />
      {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
      <div className="flex justify-end">
        <Button type="submit">Post review</Button>
      </div>
    </form>
  );
}
