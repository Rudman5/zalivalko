import { FunctionsHttpError } from '@supabase/supabase-js';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { suggestCare } from '../../supabase/functions/care-suggestion/suggest.ts';
import { FakePerenual, FakeWikipedia } from './fake-care-sources.ts';
import { admin, newAppClient, resetData, signInAsNewPerson } from './helpers.ts';

let perenual: FakePerenual;
let wikipedia: FakeWikipedia;
beforeAll(async () => {
  [perenual, wikipedia] = await Promise.all([FakePerenual.start(), FakeWikipedia.start()]);
});
afterAll(() => Promise.all([perenual.stop(), wikipedia.stop()]));
beforeEach(async () => {
  await resetData();
  perenual.reset();
  wikipedia.reset();
  const { error } = await admin.from('care_suggestions').delete().neq('species_key', '');
  if (error) throw error;
});

/** Looks up a Species the way the care-suggestion function does, against the fakes. */
function suggest(scientificName: string, perenualKey = FakePerenual.apiKey) {
  return suggestCare(scientificName, {
    perenual: { url: perenual.url, apiKey: perenualKey },
    wikipedia: { url: wikipedia.url },
    db: admin,
  });
}

const monstera = {
  id: 1001,
  scientific_name: ['Monstera deliciosa'],
  watering_general_benchmark: { value: '5-7', unit: 'days' },
};
const monsteraPage = {
  title: 'Monstera deliciosa',
  extract: 'Monstera deliciosa, the Swiss cheese plant, is a species of flowering plant.',
};

describe('making a Care suggestion', () => {
  it("combines Perenual's watering benchmark with Wikipedia's description", async () => {
    perenual.species = [monstera];
    wikipedia.pages = [monsteraPage];

    expect(await suggest('Monstera deliciosa')).toEqual({
      summerIntervalDays: 6,
      winterIntervalDays: 12,
      description: 'Monstera deliciosa, the Swiss cheese plant, is a species of flowering plant.',
      descriptionUrl: 'https://en.wikipedia.org/wiki/Monstera_deliciosa',
    });
  });

  it('is cached per Species, so Perenual and Wikipedia are asked once', async () => {
    perenual.species = [monstera, { ...monstera, id: 1002, scientific_name: ['Ficus lyrata'] }];
    wikipedia.pages = [monsteraPage];
    const first = await suggest('Monstera deliciosa');

    // Changes after the first suggestion aren't seen: the answer comes from the cache.
    perenual.species = [];
    expect(await suggest('Monstera deliciosa')).toEqual(first);
    expect(await suggest('  monstera DELICIOSA ')).toEqual(first);
    expect(perenual.requests).toHaveLength(2);
    expect(wikipedia.requests).toHaveLength(1);

    // Another Species is asked about on its own.
    perenual.species = [{ ...monstera, id: 1002, scientific_name: ['Ficus lyrata'], watering_general_benchmark: { value: '10', unit: 'days' } }];
    expect(await suggest('Ficus lyrata')).toMatchObject({ summerIntervalDays: 10, description: null });
  });
});

describe('no Care suggestion', () => {
  it('is the answer when neither Perenual nor Wikipedia knows the Species, and is cached too', async () => {
    perenual.species = [monstera];
    wikipedia.pages = [monsteraPage];

    expect(await suggest('Plantus imaginarius')).toBeNull();
    expect(await suggest('Plantus imaginarius')).toBeNull();

    expect(perenual.requests).toHaveLength(1);
    expect(wikipedia.requests).toHaveLength(1);
  });

  it("leaves out the intervals when Perenual has the Species only for paying customers or without a benchmark", async () => {
    perenual.species = [
      { ...monstera, id: 4000 },
      { id: 12, scientific_name: ['Nephrolepis exaltata'] },
    ];
    wikipedia.pages = [monsteraPage, { title: 'Nephrolepis exaltata', extract: 'A fern.' }];

    expect(await suggest('Monstera deliciosa')).toMatchObject({ summerIntervalDays: null, winterIntervalDays: null });
    expect(await suggest('Nephrolepis exaltata')).toEqual({
      summerIntervalDays: null,
      winterIntervalDays: null,
      description: 'A fern.',
      descriptionUrl: 'https://en.wikipedia.org/wiki/Nephrolepis_exaltata',
    });
  });

  it("leaves out the description when Wikipedia's page is a disambiguation or has no text", async () => {
    perenual.species = [monstera];
    wikipedia.pages = [{ ...monsteraPage, type: 'disambiguation' }];
    expect(await suggest('Monstera deliciosa')).toMatchObject({ description: null, descriptionUrl: null });

    perenual.species = [{ ...monstera, id: 77, scientific_name: ['Ficus lyrata'] }];
    wikipedia.pages = [{ title: 'Ficus lyrata', extract: '' }];
    expect(await suggest('Ficus lyrata')).toMatchObject({ summerIntervalDays: 6, description: null, descriptionUrl: null });
  });

  it("picks Perenual's exact Species over a cultivar of it, and doesn't take another Species", async () => {
    perenual.species = [
      { ...monstera, id: 5, scientific_name: ["Monstera deliciosa 'Albo Variegata'"], watering_general_benchmark: { value: '3', unit: 'days' } },
      { ...monstera, id: 6 },
    ];
    expect(await suggest('Monstera deliciosa')).toMatchObject({ summerIntervalDays: 6 });

    perenual.species = [{ ...monstera, id: 7, scientific_name: ['Monstera deliciosa var. borsigiana'] }];
    expect(await suggest('Monstera')).toBeNull();
  });
});

