import { atom, effect, type ReadableAtom } from 'nanostores'

export interface BusyValue {
  blocking?: boolean
  label: string
  progress?: number
}

interface Task {
  blocking: boolean
  label: ReadableAtom<string> | undefined
  progress?: number
}

let $tasks = atom<Task[]>([])

/**
 * Task to show in the loader over whole app.
 */
export const busy = atom<BusyValue | false>(false)

/**
 * Show loader over whole app until task is running.
 */
export async function busyDuring<Value>(
  label: ReadableAtom<string> | undefined,
  cb: (
    setProgress: (progress: number) => void,
    setLabel: (label: ReadableAtom<string>) => void
  ) => Promise<Value>,
  blocking = false
): Promise<Value> {
  let task: Task = { blocking, label }
  $tasks.set([...$tasks.get(), task])
  try {
    return await cb(
      progress => {
        task.progress = progress
        $tasks.set([...$tasks.get()])
      },
      changed => {
        task.label = changed
        $tasks.set([...$tasks.get()])
      }
    )
  } finally {
    $tasks.set($tasks.get().filter(i => i !== task))
  }
}

effect($tasks, tasks => {
  if (tasks.length === 0) {
    busy.set(false)
    return
  }
  let visible = tasks.filter(i => i.label || i.progress !== undefined)
  let last = visible.findLast(i => i.blocking) ?? visible.at(-1)
  return (last?.label ?? atom('')).subscribe(label => {
    busy.set({
      blocking: tasks.some(i => i.blocking),
      label,
      progress: last?.progress
    })
  })
})
