// Each regression must explicitly replace fetch with its own deterministic fake.
// Never expose a live backend/provider to the local Node test suite by accident.
globalThis.fetch = async () => {
  throw new Error('Live network is disabled in MED26 Node regression fixtures');
};
