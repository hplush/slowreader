// Failed assertion skips a cleanup in the last lines of a test or a helper,
// which breaks next tests or freezes the run.

import type { ESLint, Rule } from 'eslint'

type Block = Extract<Rule.Node, { type: 'BlockStatement' }>

const CLEANUP_CALLS = /^(?:close|exit|release|set|unbind)/
const CLEANUP_METHODS = new Set(['close', 'destroy', 'exit', 'set', 'stop'])

function isFunction(node: Rule.Node): boolean {
  return (
    node.type === 'FunctionDeclaration' ||
    node.type === 'FunctionExpression' ||
    node.type === 'ArrowFunctionExpression'
  )
}

function isCleanup(statement: Block['body'][number]): boolean {
  if (statement.type === 'ForOfStatement') {
    return isCleanup(statement.body)
  } else if (statement.type === 'BlockStatement') {
    return statement.body.length > 0 && statement.body.every(isCleanup)
  } else if (statement.type === 'ExpressionStatement') {
    let expression = statement.expression
    if (expression.type === 'AwaitExpression') expression = expression.argument
    if (expression.type === 'AssignmentExpression') {
      return true
    } else if (expression.type === 'CallExpression') {
      let callee = expression.callee
      return (
        (callee.type === 'Identifier' &&
          CLEANUP_CALLS.test(callee.name) &&
          callee.name !== 'setTimeout') ||
        (callee.type === 'MemberExpression' &&
          callee.property.type === 'Identifier' &&
          CLEANUP_METHODS.has(callee.property.name))
      )
    }
  }
  return false
}

let testCleanup: Rule.RuleModule = {
  create(context) {
    let asserts = new Set<string>()
    let lastAsserts = new Map<Block, Rule.Node>()
    return {
      'CallExpression'(node) {
        if (node.callee.type !== 'Identifier') return
        if (!asserts.has(node.callee.name)) return
        let statement: Rule.Node = node
        while (
          statement.parent.type !== 'BlockStatement' ||
          !isFunction(statement.parent.parent)
        ) {
          if (statement.parent.type === 'Program') return
          if (isFunction(statement.parent)) return
          statement = statement.parent
        }
        // Listeners often end with one-time unbind() or calls counter
        let user = statement.parent.parent.parent
        if (
          (user?.type === 'CallExpression' || user?.type === 'NewExpression') &&
          (user.callee.type !== 'Identifier' || user.callee.name !== 'test')
        ) {
          return
        }
        lastAsserts.set(statement.parent, statement)
      },
      'ImportDeclaration'(node) {
        if (String(node.source.value).startsWith('node:assert')) {
          for (let specifier of node.specifiers) {
            asserts.add(specifier.local.name)
          }
        }
      },
      'Program:exit'() {
        for (let [block, asserted] of lastAsserts) {
          for (
            let i = block.body.length - 1;
            block.body[i] !== asserted && isCleanup(block.body[i]!);
            i--
          ) {
            context.report({ messageId: 'cleanup', node: block.body[i]! })
          }
        }
      }
    }
  },
  meta: {
    messages: {
      cleanup:
        'Failed assertion skips this cleanup. ' +
        'Use t.after() or afterEach() right after the setup'
    },
    type: 'problem'
  }
}

export default {
  meta: { name: 'test-cleanup' },
  rules: { 'test-cleanup': testCleanup }
} satisfies ESLint.Plugin
