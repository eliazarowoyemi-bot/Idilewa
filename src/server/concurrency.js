/**
 * Run an async mapper over a list with a fixed number of workers.
 * Order is preserved and no more than `limit` mappers run at once.
 */
export async function mapWithConcurrency(items, limit, mapper) {
  const list = Array.isArray(items) ? items : [];
  if (!list.length) return [];
  const workers = Math.min(Math.max(1, Number(limit) || 1), list.length);
  const results = new Array(list.length);
  let next = 0;

  async function run() {
    while (next < list.length) {
      const index = next;
      next += 1;
      results[index] = await mapper(list[index], index);
    }
  }

  await Promise.all(Array.from({ length: workers }, run));
  return results;
}
