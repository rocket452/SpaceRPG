import React from 'react';
import { Tone, TONE_COLOR, TONE_TEXT } from '../../game/singingStorm/stormData';

/** A ship seen from above with the two sides lit that match a colour. Readable without telling the colours apart. */
export const ToneIcon: React.FC<{ tone: Tone; size?: number; dim?: boolean }> = ({ tone, size = 34, dim }) => (
  <svg width={size} height={size} viewBox="-20 -20 40 40" role="img" aria-label={`${tone}: ${TONE_TEXT[tone]}`} opacity={dim ? 0.55 : 1}>
    <circle r={19} fill="#06121b" fillOpacity={0.9} stroke={TONE_COLOR[tone]} strokeWidth={1.2} />
    <path d="M 0 -8 L 5.5 6 L 0 3 L -5.5 6 Z" fill="#dfeaf0" />
    {(tone === 'gold' ? [0, 180] : [90, 270]).map((turn) => (
      <path key={turn} transform={`rotate(${turn})`} d="M -9.2 -9.2 A 13 13 0 0 1 9.2 -9.2" fill="none" stroke={TONE_COLOR[tone]} strokeWidth={4.6} strokeLinecap="round" />
    ))}
  </svg>
);
