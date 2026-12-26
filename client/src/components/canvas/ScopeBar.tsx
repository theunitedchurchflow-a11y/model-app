import { LayoutGrid, Waypoints } from "lucide-react"
import { Button } from "../shared/Button"
import { Select } from "../shared/Field"

interface ScopeBarProps {
  folders: string[]
  folder: string
  onFolder: (folder: string) => void
  /** Whether only the chosen model and what it connects to is shown. */
  connected: boolean
  onConnected: (on: boolean) => void
  /** The name of what is chosen in the diagram. */
  chosen: string | null
  /** Given when the models stand in one tall tower. */
  onArrange?: (() => void) | undefined
}

/** For diagrams with too many models to look at together. */
export function ScopeBar({ folders, folder, onFolder, connected, onConnected, chosen, onArrange }: ScopeBarProps) {
  return (
    <div className="pointer-events-none absolute inset-x-3 top-3 z-10 flex flex-wrap items-center gap-2 [&>*]:pointer-events-auto">
      {folders.length > 0 && (
        <Select
          aria-label="Show models of"
          data-cy="scope-folder"
          wrapperClassName="w-60 max-w-full"
          className="h-8 shadow-card"
          value={folder}
          onChange={(e) => onFolder(e.target.value)}
        >
          <option value="">All folders</option>
          {folders.map((f) => (
            <option key={f} value={f}>
              {f}
            </option>
          ))}
        </Select>
      )}
      {connected ? (
        <Button size="sm" className="shadow-card" data-cy="scope-all" icon={<Waypoints className="size-4" />} onClick={() => onConnected(false)}>
          Show all models again
        </Button>
      ) : (
        chosen && (
          <Button size="sm" className="shadow-card" data-cy="scope-connected" icon={<Waypoints className="size-4" />} onClick={() => onConnected(true)}>
            Only {chosen} and its connections
          </Button>
        )
      )}
      {onArrange && !connected && !folder && (
        <Button size="sm" variant="primary" data-cy="scope-arrange" icon={<LayoutGrid className="size-4" />} onClick={onArrange}>
          Arrange to fit the screen
        </Button>
      )}
    </div>
  )
}
