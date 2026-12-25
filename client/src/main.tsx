import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { RouterProvider } from "react-router-dom"
import { TipProvider } from "./components/shared/Tip"
import { AuthProvider } from "./contexts/AuthContext"
import { ThemeProvider } from "./contexts/ThemeContext"
import { ToastProvider } from "./contexts/ToastContext"
import { router } from "./router"
import { ApiError } from "./transport/http"
import "./styles/globals.css"

const queryClient = new QueryClient({
  // Only a lost connection or a server fault is worth trying again. A refusal stays a refusal.
  defaultOptions: {
    queries: {
      retry: (count, error) => count < 2 && error instanceof ApiError && (error.statusCode === 0 || error.statusCode >= 502),
      refetchOnWindowFocus: false,
    },
  },
})

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <ToastProvider>
          <TipProvider>
            <AuthProvider>
              <RouterProvider router={router} />
            </AuthProvider>
          </TipProvider>
        </ToastProvider>
      </ThemeProvider>
    </QueryClientProvider>
  </StrictMode>,
)
