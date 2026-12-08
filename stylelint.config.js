module.exports = {
    extends: 'stylelint-config-standard',
    plugins: ['@stylistic/stylelint-plugin'],
    overrides: [
        {
            files: ['**/*.vue', '**/*.html', '**/*.htm'],
            customSyntax: 'postcss-html',
        },
        {
            files: ['**/*.less'],
            customSyntax: 'postcss-less',
        },
    ],
    rules: {
        // Plain <style> blocks and <style lang="less"> blocks are read by
        // different namespaces of the same rule.
        '@stylistic/indentation': 4,
        '@stylistic/less/indentation': 4,
        'no-descending-specificity': null,
        'declaration-no-important': true,

        // Rules added to stylelint-config-standard after v20 that flag the
        // existing code style rather than bugs. Class names follow Kiwi's own
        // naming (e.g. .kiwi-nicklist--avatars, .kiwi-tooltipNick).
        'alpha-value-notation': null,
        'color-function-alias-notation': null,
        'color-function-notation': null,
        'declaration-block-no-redundant-longhand-properties': null,
        'declaration-property-value-keyword-no-deprecated': null,
        'font-family-name-quotes': null,
        'keyframes-name-pattern': null,
        'media-feature-range-notation': null,
        'property-no-deprecated': null,
        'property-no-vendor-prefix': null,
        'selector-class-pattern': null,
        'selector-not-notation': null,
        'shorthand-property-no-redundant-values': null,
    },
};
