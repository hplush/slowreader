import loguxOxlintConfig from '@logux/oxc-configs/lint'
import { defineConfig } from 'oxlint'

export default defineConfig({
  extends: [loguxOxlintConfig],
  jsPlugins: [
    './lint/current-time.ts',
    './lint/single-use.ts',
    './lint/test-cleanup.ts'
  ],
  rules: {
    'id-denylist': [
      'error',
      'cur',
      'idx',
      'elem',
      'btn',
      'evt',
      'tmp',
      'arr',
      'acc',
      'len',
      'dest',
      'attrs',
      'cfg',
      'vals',
      'buf',
      'pos',
      'cnt',
      'sel',
      'col',
      'ret'
    ],
    'import/no-default-export': 'error',
    'import/no-duplicates': ['error', { preferInline: true }],
    'import/no-namespace': 'error',
    'single-use/variable': 'error',
    'unicorn/consistent-function-scoping': 'off'
  },
  overrides: [
    {
      files: ['**/*.ts', '**/*.tsx', '**/*.mts', '**/*.cts'],
      rules: {
        'typescript/no-unsafe-type-assertion': 'off',
        'typescript/consistent-return': 'off'
      }
    },
    {
      files: ['**/*.ts', '**/*.svelte'],
      rules: {
        'no-restricted-imports': [
          'error',
          {
            patterns: [
              {
                message: 'Use .ts extension',
                regex: String.raw`^\.{1,2}/.*\.js$`
              }
            ]
          }
        ]
      }
    },
    {
      files: [
        'web/stories/*.ts',
        'core/devtools.ts',
        'web/benchmark/benchmark.ts'
      ],
      rules: {
        'no-console': 'off'
      }
    },
    {
      files: ['**/*.test.ts'],
      rules: {
        'typescript/no-misused-spread': 'off',
        'typescript/only-throw-error': 'off'
      }
    },
    {
      files: ['core/router.ts'],
      rules: {
        'typescript/no-empty-object-type': 'off'
      }
    },
    {
      files: ['core/**/*.ts', 'web/stories/**/*.ts', 'web/stories/**/*.svelte'],
      rules: {
        'current-time/current-time': 'error'
      }
    },
    {
      files: ['core/test/**/*.ts', 'core/lib/date.ts'],
      rules: {
        'current-time/current-time': 'off'
      }
    },
    {
      files: ['**/*.ts'],
      rules: {
        'single-use/constant': 'error'
      }
    },
    {
      files: ['*/test/**/*.ts'],
      rules: {
        'test-cleanup/test-cleanup': 'error'
      }
    },
    {
      files: ['web/postcss/*.ts'],
      rules: {
        'prefer-let/prefer-let': 'off'
      }
    },
    {
      files: [
        '**/*.config.ts',
        'web/.storybook/*.ts',
        'server/modules/*.ts',
        'lint/*.ts'
      ],
      rules: {
        'import/no-default-export': 'off'
      }
    },
    {
      files: ['server/db/index.ts', 'server/test.ts', 'web/main/devtools.ts'],
      rules: {
        'import/no-namespace': 'off'
      }
    }
  ]
})
