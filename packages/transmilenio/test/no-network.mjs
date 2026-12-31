// Preloaded in child processes: a test that reaches for the network fails instead.
globalThis.fetch = async (input) => { throw new Error(`no network in tests: ${input}`); };
