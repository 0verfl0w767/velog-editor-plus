const maxImageBytes = 16 * 1024 * 1024;

async function readVelogImage(value) {
  const url = new URL(value);
  if (url.origin !== 'https://velog.velcdn.com' || !url.pathname.startsWith('/images/') || url.username || url.password) {
    return null;
  }
  const response = await fetch(url, {
    credentials: 'omit',
    redirect: 'error',
    signal: AbortSignal.timeout(12000),
  });
  const type = response.headers.get('content-type')?.split(';')[0];
  if (!response.ok || !type?.startsWith('image/') ||
      Number(response.headers.get('content-length')) > maxImageBytes) return null;
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.length > maxImageBytes) return null;
  const chunks = [];
  for (let offset = 0; offset < bytes.length; offset += 8192) {
    chunks.push(String.fromCharCode(...bytes.subarray(offset, offset + 8192)));
  }
  return { type, data: btoa(chunks.join('')) };
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (message?.action !== 'readVelogImage' || sender.id !== chrome.runtime.id ||
      !sender.url?.startsWith('https://velog.io/') || typeof message.url !== 'string') return false;
  readVelogImage(message.url).then(respond, () => respond(null));
  return true;
});
