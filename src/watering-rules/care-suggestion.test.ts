import { describe, expect, it } from 'vitest';
import { careSuggestion } from './index.ts';

const days = (value: unknown) => ({ value, unit: 'days' });

describe('careSuggestion', () => {
  it('suggests the midpoint of a range of days for summer, and twice that for winter', () => {
    expect(careSuggestion({ wateringBenchmark: days('5-7'), description: null })).toEqual({
      summerIntervalDays: 6,
      winterIntervalDays: 12,
      description: null,
    });
  });

  it('rounds a midpoint that falls between days up', () => {
    expect(careSuggestion({ wateringBenchmark: days('7-10'), description: null })).toMatchObject({
      summerIntervalDays: 9,
      winterIntervalDays: 18,
    });
  });

  it('takes a single number of days as it is', () => {
    expect(careSuggestion({ wateringBenchmark: days('7'), description: null })).toMatchObject({
      summerIntervalDays: 7,
      winterIntervalDays: 14,
    });
    expect(careSuggestion({ wateringBenchmark: days(10), description: null })).toMatchObject({
      summerIntervalDays: 10,
      winterIntervalDays: 20,
    });
  });

  it('passes the description along, trimmed', () => {
    expect(
      careSuggestion({ wateringBenchmark: days('5-7'), description: '  A tropical climber.\n' }),
    ).toMatchObject({ description: 'A tropical climber.' });
  });

  it('shortens a description longer than a Plant allows to its last whole sentence that fits', () => {
    const sentence = 'Monstera deliciosa is a species of flowering plant. '; // 52 characters
    const long = sentence.repeat(50).trim(); // 2599 characters

    const { description } = careSuggestion({ wateringBenchmark: null, description: long })!;

    expect(description).toBe(sentence.repeat(38).trim());
    expect(description!.length).toBeLessThanOrEqual(2000);
  });

  it('cuts a description with no sentence break at a word, with an ellipsis', () => {
    const long = 'leaf '.repeat(500).trim();

    const { description } = careSuggestion({ wateringBenchmark: null, description: long })!;

    expect(description!.length).toBeLessThanOrEqual(2000);
    expect(description).toMatch(/ leaf…$/);
  });

  it('suggests only a description when there is no watering benchmark', () => {
    for (const wateringBenchmark of [null, undefined, {}, { value: null, unit: 'days' }, { value: '', unit: 'days' }]) {
      expect(careSuggestion({ wateringBenchmark, description: 'A fern.' })).toEqual({
        summerIntervalDays: null,
        winterIntervalDays: null,
        description: 'A fern.',
      });
    }
  });

  it('reads the quoted and spaced values Perenual sometimes sends', () => {
    for (const value of ['"5-7"', ' 5 - 7 ', '5–7', '5 to 7']) {
      expect(careSuggestion({ wateringBenchmark: days(value), description: null })).toMatchObject({
        summerIntervalDays: 6,
      });
    }
  });

  it('reads a range in weeks as days, and a benchmark without a unit as days', () => {
    expect(careSuggestion({ wateringBenchmark: { value: '1-2', unit: 'weeks' }, description: null })).toMatchObject({
      summerIntervalDays: 11,
      winterIntervalDays: 22,
    });
    expect(careSuggestion({ wateringBenchmark: { value: '3' }, description: null })).toMatchObject({
      summerIntervalDays: 3,
    });
  });

  it('ignores a benchmark it cannot read', () => {
    for (const wateringBenchmark of [
      days('Average'),
      days('0'),
      days('-3'),
      days('5-7-9'),
      days('7-5'),
      days('400'),
      { value: '5-7', unit: 'months' },
      { value: ['5', '7'], unit: 'days' },
      'about weekly',
    ]) {
      expect(careSuggestion({ wateringBenchmark, description: 'A fern.' })).toEqual({
        summerIntervalDays: null,
        winterIntervalDays: null,
        description: 'A fern.',
      });
    }
  });

  it('keeps the winter Watering interval within a year', () => {
    expect(careSuggestion({ wateringBenchmark: days('200'), description: null })).toMatchObject({
      summerIntervalDays: 200,
      winterIntervalDays: 365,
    });
  });

  it('waters at least daily, even for a benchmark under a day', () => {
    expect(careSuggestion({ wateringBenchmark: days('0.5-1'), description: null })).toMatchObject({
      summerIntervalDays: 1,
      winterIntervalDays: 2,
    });
  });

  it('suggests nothing when there is neither a benchmark nor a description', () => {
    expect(careSuggestion({ wateringBenchmark: null, description: null })).toBeNull();
    expect(careSuggestion({ wateringBenchmark: { value: null }, description: '   ' })).toBeNull();
  });
});
