// Use currentTime() instead of Date.now(), so stories can move the time.

import type { ESLint, Rule } from 'eslint'

let currentTime: Rule.RuleModule = {
  create(context) {
    return {
      MemberExpression(node) {
        if (
          node.object.type === 'Identifier' &&
          node.object.name === 'Date' &&
          node.property.type === 'Identifier' &&
          node.property.name === 'now' &&
          !node.computed
        ) {
          context.report({ messageId: 'now', node })
        }
      },
      NewExpression(node) {
        if (
          node.callee.type === 'Identifier' &&
          node.callee.name === 'Date' &&
          node.arguments.length === 0
        ) {
          context.report({ messageId: 'date', node })
        }
      }
    }
  },
  meta: {
    messages: {
      date: 'Use new Date(currentTime()), so stories can move the time',
      now: 'Use currentTime(), so stories can move the time'
    },
    type: 'problem'
  }
}

export default {
  meta: { name: 'current-time' },
  rules: { 'current-time': currentTime }
} satisfies ESLint.Plugin
