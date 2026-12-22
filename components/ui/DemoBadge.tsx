/**
 * Marks fictional demo records (Supabase mode only). Place it inside a relatively positioned photo:
 * bottom-left, so it never covers the top-left "Open now" / "Unavailable" pill or the top-right save button.
 */
export function DemoBadge() {
  return (
    <span className="absolute bottom-2.5 left-2.5 rounded-full bg-ink/70 px-2.5 py-0.5 text-[10px] font-medium uppercase tracking-[0.12em] text-canvas backdrop-blur">
      Demo
    </span>
  );
}
