import { atom, computed, effect } from 'nanostores'

import { onEnvironment } from './environment.ts'
import { clock } from './lib/date.ts'
import { router } from './router.ts'
import { nightLock } from './settings.ts'

export interface NightTask {
  multiplier: number
  number: number
}

export type NightLockState =
  | { by: 'system'; locked: true; task: NightTask; wrong: boolean }
  | {
      by: 'night'
      locked: true
      task: NightTask
      until: number
      wrong: boolean
    }
  | { locked: false }

let $focusLock = atom(false)

onEnvironment(({ systemFocusLock = atom(false) }) => {
  return systemFocusLock.subscribe(lock => {
    $focusLock.set(lock)
  })
})

export function inTimeRange(now: Date, from: number, to: number): boolean {
  let hour = now.getHours()
  if (from <= to) {
    return hour >= from && hour < to
  } else {
    return hour >= from || hour < to
  }
}

export const nightLocked = computed(
  [nightLock, clock],
  (lock, now) => lock.enabled && inTimeRange(now, lock.from, lock.to)
)

let random = Math.random

export function generateTask(): NightTask {
  let number: number
  do {
    number = 13 + Math.floor(random() * 49)
  } while (number % 10 === 0 || number % 11 === 0)
  return { multiplier: 2 + Math.floor(random() * 2), number }
}

export function checkAnswer(task: NightTask, answer: string): boolean {
  return (
    /^\d+$/.test(answer.trim()) &&
    Number(answer) === task.number * task.multiplier
  )
}

let $solved = atom(false)
let $task = atom(generateTask())
let $wrong = atom(false)

function resetTask(): void {
  $solved.set(false)
  $wrong.set(false)
  $task.set(generateTask())
}

effect([nightLock, $focusLock], (lock, focus) => {
  if (!lock.enabled && !focus) {
    resetTask()
    return
  }
  return router.listen((route, prev) => {
    // Opening a post popup must keep the page unlocked
    if (
      route.route !== prev?.route ||
      JSON.stringify(route.params) !== JSON.stringify(prev.params)
    ) {
      resetTask()
    }
  })
})

export const nightLockState = computed(
  [nightLocked, nightLock, $focusLock, $solved, $task, $wrong],
  (night, lock, focus, solved, task, wrong): NightLockState => {
    if ((!night && !focus) || solved) {
      return { locked: false }
    } else if (night) {
      return { by: 'night', locked: true, task, until: lock.to, wrong }
    } else {
      return { by: 'system', locked: true, task, wrong }
    }
  }
)

export function setNightTaskRandom(generator: () => number): void {
  random = generator
  resetTask()
}

export function unlockCurrentPage(): void {
  $solved.set(true)
  $wrong.set(false)
}

export function solveNightTask(answer: string): void {
  if (checkAnswer($task.get(), answer)) {
    unlockCurrentPage()
  } else {
    $task.set(generateTask())
    $wrong.set(true)
  }
}
