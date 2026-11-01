const test = require('node:test');
const assert = require('node:assert/strict');
const { createAdminRequestGuard } = require('./adminRequestGuard');

class TestHttpsError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

function createGuard(profile) {
  const lookedUp = [];
  const guard = createAdminRequestGuard({
    loadProfile: async (uid) => { lookedUp.push(uid); return profile; },
    isAdmin: (value) => value?.role === 'admin' || value?.permissions?.admin === true,
    HttpsError: TestHttpsError,
  });
  return { guard, lookedUp };
}

test('an unauthenticated analytics request is rejected before profile access', async () => {
  const { guard, lookedUp } = createGuard({ role: 'admin' });
  await assert.rejects(guard(undefined), (error) => error.code === 'unauthenticated');
  assert.deepEqual(lookedUp, []);
});

test('a signed-in non-admin cannot invoke the analytics tool', async () => {
  const { guard, lookedUp } = createGuard({ role: 'seller', permissions: { admin: false } });
  await assert.rejects(guard('seller-uid'), (error) => error.code === 'permission-denied');
  assert.deepEqual(lookedUp, ['seller-uid']);
});

test('an authorized admin profile passes the analytics guard', async () => {
  const profile = { permissions: { admin: true } };
  const { guard } = createGuard(profile);
  assert.equal(await guard('admin-uid'), profile);
});
