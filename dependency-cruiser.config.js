export default {
    forbidden: [
        {
            name: 'no-circular-at-runtime',
            severity: 'error',
            from: {},
            to: {
                circular: true,
                viaOnly: { dependencyTypesNot: [ 'type-only' ] }
            }
        },
        {
            name: 'no-unresolved',
            severity: 'error',
            from: {},
            to: { couldNotResolve: true }
        },
        {
            name: 'no-undeclared-packages',
            severity: 'error',
            from: {},
            to: { dependencyTypes: [ 'npm-no-pkg', 'npm-unknown' ] }
        },
        {
            name: 'no-development-packages-in-runtime',
            severity: 'error',
            from: { path: '^src/' },
            to: { dependencyTypes: [ 'npm-dev' ] }
        },
        {
            name: 'no-node-builtins-in-runtime',
            severity: 'error',
            from: { path: '^src/' },
            to: { dependencyTypes: [ 'core' ] }
        },
        {
            name: 'no-development-files-in-runtime',
            severity: 'error',
            from: { path: '^src/' },
            to: { path: [ '^test/', String.raw`^[^/]+\.config\.js$` ] }
        },
        {
            name: 'no-browser-in-core',
            severity: 'error',
            from: { path: '^src/lib/' },
            to: { path: '^src/browser/' }
        },
        {
            name: 'no-worker-in-dom',
            severity: 'error',
            from: { path: '^src/browser/dom/' },
            to: { path: '^src/browser/worker/' }
        },
        {
            name: 'no-dom-in-worker',
            severity: 'error',
            from: { path: '^src/browser/worker/' },
            to: { path: '^src/browser/dom/' }
        },
        {
            name: 'no-runtime-implementation-in-messages',
            severity: 'error',
            from: { path: '^src/browser/messages/' },
            to: { path: '^src/', pathNot: '^src/browser/messages/' }
        }
    ],
    options: {
        doNotFollow: { path: '^node_modules/' },
        tsPreCompilationDeps: true,
        tsConfig: { fileName: 'tsconfig.json' },
        enhancedResolveOptions: {
            exportsFields: [ 'exports' ],
            conditionNames: [ 'import', 'node', 'default' ]
        }
    }
};
