import { diet, type Dish } from "./discovery";

const groups = ["All", "Veg", "Jain", "Egg", "Non-veg"];
const allergens = ["dairy", "gluten", "soy", "peanut", "tree_nut", "egg", "shellfish"];
export type Choices = {
  q: string;
  group: string;
  excluded: string[];
  min: string;
  max: string;
  minutes: string;
  spice: string;
};
export const anything: Choices = { q: "", group: "All", excluded: [], min: "", max: "", minutes: "", spice: "" };

// The text search is left to the caller, because it can also match a restaurant.
export function fits(d: Dish, c: Choices) {
  return (
    (c.group === "All" || diet(d).split(" · ").includes(c.group)) &&
    !d.allergens.some((a) => c.excluded.includes(a)) &&
    d.price >= Number(c.min || 0) &&
    d.price <= Number(c.max || Infinity) &&
    d.etaMinutes <= Number(c.minutes || Infinity) &&
    d.spice_level <= Number(c.spice || 5)
  );
}
export function active(c: Choices) {
  return (
    [c.group !== "All", c.min || c.max, c.minutes, c.spice].filter(Boolean).length + c.excluded.length
  );
}
type Props = { choices: Choices; set: (change: Partial<Choices>) => void };

export function DietChips({ choices, set }: Props) {
  return (
    <div className="chips" role="group" aria-label="Diet">
      {groups.map((g) => (
        <button key={g} aria-pressed={choices.group === g} onClick={() => set({ group: g })}>
          {g}
        </button>
      ))}
    </div>
  );
}
export function DishFields({ choices, set }: Props) {
  const amount = (key: "min" | "max", label: string) => (
    <label>
      {label}
      <input
        type="number"
        min="0"
        inputMode="numeric"
        value={choices[key]}
        onChange={(e) => set({ [key]: e.target.value })}
      />
    </label>
  );
  return (
    <>
      <div className="field">
        <h3>Delivery time</h3>
        <label className="check">
          <input
            type="checkbox"
            checked={choices.minutes === "30"}
            onChange={(e) => set({ minutes: e.target.checked ? "30" : "" })}
          />
          30 minutes or less
        </label>
        <label>
          Max minutes
          <input
            type="number"
            min="0"
            inputMode="numeric"
            placeholder="Any"
            value={choices.minutes}
            onChange={(e) => set({ minutes: e.target.value })}
          />
        </label>
      </div>
      <div className="field">
        <h3>Dish price</h3>
        <div className="pair">
          {amount("min", "Min ₹")}
          {amount("max", "Max ₹")}
        </div>
      </div>
      <div className="field">
        <h3>Spice</h3>
        <select aria-label="Max spice" value={choices.spice} onChange={(e) => set({ spice: e.target.value })}>
          <option value="">Any spice level</option>
          {[0, 1, 2, 3, 4].map((n) => (
            <option key={n} value={n}>
              {n ? "Up to " + n + " out of 5" : "No spice"}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <h3>Leave out dishes listing</h3>
        <div className="checks">
          {allergens.map((a) => (
            <label key={a} className="check">
              <input
                type="checkbox"
                checked={choices.excluded.includes(a)}
                onChange={(e) =>
                  set({
                    excluded: e.target.checked
                      ? [...choices.excluded, a]
                      : choices.excluded.filter((x) => x !== a),
                  })
                }
              />
              {a.replace("_", " ")}
            </label>
          ))}
        </div>
        <small>Filters this page only. Save allergies in your profile.</small>
      </div>
    </>
  );
}
