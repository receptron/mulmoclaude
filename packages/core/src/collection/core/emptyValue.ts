/** Whether a field holds nothing. NOT a truthiness check — `0` and `false` are values. */
export const isEmptyValue = (value: unknown): boolean => value === undefined || value === null || value === "";
