import { format, formatDistanceToNow, isValid, parseISO } from "date-fns"

export function timeAgo(iso: string): string {
  const date = parseISO(iso)
  return isValid(date) ? formatDistanceToNow(date, { addSuffix: true }) : ""
}

export function fullDate(iso: string): string {
  const date = parseISO(iso)
  return isValid(date) ? format(date, "d MMM yyyy, HH:mm") : ""
}
