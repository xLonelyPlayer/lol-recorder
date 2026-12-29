/** Safe reading of JSON that another program wrote. Every shape gives a usable value. */
export type Fields = Readonly<Record<string, unknown>>

export const fields = (value: unknown): Fields => typeof value === 'object' && value !== null ? value as Fields : {}
export const list = (value: unknown): readonly Fields[] => Array.isArray(value) ? value.map(fields) : []
export const number = (value: unknown): number => typeof value === 'number' ? value : 0
