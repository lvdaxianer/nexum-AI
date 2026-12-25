export type CsvByteSource = {
  readonly sizeBytes: number
  readonly read: (offset: number, length: number, signal?: AbortSignal) => Promise<Uint8Array>
}

export type CsvRecord = {
  readonly rowNumber: number
  readonly fields: readonly string[]
}

export type CsvStreamOptions = {
  readonly signal?: AbortSignal
  readonly chunkBytes?: number
  readonly maxRecordChars?: number
}

export async function* iterateCsvRecords(source: CsvByteSource, options: CsvStreamOptions = {}): AsyncGenerator<CsvRecord> {
  const chunkBytes = options.chunkBytes ?? 64 * 1024
  const maxRecordChars = options.maxRecordChars ?? 1024 * 1024
  const decoder = new TextDecoder("utf-8", { fatal: true })
  const fields: string[] = []
  let field = ""
  let rowNumber = 0
  let inQuotes = false
  let quotePending = false
  let skipLineFeed = false
  let offset = 0

  const append = (value: string) => {
    field += value
    if (field.length > maxRecordChars) throw new Error("CSV record exceeds the parser limit")
  }
  const finishRecord = (): CsvRecord => {
    fields.push(field)
    field = ""
    rowNumber += 1
    const record = { rowNumber, fields: fields.slice() }
    fields.length = 0
    return record
  }

  while (offset < source.sizeBytes) {
    assertCsvNotAborted(options.signal)
    const bytes = await source.read(offset, Math.min(chunkBytes, source.sizeBytes - offset), options.signal)
    if (bytes.byteLength === 0) break
    offset += bytes.byteLength
    const text = decoder.decode(bytes, { stream: offset < source.sizeBytes })
    for (let index = 0; index < text.length; index += 1) {
      const character = text[index]!
      if (skipLineFeed) {
        skipLineFeed = false
        if (character === "\n") continue
      }
      if (quotePending) {
        quotePending = false
        if (character === '"') {
          append('"')
          continue
        }
        inQuotes = false
      }
      if (inQuotes) {
        if (character === '"') {
          quotePending = true
          continue
        }
        append(character === "\r" ? "\n" : character)
        continue
      }
      if (character === '"' && field.length === 0) {
        inQuotes = true
        continue
      }
      if (character === ",") {
        fields.push(field)
        field = ""
        continue
      }
      if (character === "\n" || character === "\r") {
        if (character === "\r") skipLineFeed = true
        yield finishRecord()
        continue
      }
      append(character)
    }
  }

  assertCsvNotAborted(options.signal)
  const tail = decoder.decode()
  if (tail.length > 0) {
    for (const character of tail) {
      if (character === "\n" || character === "\r") {
        yield finishRecord()
        continue
      }
      append(character)
    }
  }
  if (quotePending) inQuotes = false
  if (inQuotes) throw new Error("CSV contains an unterminated quoted field")
  if (field.length > 0 || fields.length > 0) yield finishRecord()
}

function assertCsvNotAborted(signal: AbortSignal | undefined) {
  if (signal?.aborted) throw new Error("CSV scan cancelled")
}
