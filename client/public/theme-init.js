// Runs before the first paint, so a dark-theme visitor never sees a white flash. Mirrors contexts/ThemeContext.tsx.
;(function () {
  var stored = null
  try {
    stored = localStorage.getItem("rdb-theme")
  } catch {
    /* storage is blocked: fall back to the system setting */
  }
  var dark = stored === "dark" || (stored !== "light" && matchMedia("(prefers-color-scheme: dark)").matches)
  document.documentElement.classList.toggle("dark", dark)
})()
