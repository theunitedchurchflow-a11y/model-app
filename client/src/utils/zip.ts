const table = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
const crc32 = (bytes: Uint8Array) => (bytes.reduce((c, b) => table[(c ^ b) & 0xff] ^ (c >>> 8), 0xffffffff) ^ 0xffffffff) >>> 0

/** A plain, uncompressed ZIP. Enough for a handful of source files, without another dependency. */
export function zip(files: { name: string; text: string }[]): Blob {
  const encoder = new TextEncoder()
  const parts: Uint8Array<ArrayBuffer>[] = []
  const directory: Uint8Array<ArrayBuffer>[] = []
  let offset = 0
  const record = (signature: number, size: number, fields: [at: number, value: number, bytes: 2 | 4][]) => {
    const bytes = new Uint8Array(size)
    const view = new DataView(bytes.buffer)
    view.setUint32(0, signature, true)
    for (const [at, value, width] of fields)
      if (width === 2) view.setUint16(at, value, true)
      else view.setUint32(at, value, true)
    return bytes
  }
  for (const file of files) {
    const name = encoder.encode(file.name)
    const data = encoder.encode(file.text)
    const crc = crc32(data)
    // 0x0800 marks the names as UTF-8. 0x21 is 1 January 1980, the earliest date the format has.
    parts.push(
      record(0x04034b50, 30, [
        [4, 20, 2],
        [6, 0x0800, 2],
        [12, 0x21, 2],
        [14, crc, 4],
        [18, data.length, 4],
        [22, data.length, 4],
        [26, name.length, 2],
      ]),
      name,
      data,
    )
    directory.push(
      record(0x02014b50, 46, [
        [4, 20, 2],
        [6, 20, 2],
        [8, 0x0800, 2],
        [14, 0x21, 2],
        [16, crc, 4],
        [20, data.length, 4],
        [24, data.length, 4],
        [28, name.length, 2],
        [42, offset, 4],
      ]),
      name,
    )
    offset += 30 + name.length + data.length
  }
  const size = directory.reduce((n, d) => n + d.length, 0)
  const end = record(0x06054b50, 22, [
    [8, files.length, 2],
    [10, files.length, 2],
    [12, size, 4],
    [16, offset, 4],
  ])
  return new Blob([...parts, ...directory, end], { type: "application/zip" })
}
