import { readProject, type CodeFile } from "./index"

/** Reads a project beside the page, because thousands of files take a second or two. */
self.onmessage = (e: MessageEvent<CodeFile[]>) => {
  try {
    self.postMessage({ map: readProject(e.data) })
  } catch (err) {
    self.postMessage({ error: err instanceof Error ? err.message : "The code could not be read" })
  }
}
