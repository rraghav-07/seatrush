// npm run load:server: the normal server on the local databases, with the naive routes on.
process.env.LOAD_TEST = 'true' // before config.js is loaded, so the import below is dynamic
await import('../src/index.js')
