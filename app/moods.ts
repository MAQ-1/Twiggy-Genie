import { Coffee, Flame, Leaf, Moon, Soup, type LucideIcon } from "lucide-react";

type Mood = {
  id: string;
  name: string;
  hint: string;
  icon: LucideIcon;
  match: (dish: { name: string; spice_level: number }) => boolean;
};
const named = (words: RegExp) => (dish: { name: string }) => words.test(dish.name);

// Each mood is a plain filter over catalogue names and spice levels.
export const moods: Mood[] = [
  {
    id: "comfort",
    name: "Comforting & warm",
    hint: "Dal makhani, khichdi, idli sambar",
    icon: Soup,
    match: named(/dal makhani|khichdi|sambar|upma|jeera rice|lemon rice/i),
  },
  {
    id: "fiery",
    name: "Fiery & bold",
    hint: "Spice 4 and 5 out of 5",
    icon: Flame,
    match: (dish) => dish.spice_level >= 4,
  },
  {
    id: "light",
    name: "Light & crisp",
    hint: "Dosas, salads, sprouts chaat",
    icon: Leaf,
    match: named(/dosa|salad|sprouts/i),
  },
  {
    id: "late",
    name: "Late-night cravings",
    hint: "Kathi rolls, biryani, noodles",
    icon: Moon,
    match: named(/kathi roll|biryani|noodles|fried rice/i),
  },
  {
    id: "tiffin",
    name: "Evening tiffin",
    hint: "Vada pav, medu vada, chaat",
    icon: Coffee,
    match: named(/vada|bhel|pani puri|dabeli|pav bhaji|chaat/i),
  },
];
