const neostandard = require('neostandard');
const pluginVue = require('eslint-plugin-vue');
const globals = require('globals');

module.exports = [
    {
        ignores: ['dist/', 'node_modules/', '.yarn/', '.claude/'],
    },

    ...neostandard({
        semi: true,
        noJsx: true,
        files: ['**/*.vue'],
    }),

    ...pluginVue.configs['flat/vue2-recommended'],

    {
        files: ['src/**/*.{js,vue}'],
        languageOptions: {
            sourceType: 'module',
            globals: {
                ...globals.browser,
                kiwi: 'readonly',
            },
        },
    },

    {
        // Node suites: they stub the browser and the kiwi global themselves.
        files: ['tests/**/*.mjs'],
        languageOptions: {
            sourceType: 'module',
            globals: {
                ...globals.node,
                kiwi: 'writable',
                window: 'writable',
                document: 'writable',
                localStorage: 'writable',
                __jar: 'readonly',
            },
        },
    },

    {
        files: ['*.config.js'],
        languageOptions: {
            sourceType: 'commonjs',
            globals: globals.node,
        },
    },

    {
        rules: {
            'no-console': 'warn',
            'no-control-regex': 'off',
            'object-shorthand': 'off',
            'no-param-reassign': ['error', { props: false }],
            'prefer-const': 'off',
            'prefer-promise-reject-errors': 'off',

            '@stylistic/comma-dangle': ['error', {
                arrays: 'always-multiline',
                objects: 'always-multiline',
                imports: 'never',
                exports: 'never',
                functions: 'ignore',
            }],
            '@stylistic/indent': ['error', 4, { SwitchCase: 0 }],
            '@stylistic/multiline-ternary': 'off',
            '@stylistic/operator-linebreak': 'off',
            '@stylistic/semi': ['error', 'always'],
            '@stylistic/space-before-function-paren': ['error', {
                anonymous: 'never',
                named: 'never',
                asyncArrow: 'never',
                catch: 'always',
            }],

            'vue/first-attribute-linebreak': 'off',
            'vue/html-closing-bracket-spacing': 'off',
            'vue/html-indent': ['error', 4],
            'vue/max-attributes-per-line': 'off',
            'vue/multiline-html-element-content-newline': 'off',
            'vue/no-v-html': 'off',
            'vue/require-default-prop': 'off',
            'vue/require-prop-types': 'off',
            'vue/singleline-html-element-content-newline': 'off',
            'vue/v-slot-style': 'off',
        },
    },

    {
        files: ['tests/**/*.mjs'],
        rules: {
            'no-console': 'off',
            // The stubs mimic irc-framework, whose callbacks take the result first.
            'n/no-callback-literal': 'off',
        },
    },
];
