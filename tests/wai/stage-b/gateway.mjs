// Fixed loopback, synthetic accounts only. Injected transport is mandatory.
// No provisioning or access to service-role keys.
import { requireGate as check } from './control.mjs';
export function gateway(fetchLocal, { anon, passwords }, revoke) {
  async function request(path, token, body) {
    const response = await fetchLocal('http://127.0.0.1:54321' + path, {
      method: body ? 'POST' : 'GET',
      redirect: 'error',
      signal: AbortSignal.timeout(6000),
      headers: { apikey: anon, authorization: 'Bearer ' + token, 'content-type': 'application/json' },
      body: body && JSON.stringify(body),
    });
    check(!response.redirected, 'redirect');
    return { status: response.status, data: await response.json() };
  }
  return {
    async passwordGrant(who) {
      check(['a', 'b'].includes(who) && passwords[who], 'identity');
      const email = who + '@wai.invalid';
      const response = await request('/auth/v1/token?grant_type=password', anon, {
        email,
        password: passwords[who],
      });
      check(
        response.status === 200 && response.data.user?.email === email &&
          typeof response.data.access_token === 'string',
        'grant',
      );
      return response.data.access_token;
    },
    async read(token, company) {
      check(['wai-a', 'wai-b'].includes(company), 'tenant');
      const response = await request('/rest/v1/customers?select=company_id&company_id=eq.' + company, token);
      check(response.status === 200 && Array.isArray(response.data), 'REST');
      return response.data;
    },
    edge: (token, body) => request('/functions/v1/werkstatt-ai', token, body),
    revoke,
  };
}
