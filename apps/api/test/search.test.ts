import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startApi, type Api, type Team } from './harness.ts';

let api: Api;
let a: Team;
/** Registered below, so their member numbers are known. */
let sarath: { id: string; memberNo: string };

beforeAll(async () => {
  api = await startApi();
  a = await api.team('AA');
  const add = (name: string) => api.register('/suppliers', { ...api.supplierBody(a.factoryId, null), name });
  sarath = await add('Sarath Munasinghe');
  await add('Mala Ranasinghe');
  await add('Piyasena Dias');
});
afterAll(() => api.stop());

const names = async (q: string): Promise<string[]> => {
  const response = await a.staff.get(`/suppliers?factoryId=${a.factoryId}&q=${encodeURIComponent(q)}`).expect(200);
  return (response.body.items as { name: string }[]).map((s) => s.name);
};

describe('searching for a supplier', () => {
  it('suggests from the first letter, instead of everyone who shares a member number', async () => {
    const found = await names('s');
    expect(found).toContain('Sarath Munasinghe');
    // Every member number in a factory holds an S, so these must not come back for one.
    expect(found).not.toContain('Mala Ranasinghe');
    expect(found).not.toContain('Piyasena Dias');
  });

  it('does not care about capitals', async () => {
    expect(await names('S')).toEqual(await names('s'));
  });

  it('matches the start of a surname, not the middle of one', async () => {
    expect(await names('ranasinghe')).toContain('Mala Ranasinghe');
    expect(await names('asinghe')).not.toContain('Mala Ranasinghe');
  });

  it('matches a member number from its start', async () => {
    expect(await names(sarath.memberNo)).toEqual(['Sarath Munasinghe']);
    expect(await names(sarath.memberNo.toLowerCase())).toEqual(['Sarath Munasinghe']);
    expect(await names('AA-S')).toContain('Sarath Munasinghe');
  });

  it('takes the counted part of a member number on its own, without the leading zeros', async () => {
    const counted = Number(sarath.memberNo.slice(-4));
    expect(await names(String(counted))).toEqual(['Sarath Munasinghe']);
    expect(await names(sarath.memberNo.slice(-4))).toEqual(['Sarath Munasinghe']);
  });

  it('returns everybody when nothing is typed', async () => {
    expect((await names('')).length).toBeGreaterThan(3);
  });
});
