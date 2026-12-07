// Everything is saved as separate items (one per prospect, payment, campaign, message and template),
// so a change sends only what changed, however many prospects there are.

export type Item = Record<string, unknown>;
export type Items = Record<string, Item>;

export type Workspace = {
  prospects: { id: number }[];
  campaigns: { name: string }[];
  money: { id: number }[];
  edits: Record<string, object>;
  hidden: number[];
  templates: Record<string, string>;
  library: { id: number }[];
};

/** Folds edits into their prospect and leaves out anything deleted. Also reads the older saved format. */
export function toItems(data: Partial<Workspace>): Items {
  const hidden = new Set(data.hidden);
  const items: Items = {};
  for (const p of data.prospects ?? []) if (!hidden.has(p.id)) items[`p:${p.id}`] = data.edits?.[p.id] ? { ...p, ...data.edits[p.id] } : p;
  for (const m of data.money ?? []) if (!hidden.has(m.id)) items[`m:${m.id}`] = m;
  for (const t of data.library ?? []) items[`l:${t.id}`] = t;
  for (const c of data.campaigns ?? []) items[`c:${c.name}`] = c;
  for (const [key, text] of Object.entries(data.templates ?? {})) items[`t:${key}`] = { key, text };
  return items;
}

export function fromItems<T extends Workspace>(items: Items, empty: T): T {
  const of = (prefix: string) => Object.entries(items).filter(([key]) => key.startsWith(prefix)).map(([, value]) => value);
  const newestFirst = (a: Item, b: Item) => Number(b.id) - Number(a.id);
  return {
    ...empty,
    prospects: of('p:').sort(newestFirst) as T['prospects'],
    money: of('m:').sort(newestFirst) as T['money'],
    campaigns: of('c:') as T['campaigns'],
    library: of('l:').sort((a, b) => Number(a.id) - Number(b.id)) as T['library'],
    templates: Object.fromEntries(of('t:').map(t => [String(t.key), String(t.text)])),
  };
}
