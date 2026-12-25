import React, { useEffect, useState } from 'react';
import { Maximize, Minimize } from 'lucide-react';

interface FullscreenButtonProps {
  className: string;
  /** Where a refusal is explained. */
  note?: 'above' | 'below';
}

/** Shows the game on the whole screen. A browser, or a page that holds the game in a frame, may refuse that. */
export const FullscreenButton: React.FC<FullscreenButtonProps> = ({ className, note = 'above' }) => {
  const [full, setFull] = useState(!!document.fullscreenElement);
  const [refused, setRefused] = useState(false);

  useEffect(() => {
    const changed = () => setFull(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', changed);
    return () => document.removeEventListener('fullscreenchange', changed);
  }, []);

  useEffect(() => {
    if (!refused) return;
    const timer = window.setTimeout(() => setRefused(false), 5000);
    return () => window.clearTimeout(timer);
  }, [refused]);

  // iPhones have no fullscreen for pages
  if (!document.documentElement.requestFullscreen) return null;

  const toggle = async (e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur(); // or the next press of Space, which is also a control of the game, would click it again
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
      setRefused(false);
    } catch {
      setRefused(true);
    }
  };

  const text = full ? 'Leave fullscreen (Esc)' : 'Fullscreen';
  return (
    <div className="relative">
      <button onClick={toggle} title={text} aria-label={text} className={`grid h-full place-items-center ${className}`}>
        {full ? <Minimize size={16} /> : <Maximize size={16} />}
      </button>
      {refused && (
        <div role="status" className={`absolute right-0 z-50 w-56 rounded-lg bg-[#071621] px-3 py-2 text-xs leading-snug text-slate-100 shadow-lg ${note === 'above' ? 'bottom-full mb-1.5' : 'top-full mt-1.5'}`}>
          Fullscreen is blocked on this page. F11 does the same in most browsers.
        </div>
      )}
    </div>
  );
};
