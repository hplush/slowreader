import { isPhoto, isRoundVideo, type ReaderMedia } from './post.ts'

export type CollageCell = {
  index: number
  media: ReaderMedia
  shape: number
  share: number
}

export type CollageBlock =
  | { cells: CollageCell[]; shape: number; type: 'column' }
  | ({ type: 'cell' } & CollageCell)

export type CollageRow = { blocks: CollageBlock[]; shape: number }

export type MediaCollage = {
  other: ReaderMedia[]
  rows: CollageRow[]
}

type Candidate = {
  column: boolean
  counts: number[]
  height: number
  rows: CollageRow[]
  smallest: number
}

function isVisual(media: ReaderMedia): boolean {
  if (media.type.startsWith('video')) return !isRoundVideo(media)
  return isPhoto(media)
}

function toCell(media: ReaderMedia, index: number): CollageCell {
  let width = media.size?.width
  let height = media.size?.height
  let shape = width && height ? width / height : 1
  return {
    index,
    media,
    shape: Math.min(3, Math.max(0.5, shape)),
    share: 0
  }
}

function splitToCounts(total: number, rows: number): number[][] {
  if (rows === 1) return total >= 1 && total <= 4 ? [[total]] : []
  let result: number[][] = []
  for (let first = 4; first >= 1; first--) {
    for (let rest of splitToCounts(total - first, rows - 1)) {
      result.push([first, ...rest])
    }
  }
  return result
}

function toRow(cells: CollageCell[]): CollageRow {
  return {
    blocks: cells.map(cell => ({ type: 'cell', ...cell })),
    shape: cells.reduce((sum, cell) => sum + cell.shape, 0)
  }
}

function rowsCandidate(cells: CollageCell[], counts: number[]): Candidate {
  let rows: CollageRow[] = []
  let height = 0
  let smallest = Infinity
  let start = 0
  for (let count of counts) {
    let row = toRow(cells.slice(start, start + count))
    start += count
    let rowHeight = 1 / row.shape
    height += rowHeight
    for (let block of row.blocks) {
      smallest = Math.min(smallest, rowHeight, block.shape * rowHeight)
    }
    rows.push(row)
  }
  return { column: false, counts, height, rows, smallest }
}

function columnCandidate(cells: CollageCell[]): Candidate {
  let [first, ...stacked] = cells as [CollageCell, ...CollageCell[]]
  let shape = 1 / stacked.reduce((sum, cell) => sum + 1 / cell.shape, 0)
  let height = 1 / (first.shape + shape)
  let right = shape * height
  let smallest = Math.min(first.shape * height, height, right)
  for (let cell of stacked) smallest = Math.min(smallest, right / cell.shape)
  return {
    column: true,
    counts: [cells.length],
    height,
    rows: [
      {
        blocks: [
          { type: 'cell', ...first },
          { cells: stacked, shape, type: 'column' }
        ],
        shape: first.shape + shape
      }
    ],
    smallest
  }
}

function score(candidate: Candidate): number {
  let growing = candidate.counts.some((count, index) => {
    return index > 0 && count > candidate.counts[index - 1]!
  })
  return Math.abs(candidate.height - 0.6) * (growing ? 1.2 : 1)
}

function layoutPiece(cells: CollageCell[]): CollageRow[] {
  let candidates: Candidate[] = []
  if (cells.length === 3 || cells.length === 4) {
    candidates.push(columnCandidate(cells))
  }
  for (let rows = 1; rows <= 4; rows++) {
    for (let counts of splitToCounts(cells.length, rows)) {
      candidates.push(rowsCandidate(cells, counts))
    }
  }
  let best = Math.max(...candidates.map(i => i.smallest))
  let allowed = candidates.filter(i => {
    return i.smallest >= Math.min(0.2, best - 1e-9)
  })
  // Candidates go in tie order: column, fewer rows, bigger first rows
  return allowed.reduce((a, b) => (score(b) < score(a) - 1e-9 ? b : a)).rows
}

function setShares(rows: CollageRow[]): void {
  let total = rows.reduce((sum, row) => sum + 1 / row.shape, 0)
  for (let row of rows) {
    let height = 1 / row.shape
    for (let block of row.blocks) {
      if (block.type === 'cell') {
        block.share = (block.shape * height ** 2) / total
      } else {
        let width = block.shape * height
        for (let cell of block.cells) {
          cell.share = width ** 2 / cell.shape / total
        }
      }
    }
  }
}

export function everyVideoTakesHalf(collage: MediaCollage): boolean {
  return collage.rows.every(row => {
    return row.blocks.every(block => {
      let cells = block.type === 'cell' ? [block] : block.cells
      return cells.every(cell => {
        let { type } = cell.media
        return (
          !type.startsWith('video') ||
          type.endsWith(';mode=gif') ||
          cell.share >= 0.5
        )
      })
    })
  })
}

/**
 * Albums longer than 10 are cut into near-equal pieces, so the row search
 * stays small and the last row does not get a lonely photo.
 */
export function getMediaCollage(media: ReaderMedia[]): MediaCollage {
  let visual = media.filter(isVisual).map(toCell)
  if (visual.length < 2) return { other: media, rows: [] }
  let pieces = Math.ceil(visual.length / 10)
  let rows: CollageRow[] = []
  let start = 0
  for (let piece = 0; piece < pieces; piece++) {
    let size =
      Math.floor(visual.length / pieces) +
      (piece < visual.length % pieces ? 1 : 0)
    rows.push(...layoutPiece(visual.slice(start, start + size)))
    start += size
  }
  setShares(rows)
  return { other: media.filter(i => !isVisual(i)), rows }
}
