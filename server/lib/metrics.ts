/**
 * In-memory, so restart resets it. Prometheus counters expect resets.
 */
export const eventCounts = new Map<string, number>()

export const resurrectedUsers = { total: 0 }

export const deviceDays = {
  cloud: { new: 0, returning: 0 },
  local: { new: 0, returning: 0 }
}

function escapeLabel(value: string): string {
  return value
    .replaceAll('\\', '\\\\')
    .replaceAll('"', '\\"')
    .replaceAll('\n', '\\n')
}

type MetricValues = number | { [key: string]: MetricValues }

export function formatMetric(
  name: string,
  type: 'counter' | 'gauge',
  values: MetricValues,
  ...labels: string[]
): string {
  let lines = [`# TYPE ${name} ${type}`]
  function add(value: MetricValues, pairs: string[]): void {
    if (typeof value === 'number') {
      lines.push(
        pairs.length > 0
          ? `${name}{${pairs.join(',')}} ${value}`
          : `${name} ${value}`
      )
    } else {
      for (let key of Object.keys(value).toSorted()) {
        add(value[key]!, [
          ...pairs,
          `${labels[pairs.length]}="${escapeLabel(key)}"`
        ])
      }
    }
  }
  add(values, [])
  return lines.join('\n') + '\n'
}
