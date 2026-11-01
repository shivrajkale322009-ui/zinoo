function createAdminRequestGuard({ loadProfile, isAdmin, HttpsError }) {
  if (typeof loadProfile !== 'function' || typeof isAdmin !== 'function' || typeof HttpsError !== 'function') {
    throw new TypeError('The admin request guard requires profile, permission, and error handlers.');
  }

  return async function assertAuthenticatedAdmin(uid) {
    if (typeof uid !== 'string' || !uid.trim()) {
      throw new HttpsError('unauthenticated', 'You must be signed in to use the AI Assistant.');
    }
    const profile = await loadProfile(uid);
    if (!profile || !isAdmin(profile)) {
      throw new HttpsError('permission-denied', 'Only Zinoo administrators may use the AI Assistant.');
    }
    return profile;
  };
}

module.exports = { createAdminRequestGuard };
