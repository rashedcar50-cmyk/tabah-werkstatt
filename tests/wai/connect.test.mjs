// P1-4-CONFIG-FIX: dbOptions never throws; malformed URL parts or CA leave the service DISABLED (null).
// Synthetic public fixtures, private keys discarded at creation. No connection is made here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { dbOptions } from '../../supabase/functions/werkstatt-ai/connect.mjs';

const CA = `-----BEGIN CERTIFICATE-----
MIIBsjCCAVmgAwIBAgIUJMMcRHCFlayXZrJeSx8hGAB8PyswCgYIKoZIzj0EAwIw
LjEsMCoGA1UEAwwjV0FJIHVuaXQgZml4dHVyZSBDQSAoa2V5IGRpc2NhcmRlZCkw
IBcNMjYxMjIwMjM0NzI0WhgPMjEyNjExMjYyMzQ3MjRaMC4xLDAqBgNVBAMMI1dB
SSB1bml0IGZpeHR1cmUgQ0EgKGtleSBkaXNjYXJkZWQpMFkwEwYHKoZIzj0CAQYI
KoZIzj0DAQcDQgAE+JW3h8NLTKBAZ7N9s849e+x6fTIatmRuqjIGo4g60f0gpNnA
6w+VRclMSNY1XQF8iRnxmUxb3FgBKCkP/WbPn6NTMFEwHQYDVR0OBBYEFAijs6/D
Uocw2H9EVccup+9rjnvCMB8GA1UdIwQYMBaAFAijs6/DUocw2H9EVccup+9rjnvC
MA8GA1UdEwEB/wQFMAMBAf8wCgYIKoZIzj0EAwIDRwAwRAIgGJ4Gvq2xdRpxBak6
GmNlTujNoC2nkb/XMtRt6dIqKigCIHdcTT4pqsUVA4hbPiabXOeBkZHgLxMwuo7l
tJNY9NYV
-----END CERTIFICATE-----`;
const LEAF = `-----BEGIN CERTIFICATE-----
MIIBtDCCAVqgAwIBAgIUMKEbCPu+IxtvKGRFXnokcYjNL6AwCgYIKoZIzj0EAwIw
MDEuMCwGA1UEAwwlV0FJIHVuaXQgZml4dHVyZSBsZWFmIChrZXkgZGlzY2FyZGVk
KTAgFw0yNjEyMjAyMzQ3MjRaGA8yMTI2MTEyNjIzNDcyNFowMDEuMCwGA1UEAwwl
V0FJIHVuaXQgZml4dHVyZSBsZWFmIChrZXkgZGlzY2FyZGVkKTBZMBMGByqGSM49
AgEGCCqGSM49AwEHA0IABHCQHZyNbU4QSdmvUGl+1/YE7h0qRkQF8Mmd8LvZxKOx
3sc20toonm1ES4MXW1ohppRjhWqp70K+6isIwjUNFZ6jUDBOMB0GA1UdDgQWBBQA
AkjdRLFvxEFO1MK5ZLXu2VAeLDAfBgNVHSMEGDAWgBQAAkjdRLFvxEFO1MK5ZLXu
2VAeLDAMBgNVHRMBAf8EAjAAMAoGCCqGSM49BAMCA0gAMEUCIFU1UQ5C+BHOAWhi
iNxQ0PmcuIPcNUXpnYaVq+VX1ENjAiEA8wQi3PBjAfDDeZEMB7btnayuR3QUzD+D
6mGeZi+8yJI=
-----END CERTIFICATE-----`;
const FAKE = '-----BEGIN CERTIFICATE-----\nQUJD\n-----END CERTIFICATE-----';
const URL_OK = 'postgres://u:p@localhost:5432/db';
const opts = (url, ca = CA, extra = {}) => dbOptions((k) => ({ WAI_MOCK_DB_URL: url, WAI_MOCK_DB_CA: ca, ...extra })[k]);

test('malformed percent-encoding in database, password or user: null, no URIError', () => {
  for (
    const url of [
      'postgres://u:p@localhost/%zz',
      'postgres://u:%zz@localhost/db',
      'postgres://%zz:p@localhost/db',
      'postgres://u:p@localhost/db%',
      'postgres://u:p%E0%A4%A@localhost/db',
      'postgres://u%C3:p@localhost/db',
    ]
  ) {
    assert.doesNotThrow(() => opts(url), url);
    assert.equal(opts(url), null, url);
  }
});

test('valid percent-encoding still decodes', () => {
  const o = opts('postgres://us%40er:p%2Fw%25@localhost/d%41b');
  assert.deepEqual([o.user, o.password, o.database, o.host], ['us@er', 'p/w%', 'dAb', 'localhost']);
});

test('CA must parse as X.509 with the CA flag, 1-4 blocks', () => {
  assert.equal(opts(URL_OK).ssl.rejectUnauthorized, true);
  assert.equal(opts(URL_OK, CA.replace(/\n/g, '\\n')).ssl.ca.length, 1);
  assert.equal(opts(URL_OK, CA + '\n' + CA).ssl.ca.length, 2);
  for (
    const [name, ca] of [
      ['PEM-shaped garbage', FAKE],
      ['leaf certificate', LEAF],
      ['good plus garbage', CA + '\n' + FAKE],
      ['good plus leaf', CA + '\n' + LEAF],
      ['five blocks', Array(5).fill(CA).join('\n')],
      ['truncated', CA.slice(0, -40)],
      ['empty', ''],
      ['whitespace', '  \n '],
    ]
  ) {
    assert.equal(opts(URL_OK, ca), null, name);
  }
});

test('environment reader failure: null', () => {
  assert.equal(dbOptions(() => {
    throw Error('synthetic');
  }), null);
  assert.equal(opts(URL_OK, CA, { NODE_TLS_REJECT_UNAUTHORIZED: '0' }), null);
});
