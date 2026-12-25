import type { DeleteRule } from "../../engine/types"

/** What each rule means, in the names of the two models. */
export const deleteRules = (parent: string, children: string): { value: DeleteRule; label: string; about: string }[] => [
  { value: "restrict", label: "Restrict", about: `Refuse while any ${children} still point to it.` },
  { value: "cascade", label: "Cascade", about: `Delete its ${children} too.` },
  { value: "set-null", label: "Set null", about: `Keep the ${children}, without a ${parent}.` },
]
