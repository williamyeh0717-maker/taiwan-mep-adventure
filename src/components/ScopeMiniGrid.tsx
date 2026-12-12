import React from 'react';
import { getScopeCells } from '../engine/battleEngine';
import { TargetScope } from '../types/game';

interface ScopeMiniGridProps {
  scope: TargetScope;
  size?: 'sm' | 'md';
  inverted?: boolean;
}

const ROWS: (0 | 1 | 2)[] = [0, 1, 2];
const COLS: (0 | 1 | 2)[] = [0, 1, 2];

/** 3×3 迷你九宮格範圍圖示：一眼辨識單體／橫排／直排／十字型／X字斜角／2×2方陣／全體 */
export const ScopeMiniGrid: React.FC<ScopeMiniGridProps> = ({
  scope,
  size = 'sm',
  inverted = false,
}) => {
  const anchorRow: 0 | 1 | 2 = scope === 'enemy_2x2' ? 0 : 1;
  const anchorCol: 0 | 1 | 2 = scope === 'enemy_2x2' ? 0 : 1;
  const activeCells = getScopeCells(scope, anchorRow, anchorCol);
  const activeSet = new Set(activeCells.map((c) => `${c.row},${c.col}`));

  const isAlly =
    scope === 'ally_single_low_hp' ||
    scope === 'ally_row' ||
    scope === 'ally_col' ||
    scope === 'ally_cross' ||
    scope === 'ally_all' ||
    scope === 'self';

  const boxSize = size === 'sm' ? 'w-5 h-5 gap-[1.5px] p-[2px]' : 'w-6 h-6 gap-[2px] p-[2px]';

  return (
    <div
      className={`inline-grid grid-cols-3 grid-rows-3 rounded bg-slate-950/75 border border-slate-700/80 shrink-0 ${boxSize}`}
      aria-hidden="true"
    >
      {ROWS.map((r) =>
        COLS.map((c) => {
          const isHit = activeSet.has(`${r},${c}`);
          const isCenter =
            r === anchorRow &&
            c === anchorCol &&
            scope !== 'enemy_all' &&
            scope !== 'ally_all' &&
            scope !== 'enemy_2x2';

          let cellClass = inverted ? 'bg-slate-950/35' : 'bg-slate-700/50';
          if (isHit) {
            if (isAlly) {
              cellClass = isCenter ? 'bg-emerald-200' : 'bg-emerald-400';
            } else if (scope === 'enemy_single') {
              cellClass = 'bg-amber-300';
            } else {
              cellClass = isCenter ? 'bg-amber-200' : 'bg-rose-400';
            }
          }

          return <span key={`${r}-${c}`} className={`rounded-[1px] ${cellClass}`} />;
        })
      )}
    </div>
  );
};
