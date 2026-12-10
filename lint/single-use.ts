// Name for a value used in a single place hides it from the reader
// of that place. Put the value there.

import type { ESLint, Rule } from 'eslint'

type Declarator = Extract<Rule.Node, { type: 'VariableDeclarator' }>

function isNumberOrString(node: NonNullable<Declarator['init']>): boolean {
  if (node.type === 'Literal') {
    return typeof node.value === 'number' || typeof node.value === 'string'
  } else if (node.type === 'TemplateLiteral') {
    return node.expressions.length === 0
  } else if (node.type === 'UnaryExpression') {
    return isNumberOrString(node.argument)
  } else if (node.type === 'BinaryExpression') {
    return (
      node.left.type !== 'PrivateIdentifier' &&
      isNumberOrString(node.left) &&
      isNumberOrString(node.right)
    )
  } else {
    return false
  }
}

let constant: Rule.RuleModule = {
  create(context) {
    return {
      VariableDeclarator(node) {
        if (
          node.id.type === 'Identifier' &&
          /^[A-Z][A-Z\d_]*$/.test(node.id.name) &&
          node.init &&
          isNumberOrString(node.init) &&
          node.parent.parent?.type !== 'ExportNamedDeclaration' &&
          context.sourceCode.getDeclaredVariables(node)[0]!.references
            .length === 2
        ) {
          context.report({ messageId: 'constant', node: node.id })
        }
      }
    }
  },
  meta: {
    messages: {
      constant: 'Constant is used once. Inline the value'
    },
    type: 'suggestion'
  }
}

let variable: Rule.RuleModule = {
  create(context) {
    return {
      VariableDeclarator(node) {
        let declaration = node.parent
        if (declaration.type !== 'VariableDeclaration') return
        if (declaration.declarations.length !== 1) return
        let block = declaration.parent
        if (block.type !== 'BlockStatement') return
        let next = block.body[block.body.indexOf(declaration) + 1]
        if (
          node.id.type === 'Identifier' &&
          node.init &&
          next?.type === 'ReturnStatement' &&
          next.argument?.type === 'Identifier' &&
          next.argument.name === node.id.name &&
          context.sourceCode.getDeclaredVariables(node)[0]!.references
            .length === 2
        ) {
          context.report({ messageId: 'variable', node: node.id })
        }
      }
    }
  },
  meta: {
    messages: {
      variable: 'Variable is only returned. Return the value'
    },
    type: 'suggestion'
  }
}

export default {
  meta: { name: 'single-use' },
  rules: { constant, variable }
} satisfies ESLint.Plugin
