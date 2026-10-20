import { beforeEach, describe, expect, it } from 'vitest';
import { newAppClient, newEmail, readEmailedCode, resetData, signInAsNewPerson } from './helpers.ts';

beforeEach(resetData);

describe('signing in with an email code', () => {
  it('signs a new person in with the code emailed to them', async () => {
    const client = newAppClient();
    const email = newEmail();

    const { error: sendError } = await client.auth.signInWithOtp({
      email,
      options: { shouldCreateUser: true },
    });
    expect(sendError).toBeNull();

    const code = await readEmailedCode(email);
    const { data, error } = await client.auth.verifyOtp({ email, token: code, type: 'email' });

    expect(error).toBeNull();
    expect(data.user?.email).toBe(email);
  });

  it('rejects a wrong code', async () => {
    const client = newAppClient();
    const email = newEmail();
    await client.auth.signInWithOtp({ email, options: { shouldCreateUser: true } });
    const code = await readEmailedCode(email);
    const wrongCode = code === '000000' ? '111111' : '000000';

    const { data, error } = await client.auth.verifyOtp({ email, token: wrongCode, type: 'email' });

    expect(error).not.toBeNull();
    expect(data.session).toBeNull();
  });

  it('ends the device session on sign out, so it cannot be refreshed', async () => {
    const { client } = await signInAsNewPerson();
    const { data: before } = await client.auth.getSession();
    const refreshToken = before.session!.refresh_token;

    const { error: signOutError } = await client.auth.signOut({ scope: 'local' });
    expect(signOutError).toBeNull();

    const { error } = await newAppClient().auth.refreshSession({ refresh_token: refreshToken });
    expect(error).not.toBeNull();
  });
});
