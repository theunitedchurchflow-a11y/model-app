import type { AiAttachment } from "../types/ai.types"

/** The server accepts 2 MB for the whole request. This leaves room for the text. */
export const MAX_ATTACHED = 1_800_000
const LONGEST_SIDE = 1600

const toBase64 = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "")
    reader.onerror = () => reject(new Error("That file could not be read."))
    reader.readAsDataURL(blob)
  })

/** A photo from a phone is many megabytes. This size still shows every word of a diagram. */
async function shrink(file: File): Promise<Blob> {
  const picture = await createImageBitmap(file).catch(() => {
    throw new Error(`${file.name} is not a picture this browser can open.`)
  })
  const scale = Math.min(1, LONGEST_SIDE / Math.max(picture.width, picture.height))
  const canvas = document.createElement("canvas")
  canvas.width = Math.max(1, Math.round(picture.width * scale))
  canvas.height = Math.max(1, Math.round(picture.height * scale))
  const context = canvas.getContext("2d")
  if (!context) throw new Error("This browser cannot prepare the picture.")
  // JPEG has no transparency, and a transparent diagram would turn black.
  context.fillStyle = "#ffffff"
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(picture, 0, 0, canvas.width, canvas.height)
  picture.close()
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.85))
  if (!blob) throw new Error("This browser cannot prepare the picture.")
  return blob
}

export async function readAttachment(file: File): Promise<AiAttachment> {
  const isPdf = file.type === "application/pdf"
  if (!isPdf && !file.type.startsWith("image/")) throw new Error(`${file.name} is not a picture or a PDF.`)
  // Checked before it is read, so that a huge file does not freeze the page.
  if (isPdf && file.size * 1.4 > MAX_ATTACHED) throw new Error(`${file.name} is too large. A PDF can be up to 1.2 MB.`)
  return { mimeType: isPdf ? "application/pdf" : "image/jpeg", data: await toBase64(isPdf ? file : await shrink(file)), name: file.name.slice(0, 120) }
}
