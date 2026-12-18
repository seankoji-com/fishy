import { dishPrice, menu, OMELETTE_PRICE, type Ingredient } from './dive';
import { CROPS, inStore, store, type Crop, type Farm } from './farm';
import type { GameState } from './rules';

type Fish = 'minnow' | 'buttonfish' | 'eel' | 'mousefish' | 'seal';
type Food = Fish | Crop | Ingredient | 'apple' | 'egg';
type Stock = Partial<Record<Food, number>>;

export interface Portion {
  readonly name: string;
  readonly needs: readonly Food[];
  /** Before the takeaway surcharge. */
  readonly price: number;
}

function recipe(name: string, price: number, ...needs: Food[]): Portion {
  return { name, price, needs };
}

export const nightmare = recipe(
  'Nightmare Fish',
  100,
  'seal',
  'mousefish',
  'buttonfish',
  'buttonfish',
  'buttonfish',
);
const fruit = ['melon', 'banana', 'apple'] as const;
const vegetables = ['carrot', 'cucumber', 'capsicum'] as const;
const recipes = [
  nightmare,
  recipe('Pokebol', 20, 'apple', 'minnow', 'melon', 'capsicum'),
  recipe('Sautéed striped zebra eel', 10, 'eel'),
  ...fruit.flatMap((f) => vegetables.map((v) => recipe('Salad', 16, f, v))),
  recipe('Fish and capsicum', 10, 'minnow', 'minnow', 'capsicum'),
  recipe('Fish and capsicum', 10, 'minnow', 'buttonfish', 'capsicum'),
  recipe('Fish and capsicum', 10, 'buttonfish', 'buttonfish', 'capsicum'),
  recipe('Sushi', 10, 'minnow'),
  recipe('Sushi', 10, 'buttonfish'),
  recipe('Omelette', OMELETTE_PRICE, 'egg'),
];

export function recipesFor(day: number): Portion[] {
  return [
    ...recipes,
    ...menu.map((dish) => recipe(dish.name, dishPrice(day, dish), ...dish.needs)),
  ];
}

export function stockAt(game: GameState): Stock {
  const farm = game.farm;
  const stock: Stock = { ...game.basket, apple: farm.storedApples, egg: farm.eggs };
  for (const crop of CROPS) stock[crop] = inStore(farm, crop);
  for (const item of farm.fridge) stock[item] = (stock[item] ?? 0) + 1;
  return stock;
}

/** Test a reservation without changing the real bucket or fridge. */
export function reserve(stock: Stock, portion: Portion): Stock | null {
  const left = { ...stock };
  for (const food of portion.needs) {
    if (!left[food]) return null;
    left[food]--;
  }
  return left;
}

/** Try all ways to fill a pair before falling back to a solo booking. */
export function portions(stock: Stock, day: number, first: boolean, pair: boolean): Portion[] {
  const choices = recipesFor(day);
  const protect = first && reserve(stock, nightmare);
  let solo: Portion[] = [];
  for (const dish of protect ? [nightmare] : choices) {
    const left = reserve(stock, dish);
    if (!left) continue;
    if (!pair) return [dish];
    if (!solo.length) solo = [dish];
    const second = choices.find((other) => reserve(left, other));
    if (second) return [dish, second];
  }
  return solo;
}

export function spend(game: GameState, portion: Portion) {
  let basket = game.basket;
  let farm: Farm = { ...game.farm };
  farm.meals++;
  for (const item of portion.needs) {
    switch (item) {
      case 'minnow':
      case 'buttonfish':
      case 'eel':
      case 'mousefish':
      case 'seal':
        basket = { ...basket, [item]: basket[item]! - 1 };
        break;
      case 'egg':
        farm.eggs--;
        break;
      case 'apple':
        farm.storedApples--;
        break;
      case 'kelp':
      case 'prawn':
      case 'scallop': {
        const fridge = [...farm.fridge];
        fridge.splice(fridge.indexOf(item), 1);
        farm.fridge = fridge;
        break;
      }
      default:
        farm = store(farm, item, -1);
    }
  }
  return { basket, farm };
}
