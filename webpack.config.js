const path = require('path');
const { VueLoaderPlugin } = require('vue-loader');
const CopyWebpackPlugin = require('copy-webpack-plugin');

// `yarn build --env srcmap` also emits a source map.
module.exports = (env = {}) => ({
    mode: 'production',
    entry: './src/plugin.js',
    output: {
        filename: 'plugin-asl.js',
        // Chunks loaded on demand sit next to the locales and are found from the plugin's own
        // script (the default publicPath 'auto'); the hash keeps a cached chunk from going stale.
        chunkFilename: 'plugin-asl/[name].[contenthash:8].js',
        path: path.resolve(__dirname, 'dist'),
    },
    module: {
        rules: [
            {
                test: /\.vue$/,
                loader: 'vue-loader',
            },
            {
                test: /\.js$/,
                loader: 'babel-loader',
                include: [
                    path.join(__dirname, 'src'),
                    path.join(__dirname, 'node_modules/ip-regex/'),
                ],
            },
            {
                test: /\.css$/,
                use: [
                    'style-loader',
                    { loader: 'css-loader', options: { esModule: false } },
                ],
            },
            {
                test: /\.less$/,
                use: [
                    'vue-style-loader',
                    // vue-style-loader expects CommonJS output from css-loader
                    { loader: 'css-loader', options: { esModule: false } },
                    'less-loader',
                ],
            },
        ],
    },
    plugins: [
        new VueLoaderPlugin(),
        new CopyWebpackPlugin({
            patterns: [
                {
                    from: path.resolve(__dirname, 'res/locales'),
                    to: 'plugin-asl/locales/',
                    globOptions: { ignore: ['**/.*'] },
                },
            ],
        }),
    ],
    // vue-loader 15 emits `import styleN from '...?vue&type=style...'` for every
    // <style> block; the default binding is never read for non-module styles,
    // so webpack 5's "export 'default' was not found" warning is harmless.
    ignoreWarnings: [
        {
            module: /\.vue$/,
            message: /export 'default' \(imported as 'style\d+'\) was not found/,
        },
    ],
    // One main script, plus small chunks loaded on demand: size hints don't apply.
    performance: { hints: false },
    devtool: env.srcmap ? 'source-map' : false,
    devServer: {
        static: path.join(__dirname, 'dist'),
        compress: true,
        port: 9000,
        headers: {
            'Access-Control-Allow-Origin': '*',
        },
    },
});
