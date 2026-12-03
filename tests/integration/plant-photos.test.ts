import { beforeEach, describe, expect, it } from 'vitest';

import { createHousehold, joinHousehold } from '../../src/data/households.ts';
import { createPlant, deletePlant, getPlant, PlantError, photoUrls, setPlantPhoto } from '../../src/data/plants.ts';
import { createRoom } from '../../src/data/rooms.ts';
import { admin, resetData, signInAsNewPerson } from './helpers.ts';

beforeEach(resetData);

const jpeg = (marker: number) => ({
  bytes: new Uint8Array([0xff, 0xd8, 0xff, marker]).buffer,
  contentType: 'image/jpeg',
});

async function flatWithAPlant() {
  const ana = await signInAsNewPerson();
  const flat = await createHousehold(ana.client, 'Flat');
  const bor = await signInAsNewPerson();
  await joinHousehold(bor.client, flat.inviteCode);
  const living = await createRoom(ana.client, 'Living room');
  const plant = await createPlant(ana.client, {
    roomId: living.id,
    name: 'Monstera',
    description: '',
    intervals: { summer: 7, winter: 14 },
    lastWateredAt: new Date().toISOString(),
  });
  return { ana, bor, flat, plant };
}

/** Every stored photo path, read with the secret key. */
async function storedPhotos(): Promise<string[]> {
  const found: string[] = [];
  async function walk(prefix: string) {
    const { data, error } = await admin.storage.from('plant-photos').list(prefix, { limit: 1000 });
    if (error) throw error;
    for (const item of data) {
      const path = prefix ? `${prefix}/${item.name}` : item.name;
      if (item.id === null) await walk(path);
      else found.push(path);
    }
  }
  await walk('');
  return found.sort();
}

async function downloadBytes(client: typeof admin, path: string) {
  const { data, error } = await client.storage.from('plant-photos').download(path);
  if (error) return null;
  return [...new Uint8Array(await data.arrayBuffer())];
}

describe("a Plant's photo", () => {
  it('is set by any Member and readable by every Member of the Household', async () => {
    const { ana, bor, plant } = await flatWithAPlant();

    const withPhoto = await setPlantPhoto(bor.client, plant.id, jpeg(1));

    expect(withPhoto.photoPath).not.toBeNull();
    expect(await getPlant(ana.client, plant.id)).toEqual(withPhoto);
    expect(await downloadBytes(ana.client, withPhoto.photoPath!)).toEqual([0xff, 0xd8, 0xff, 1]);
    const urls = await photoUrls(ana.client, [withPhoto.photoPath!]);
    const viaUrl = await fetch(urls[withPhoto.photoPath!]!);
    expect([...new Uint8Array(await viaUrl.arrayBuffer())]).toEqual([0xff, 0xd8, 0xff, 1]);
  });

  it('is uploaded from a Blob as the website does, and shown to the website through its signed URL', async () => {
    const { ana, bor, plant } = await flatWithAPlant();
    const fromBrowser = { bytes: new Blob([new Uint8Array([0xff, 0xd8, 0xff, 9])], { type: 'image/jpeg' }), contentType: 'image/jpeg' };

    const withPhoto = await setPlantPhoto(bor.client, plant.id, fromBrowser);

    expect(withPhoto.photoPath).toMatch(/\.jpg$/);
    const url = (await photoUrls(ana.client, [withPhoto.photoPath!]))[withPhoto.photoPath!]!;
    // The website loads it into a canvas for Identification, which needs a CORS answer.
    const viaUrl = await fetch(url, { headers: { origin: 'https://zalivalko.netlify.app' } });
    expect(viaUrl.headers.get('access-control-allow-origin')).toMatch(/^(\*|https:\/\/zalivalko\.netlify\.app)$/);
    expect(viaUrl.headers.get('content-type')).toBe('image/jpeg');
    expect([...new Uint8Array(await viaUrl.arrayBuffer())]).toEqual([0xff, 0xd8, 0xff, 9]);
  });

  it('is replaced by a new photo, and the old one is removed from storage', async () => {
    const { ana, bor, plant } = await flatWithAPlant();
    const first = await setPlantPhoto(ana.client, plant.id, jpeg(1));

    const second = await setPlantPhoto(bor.client, plant.id, jpeg(2));

    expect(second.photoPath).not.toEqual(first.photoPath);
    expect(await storedPhotos()).toEqual([second.photoPath]);
    expect(await downloadBytes(ana.client, second.photoPath!)).toEqual([0xff, 0xd8, 0xff, 2]);
  });

  it('is removed from storage when its Plant is deleted', async () => {
    const { ana, bor, plant } = await flatWithAPlant();
    await setPlantPhoto(ana.client, plant.id, jpeg(1));

    await deletePlant(bor.client, plant.id);

    expect(await storedPhotos()).toEqual([]);
  });

  it("can't point at a file outside its Plant's folder", async () => {
    const { ana, flat, plant } = await flatWithAPlant();

    const forged = await ana.client
      .from('plants')
      .update({ photo_path: `${flat.id}/someone-else/x.jpg` })
      .eq('id', plant.id);

    expect(forged.error).not.toBeNull();
  });
});

describe("a Member of another Household", () => {
  it("can't read, sign, replace or delete the photo, nor upload into the Household's photos", async () => {
    const { ana, flat, plant } = await flatWithAPlant();
    const { photoPath } = await setPlantPhoto(ana.client, plant.id, jpeg(1));
    const cyril = await signInAsNewPerson();
    await createHousehold(cyril.client, 'Cottage');
    const photos = cyril.client.storage.from('plant-photos');

    expect(await downloadBytes(cyril.client, photoPath!)).toBeNull();
    expect((await photos.createSignedUrl(photoPath!, 60)).error).not.toBeNull();
    expect(await photoUrls(cyril.client, [photoPath!])).toEqual({ [photoPath!]: null });
    await expect(setPlantPhoto(cyril.client, plant.id, jpeg(2))).rejects.toEqual(
      new PlantError('plant_not_found'),
    );
    // Straight at the Storage API, as a hostile client would.
    const overwrite = await photos.upload(photoPath!, jpeg(2).bytes, {
      contentType: 'image/jpeg',
      upsert: true,
    });
    expect(overwrite.error).not.toBeNull();
    const intruder = await photos.upload(`${flat.id}/${plant.id}/mine.jpg`, jpeg(2).bytes, {
      contentType: 'image/jpeg',
    });
    expect(intruder.error).not.toBeNull();
    // RLS filters a forbidden remove out silently rather than erroring.
    await photos.remove([photoPath!]);

    expect(await storedPhotos()).toEqual([photoPath]);
    expect(await downloadBytes(ana.client, photoPath!)).toEqual([0xff, 0xd8, 0xff, 1]);
  });
});
