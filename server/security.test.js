import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { schoolCode,validSchoolCode } from './mail.js';

test('school verification is address-bound, time-limited and fails closed', t => {
  process.env.PATHWAYS_MAIL_SECRET=randomBytes(32).toString('hex');
  process.env.PATHWAYS_MAIL_URL='https://script.google.com/macros/s/mock/exec';
  const email='admin@example.invalid';
  const code=schoolCode(email);
  assert.ok(validSchoolCode(email,code));
  assert.equal(validSchoolCode('other@example.invalid',code),false);
  assert.equal(validSchoolCode(email,code+'a'),false);
  assert.equal(validSchoolCode(email,null),false);
  t.mock.method(Date,'now',()=>Number.parseInt(code.split('.')[0],36)+1);
  assert.equal(validSchoolCode(email,code),false);
  delete process.env.PATHWAYS_MAIL_SECRET;
  assert.equal(validSchoolCode(email,code),false);
});
