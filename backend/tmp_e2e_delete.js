const base = 'http://127.0.0.1:8081/api';
(async () => {
  try {
    const t = Date.now();
    const username = `e2euser${t}`;
    const email = `e2euser${t}@example.com`;
    console.log('Signing up user', username, email);
    const signupRes = await fetch(`${base}/auth/signup`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, displayName: 'E2E Tester', email, password: 'Password1' }) });
    const signupJson = await signupRes.json();
    console.log('signup status', signupRes.status, signupJson);
    const token = signupJson.token;
    if (!token) throw new Error('No token from signup');

    // create a post
    const createRes = await fetch(`${base}/posts`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` }, body: JSON.stringify({ content: 'E2E test post' }) });
    const created = await createRes.json();
    console.log('create status', createRes.status, created);
    const postId = created._id || created.id;
    if (!postId) throw new Error('No post id returned');

    // delete the post
    const delRes = await fetch(`${base}/posts/${postId}`, { method: 'DELETE', headers: { 'Authorization': `Bearer ${token}` } });
    const delJson = await delRes.json();
    console.log('delete status', delRes.status, delJson);

  } catch (err) {
    console.error('E2E error', err);
  }
})();