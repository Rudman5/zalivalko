import { describe, expect, it } from 'vitest';
import { speciesCheck } from './index.ts';

const monstera = { scientificName: 'Monstera deliciosa', commonName: 'Swiss cheese plant' };
const philodendron = { scientificName: 'Philodendron hederaceum', commonName: 'Heartleaf philodendron' };
const candidate = (species: typeof monstera, confidence: number) => ({ species, confidence });

describe('speciesCheck', () => {
  it("doesn't prompt when the top candidate is the saved Species", () => {
    expect(speciesCheck(monstera, [candidate(monstera, 0.92), candidate(philodendron, 0.05)])).toBeNull();
  });

  it("doesn't prompt when the top candidate is a different Species below 50% confidence", () => {
    expect(speciesCheck(monstera, [candidate(philodendron, 0.49), candidate(monstera, 0.3)])).toBeNull();
  });

  it('offers the top candidate when it is a different Species at or above 50% confidence', () => {
    const atHalf = candidate(philodendron, 0.5);
    expect(speciesCheck(monstera, [atHalf, candidate(monstera, 0.2)])).toBe(atHalf);

    const sure = candidate(philodendron, 0.84);
    expect(speciesCheck(monstera, [sure])).toBe(sure);
  });

  it("doesn't prompt when the Plant has no saved Species", () => {
    expect(speciesCheck(null, [candidate(philodendron, 0.84)])).toBeNull();
  });

  it("doesn't prompt when Pl@ntNet recognises nothing", () => {
    expect(speciesCheck(monstera, [])).toBeNull();
  });
});
