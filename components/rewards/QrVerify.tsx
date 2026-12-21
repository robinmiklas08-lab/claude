'use client';

import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Sheet } from '@/components/ui/Sheet';
import { demoMatrix } from '@/lib/qr';
import { useAppStore } from '@/lib/store';

/** Demo QR verification: shows a code, simulates staff scanning it. */
export function QrVerify({ restaurantName, restaurantId }: { restaurantName: string; restaurantId: string }) {
  const [open, setOpen] = useState(false);
  const [verified, setVerified] = useState(false);
  const { toast } = useAppStore();
  const code = useMemo(() => `RESTO-${restaurantId.toUpperCase()}-${new Date().getDate()}-DEMO`, [restaurantId]);
  const matrix = useMemo(() => demoMatrix(code), [code]);

  return (
    <>
      <Button variant="outline" size="sm" onClick={() => { setVerified(false); setOpen(true); }}>
        Show demo code
      </Button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Demo visit check">
        <div className="flex flex-col items-center gap-5 text-center">
          <p className="text-sm text-muted">Show this at {restaurantName}. Staff scan it to confirm your visit and stamp your card.</p>
          <div className="rounded-3xl bg-white p-5 shadow-soft">
            <div
              role="img"
              aria-label={`Demo verification code ${code}`}
              className="grid grid-cols-[repeat(21,_minmax(0,_1fr))] gap-[2px]"
              style={{ width: 220, height: 220 }}
            >
              {matrix.flat().map((on, i) => (
                <span key={i} className={on ? 'bg-ink' : 'bg-transparent'} />
              ))}
            </div>
          </div>
          <p className="font-mono text-xs tracking-wider text-muted">{code}</p>
          <p className="text-[11px] text-muted">Demo code — not scannable.</p>
          {verified ? (
            <p className="rounded-full bg-emerald-100 px-4 py-2 text-sm text-emerald-900">Verified · visit recorded</p>
          ) : (
            <Button onClick={() => { setVerified(true); toast('Visit verified (demo)'); }}>Simulate staff scan</Button>
          )}
        </div>
      </Sheet>
    </>
  );
}
