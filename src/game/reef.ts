import { dinnerSpend } from './dinner';
import { HOUSE_COST } from './farm';
import { SEA_ROD_COST, type GameState } from './rules';

const rewards = [
  'Coral grew under the dock!',
  'A seahorse arrived!',
  'A turtle joined the reef!',
  'The shell opened to reveal a pearl!',
  'The turtle earned a crown!',
];

// A player may already have completed later goals when buying the second upgrade.
export function reefNews(previous: GameState, next: GameState): string[] {
  const before = reef(previous).level;
  const { level, goal } = reef(next);
  return level > before ? [...rewards.slice(before, level), goal] : [];
}

// Both upgrades are permanent. Spending never undoes progress, even on an old save.
export function reef(state: GameState) {
  const total =
    state.coins +
    dinnerSpend(state.dinner) +
    state.farm.upgradeSpend +
    state.farm.seedSpend +
    (state.farm.housePaid ? HOUSE_COST : 0) +
    state.dockSpend +
    (state.seaRod ? SEA_ROD_COST : 0);
  if (total < 1) return { level: 0, goal: 'Make a sale to grow coral' };
  if (total < 6) return { level: 1, goal: `Seahorse · ${total}/6 earned` };
  if (!state.hasStall || !state.hasRod)
    return {
      level: 2,
      goal: `Turtle · ${Number(state.hasRod) + Number(state.hasStall)}/2 upgrades`,
    };
  if (!state.ordersFilled) return { level: 3, goal: 'Serve two minnows together for a pearl' };
  if (state.best.buttonfish < 24) return { level: 4, goal: 'Land a 24 cm+ Buttonfish for a crown' };
  return { level: 5, goal: `Reef complete! · ${total} earned` };
}
