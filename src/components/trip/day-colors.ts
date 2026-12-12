/** Same order as the --color-day-* tokens in globals.css. Plan list and map share these. */
export const DAY_COLORS = ["#ff6b5b", "#2f6bff", "#9b3fd1", "#e08a00", "#0f9d8a", "#d6336c", "#4d7c0f"];
export const dayColor = (day: number) => DAY_COLORS[(day - 1) % DAY_COLORS.length];
