process.env.HOST ??= '127.0.0.1'
process.env.PORT ??= process.argv.includes('--alternate-port') ? '4311' : '4310'
await import('./.output/server/index.mjs')
