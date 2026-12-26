const whole = new Intl.NumberFormat("en-GB")
const short = new Intl.NumberFormat("en-GB", { notation: "compact", maximumFractionDigits: 1 })

export const count = (n: number): string => whole.format(n)
/** 12,300 → 12.3K */
export const compact = (n: number): string => short.format(n)
export const tokens = (n: number): string => `${whole.format(n)} ${Math.abs(n) === 1 ? "token" : "tokens"}`
