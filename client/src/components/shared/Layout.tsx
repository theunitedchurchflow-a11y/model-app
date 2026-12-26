import { BookOpen, KeyRound, LayoutGrid, LogOut, Moon, Sparkles, Sun, UserRound } from "lucide-react"
import { useState } from "react"
import { Link, NavLink, Outlet, useNavigate } from "react-router-dom"
import { useAuth } from "../../contexts/AuthContext"
import { useTheme } from "../../contexts/ThemeContext"
import { cn } from "../../utils/cn"
import { AiTokenIndicator } from "../ai/AiTokenIndicator"
import { IconButton } from "./Button"
import { ChangePasswordDialog } from "./ChangePasswordDialog"
import { Logo } from "./Display"
import { Menu } from "./Menu"

export function ThemeToggle() {
  const { theme, toggle } = useTheme()
  return (
    <IconButton label={theme === "dark" ? "Use light theme" : "Use dark theme"} data-cy="theme-toggle" onClick={toggle}>
      {theme === "dark" ? <Sun /> : <Moon />}
    </IconButton>
  )
}

export function AccountMenu() {
  const { user, signOut } = useAuth()
  const navigate = useNavigate()
  const [changing, setChanging] = useState(false)
  if (!user) return null
  return (
    <>
      <Menu
        heading={
          <span className="block max-w-56">
            <span className="block truncate font-medium text-fg">{user.name}</span>
            <span className="block truncate">{user.email}</span>
          </span>
        }
        trigger={
          <button
            type="button"
            data-cy="account-menu"
            aria-label="Account"
            className="grid size-8 shrink-0 place-items-center rounded-full bg-hover text-[13px] font-semibold uppercase hover:bg-line"
          >
            {user.name.trim()[0] ?? <UserRound className="size-4" />}
          </button>
        }
        items={[
          { name: "account-ai", label: "AI settings", icon: <Sparkles />, onSelect: () => void navigate("/settings") },
          { name: "account-password", label: "Change password", icon: <KeyRound />, onSelect: () => setChanging(true) },
          { name: "account-sign-out", label: "Sign out", icon: <LogOut />, onSelect: () => void signOut(), separated: true },
        ]}
      />
      <ChangePasswordDialog open={changing} onClose={() => setChanging(false)} />
    </>
  )
}

const NAV = [
  { to: "/", label: "Projects", icon: LayoutGrid },
  { to: "/learn", label: "Learn", icon: BookOpen },
]

/** The frame of every page except the workspace, which needs the whole window. */
export function Layout() {
  return (
    <div className="flex min-h-full flex-col">
      <header className="sticky top-0 z-30 border-b bg-surface">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-4 px-4 sm:px-6">
          <Link to="/" data-cy="home" aria-label="RelateDB home">
            <Logo />
          </Link>
          <nav aria-label="Main" className="flex gap-1 sm:ml-4">
            {NAV.map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                end={to === "/"}
                data-cy={`nav-${label.toLowerCase()}`}
                className={({ isActive }) =>
                  cn("flex h-8 items-center gap-2 rounded-md px-2.5 font-medium text-fg-muted hover:text-fg", isActive && "bg-subtle text-fg")
                }
              >
                <Icon className="size-4 max-sm:hidden" aria-hidden />
                {label}
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-1.5">
            <AiTokenIndicator />
            <ThemeToggle />
            <AccountMenu />
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
        <Outlet />
      </main>
    </div>
  )
}
