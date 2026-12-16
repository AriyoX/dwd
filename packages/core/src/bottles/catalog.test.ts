import { expect, it } from 'vitest';
import { bottleCatalog, bottleDefaults, searchBottles } from './catalog';
import { bottleIllustration } from './illustrations';
it('finds bottle variants and types without accents or punctuation', () => {
  for (const [query, name] of [
    ['ug coconut', 'Uganda Waragi Coconut'],
    ['julio anejo', 'Don Julio Añejo'],
    ['ciroc', 'Cîroc Original'],
    ['whiskey jameson', 'Jameson Original'],
    ['gray goose', 'Grey Goose'],
  ] as const) {
    expect(searchBottles(query).map((item) => item.label)).toContain(name);
  }
  expect(searchBottles('nonexistent')).toHaveLength(0);
});
it('keeps catalogue choices distinct with editable measures and 15 unique illustrations', () => {
  const labels = bottleCatalog.map((item) => item.label);
  expect(new Set(labels).size).toBe(labels.length);
  const models = labels.map((name) => bottleIllustration(name)).filter(Boolean);
  expect(models).toHaveLength(15);
  expect(new Set(models).size).toBe(15);
  for (const item of bottleCatalog) {
    const patch = bottleDefaults(item);
    expect(Number(patch.volumeMl)).toBeGreaterThan(Number(patch.pourMl));
    expect(Number(patch.abvPercent)).toBeGreaterThan(0);
    expect(patch).not.toHaveProperty('defaultQuantity');
    expect(patch).not.toHaveProperty('access');
  }
});
