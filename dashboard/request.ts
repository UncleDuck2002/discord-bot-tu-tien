export async function request(path: string, body?: object) {
  const r = await fetch(
    '/api/' + path,
    body
      ? {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }
      : {},
  );
  if (!r.ok) {
    if (r.status === 401 || r.status === 403)
      throw new Error('Vui lòng đăng nhập bằng tài khoản quản trị Discord.');
    throw new Error(await r.text());
  }
  return r.json();
}
