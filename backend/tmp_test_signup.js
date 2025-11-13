(async () => {
  try {
  const res = await fetch('http://127.0.0.1:8081/api/auth/signup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'testuser123', displayName: 'Test User', email: 'testuser123@example.com', password: 'Password1' })
    });
    const text = await res.text();
    console.log('STATUS', res.status);
    console.log(text);
  } catch (err) {
    console.error(err);
  }
})();