// ─── Cache em memória com TTL ─────────────────────────────────────────────────
// Evita chamadas repetidas ao Dropbox para o mesmo arquivo.
// Os dados vivem APENAS em RAM. Reiniciar o container limpa o cache.

const store = new Map();

const TTL = {
  list: 2 * 60 * 1000,   //  2 minutos para listagens
  file: 5 * 60 * 1000,   //  5 minutos para conteúdo de arquivos
};

export function get(key) {
  const entry = store.get(key);
  if (!entry) return null;

  if (Date.now() > entry.expiresAt) {
    store.delete(key);
    return null;
  }

  return entry.value;
}

export function set(key, value, type = "file") {
  store.set(key, {
    value,
    expiresAt: Date.now() + (TTL[type] ?? TTL.file),
  });
}

export function invalidate(pattern) {
  if (!pattern) {
    store.clear();
    return;
  }
  for (const key of store.keys()) {
    if (key.includes(pattern)) store.delete(key);
  }
}

export function stats() {
  return {
    entries: store.size,
    keys: [...store.keys()],
  };
}
