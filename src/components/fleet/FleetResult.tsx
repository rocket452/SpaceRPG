import React from 'react';

interface FleetResultProps {
  won: boolean;
  title: string;
  text: string;
  onAgain: () => void;
  onShips: () => void;
  onMissions: () => void;
}

export const FleetResult: React.FC<FleetResultProps> = ({ won, title, text, onAgain, onShips, onMissions }) => (
  <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/35 p-4">
    <div className="w-full max-w-lg space-y-4 rounded-2xl border border-slate-700 bg-[#0d0b16]/95 p-5 text-slate-100">
      <div>
        <h2 className="text-2xl font-bold" style={{ color: won ? '#ffd98a' : '#ff9a8a' }}>{title}</h2>
        <p className="mt-1 text-sm text-slate-300">{text}</p>
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        <button onClick={onMissions} className="rounded-lg px-4 py-2 text-sm text-slate-300 hover:text-white">Other missions</button>
        <button onClick={onShips} className="rounded-lg border border-slate-600 px-4 py-2 text-sm hover:bg-slate-800">Change ship</button>
        <button onClick={onAgain} className="rounded-lg bg-amber-300 px-6 py-2 font-bold text-slate-950 hover:bg-amber-200">{won ? 'Fight again' : 'Try again'}</button>
      </div>
    </div>
  </div>
);
