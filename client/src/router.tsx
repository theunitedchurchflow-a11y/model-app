import type { ComponentType } from "react"
import { createBrowserRouter } from "react-router-dom"
import { RedirectIfSignedIn, RequireAuth } from "./components/shared/AuthGates"
import { Layout } from "./components/shared/Layout"
import { FullPageLoader } from "./components/shared/States"
import { RouteError } from "./components/shared/RouteError"

const page = (load: () => Promise<{ default: ComponentType }>) => async () => ({ Component: (await load()).default })

export const router = createBrowserRouter([
  {
    errorElement: <RouteError />,
    hydrateFallbackElement: <FullPageLoader />,
    children: [
      {
        element: <RedirectIfSignedIn />,
        children: [
          { path: "/sign-in", lazy: page(() => import("./pages/auth/SignInPage")) },
          { path: "/sign-up", lazy: page(() => import("./pages/auth/SignUpPage")) },
        ],
      },
      {
        element: <RequireAuth />,
        children: [
          {
            element: <Layout />,
            children: [
              { path: "/", lazy: page(() => import("./pages/dashboard/DashboardPage")) },
              { path: "/settings", lazy: page(() => import("./pages/settings/SettingsPage")) },
              { path: "/learn", lazy: page(() => import("./pages/learn/LearnPage")) },
              { path: "/learn/:lessonId", lazy: page(() => import("./pages/learn/LessonPage")) },
            ],
          },
          { path: "/project/:id", lazy: page(() => import("./pages/workspace/WorkspacePage")) },
        ],
      },
      { path: "/invite/:token", lazy: page(() => import("./pages/auth/InvitePage")) },
      { path: "*", lazy: page(() => import("./pages/system/NotFoundPage")) },
    ],
  },
])
