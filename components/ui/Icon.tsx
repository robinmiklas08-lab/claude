import type { SVGProps } from 'react';

export type IconName =
  | 'discover' | 'search' | 'feed' | 'rewards' | 'profile' | 'heart' | 'bookmark' | 'comment'
  | 'share' | 'map' | 'list' | 'pin' | 'clock' | 'filter' | 'close' | 'chevron' | 'plus'
  | 'check' | 'qr' | 'gift' | 'bell' | 'lock' | 'arrow' | 'user' | 'bookmarkFill' | 'heartFill'
  | 'sparkle' | 'star';

const paths: Record<IconName, string[]> = {
  discover: ['M3 10.5 12 3l9 7.5', 'M5 9.5V21h14V9.5', 'M10 21v-6h4v6'],
  search: ['M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14z', 'M20 20l-4.2-4.2'],
  feed: ['M4 4h16v16H4z', 'M4 9h16', 'M9 4v16'],
  rewards: ['M12 3l2.6 5.4 5.9.9-4.3 4.1 1 5.9L12 16.7 6.8 19.3l1-5.9-4.3-4.1 5.9-.9z'],
  profile: ['M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', 'M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6'],
  heart: ['M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z'],
  heartFill: ['M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z'],
  bookmark: ['M6 3h12v18l-6-4-6 4z'],
  bookmarkFill: ['M6 3h12v18l-6-4-6 4z'],
  comment: ['M4 5h16v11H9l-5 4z'],
  share: ['M4 12v7h16v-7', 'M12 3v12', 'M7 8l5-5 5 5'],
  map: ['M9 4 3 6v14l6-2 6 2 6-2V4l-6 2z', 'M9 4v14', 'M15 6v14'],
  list: ['M8 6h13', 'M8 12h13', 'M8 18h13', 'M3 6h.01', 'M3 12h.01', 'M3 18h.01'],
  pin: ['M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z', 'M12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z'],
  clock: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', 'M12 7v5l3 2'],
  filter: ['M4 6h16', 'M7 12h10', 'M10 18h4'],
  close: ['M6 6l12 12', 'M18 6 6 18'],
  chevron: ['M9 6l6 6-6 6'],
  plus: ['M12 5v14', 'M5 12h14'],
  check: ['M5 12.5l4.5 4.5L19 7.5'],
  qr: ['M3 3h7v7H3z', 'M14 3h7v7h-7z', 'M3 14h7v7H3z', 'M14 14h3v3h-3z', 'M19 14h2v2h-2z', 'M14 19h2v2h-2z', 'M19 19h2v2h-2z'],
  gift: ['M3 9h18v4H3z', 'M5 13h14v8H5z', 'M12 9v12', 'M12 9a3 3 0 1 1-3-3c2 0 3 3 3 3zM12 9a3 3 0 1 0 3-3c-2 0-3 3-3 3z'],
  bell: ['M6 16V11a6 6 0 0 1 12 0v5l2 2H4z', 'M10 21h4'],
  lock: ['M5 11h14v10H5z', 'M8 11V7a4 4 0 0 1 8 0v4'],
  arrow: ['M5 12h14', 'M13 6l6 6-6 6'],
  user: ['M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', 'M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6'],
  sparkle: ['M12 3v4', 'M12 17v4', 'M3 12h4', 'M17 12h4', 'M6 6l2.5 2.5', 'M15.5 15.5 18 18', 'M6 18l2.5-2.5', 'M15.5 8.5 18 6'],
  star: ['M12 3.5l2.6 5.5 6 .8-4.4 4.1 1.1 6L12 17.1l-5.3 2.8 1.1-6-4.4-4.1 6-.8z'],
};

export function Icon({ name, size = 20, ...props }: { name: IconName; size?: number } & SVGProps<SVGSVGElement>) {
  const filled = name === 'heartFill' || name === 'bookmarkFill';
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      {paths[name].map((d, i) => (
        <path key={i} d={d} />
      ))}
    </svg>
  );
}