describe('when Perenual or Wikipedia fails', () => {
  it("returns what the other found, and doesn't cache it, so the next suggestion tries again", async () => {
    perenual.species = [monstera];
    wikipedia.pages = [monsteraPage];
    perenual.failWith = 429;

    expect(await suggest('Monstera deliciosa')).toMatchObject({ summerIntervalDays: null, description: monsteraPage.extract });

    perenual.failWith = null;
    expect(await suggest('Monstera deliciosa')).toMatchObject({ summerIntervalDays: 6, description: monsteraPage.extract });
  });

  it("throws when nothing was found and a source failed, rather than caching 'no suggestion'", async () => {
    perenual.species = [monstera];
    wikipedia.failWith = 503;

    await expect(suggest('Plantus imaginarius')).rejects.toMatchObject({ name: 'OutsideServiceError', service: 'Wikipedia', status: 503 });

    wikipedia.failWith = null;
    wikipedia.pages = [{ title: 'Plantus imaginarius', extract: 'It was found after all.' }];
    expect(await suggest('Plantus imaginarius')).toMatchObject({ description: 'It was found after all.' });
  });

  it("doesn't put the Perenual key in its errors when Perenual refuses, fails or can't be reached", async () => {
    wikipedia.failWith = 500;
    const refused = await suggest('Monstera deliciosa', 'wrong-key').catch((e: unknown) => e);

    perenual.failWith = 500;
    const failed = await suggest('Monstera deliciosa').catch((e: unknown) => e);

    // A port nobody listens on any more.
    const closed = await FakePerenual.start();
    const closedUrl = closed.url;
    await closed.stop();
    const unreachable = await suggestCare('Monstera deliciosa', {
      perenual: { url: closedUrl, apiKey: FakePerenual.apiKey },
      wikipedia: { url: closedUrl },
      db: admin,
    }).catch((e: unknown) => e);

    expect(refused).toMatchObject({ name: 'OutsideServiceError', service: 'Perenual' });
    expect(failed).toMatchObject({ name: 'OutsideServiceError', service: 'Perenual' });
    expect(unreachable).toMatchObject({ name: 'OutsideServiceError', service: 'Perenual', status: 0 });
    for (const error of [refused, failed, unreachable]) {
      const logged = [String(error), (error as Error).stack, JSON.stringify(error), String((error as Error).cause)];
      expect(logged.join('\n')).not.toContain('wrong-key');
      expect(logged.join('\n')).not.toContain(FakePerenual.apiKey);
    }
  });
});

describe('the care-suggestion function', () => {
  it('is only for people signed in', async () => {
    const { error } = await newAppClient().functions.invoke('care-suggestion', {
      body: { scientificName: 'Monstera deliciosa' },
    });

    expect(error).toBeInstanceOf(FunctionsHttpError);
    expect((error as FunctionsHttpError).context.status).toBe(401);
  });

  it('needs a scientific name', async () => {
    const { client } = await signInAsNewPerson();

    for (const scientificName of [undefined, '   ', 'x'.repeat(201)]) {
      const { error } = await client.functions.invoke('care-suggestion', { body: { scientificName } });
      expect((error as FunctionsHttpError).context.status).toBe(400);
    }
  });
});

describe('the Care suggestion cache', () => {
  it("can't be read or written by Members", async () => {
    perenual.species = [monstera];
    await suggest('Monstera deliciosa');
    const { client } = await signInAsNewPerson();

    const read = await client.rpc('cached_care_suggestion', { scientific_name: 'Monstera deliciosa' });
    const written = await client.rpc('save_care_suggestion', {
      scientific_name: 'Monstera deliciosa',
      suggestion: { summerIntervalDays: 1 },
    });
    const { data: rows } = await client.from('care_suggestions').select('*');

    expect(read.error).not.toBeNull();
    expect(written.error).not.toBeNull();
    expect(rows ?? []).toEqual([]);
  });
});

describe('a cached "no suggestion"', () => {
  it('is asked about again after 30 days, in case Perenual or Wikipedia have learnt the Species', async () => {
    expect(await suggest('Monstera deliciosa')).toBeNull();
    perenual.species = [monstera];

    const later = (days: number) => new Date(Date.now() + days * 24 * 60 * 60 * 1000);
    const suggestOn = (now: Date) =>
      suggestCare('Monstera deliciosa', {
        perenual: { url: perenual.url, apiKey: FakePerenual.apiKey },
        wikipedia: { url: wikipedia.url },
        db: admin,
        now,
      });

    expect(await suggestOn(later(29))).toBeNull();
    expect(await suggestOn(later(31))).toMatchObject({ summerIntervalDays: 6 });
  });
});
