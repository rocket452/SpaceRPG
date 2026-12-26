import React from 'react';
import type { WarController } from '../../game/war/WarController';
import { PANEL } from '../hudParts';

/** The first order of the commander, and how far it is carried out. */
export const OrderCard: React.FC<{ war: WarController }> = ({ war }) => {
  const card = war.commanders.tide.opening?.card();
  if (!card) return null;
  const { who, order, steps, tip } = card;
  return (
    <div className={`${PANEL} w-[27rem] border-l-4 border-[#5fe0d0] px-3 py-2 text-sm leading-snug`}>
      <span className="text-[#7ce9dc]">{who}: </span><b className="font-semibold text-white">{order}</b>
      <div className="mt-1.5 flex gap-1.5 text-xs font-semibold tabular-nums">
        {steps.map(({ text, done, now }) => (
          <span key={text} className={`flex-1 rounded px-2 py-0.5 text-center ${done ? 'bg-emerald-400/20 text-emerald-200' : now ? 'bg-amber-300 text-slate-950' : 'bg-white/10 text-slate-300'}`}>{done ? `✓ ${text}` : text}</span>
        ))}
      </div>
      {tip && <div className="mt-1.5 text-[13px] text-amber-100">{tip}</div>}
    </div>
  );
};
