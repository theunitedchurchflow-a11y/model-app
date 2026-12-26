import { Search } from "lucide-react"
import { cn } from "../../utils/cn"
import { Input } from "./Field"

interface SearchBoxProps {
  label: string
  placeholder?: string
  value: string
  onChange: (value: string) => void
  /** Opens the best match. */
  onEnter?: () => void
  className?: string
  "data-cy": string
}

/** Filters a list as someone types. Escape empties it, and Enter goes to what was found. */
export const SearchBox = ({ label, placeholder = label, value, onChange, onEnter, className, ...rest }: SearchBoxProps) => (
  <div className="relative">
    <Search aria-hidden className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-fg-faint" />
    <Input
      type="search"
      data-search="true" // tells the dialog around it that Escape is for this box; browser add-ons may change the type
      aria-label={label}
      placeholder={placeholder}
      className={cn("pl-8", className)}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Escape") onChange("")
        if (e.key !== "Enter") return
        e.preventDefault() // or a text box that gets the cursor next would take this Enter as a new line
        onEnter?.()
      }}
      {...rest}
    />
  </div>
)
