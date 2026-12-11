(function () {
  async function readImage(src) {
    const url = new URL(src);
    if (url.origin === 'https://velog.velcdn.com' && globalThis.chrome?.runtime?.sendMessage) {
      const result = await chrome.runtime.sendMessage({ action: 'readVelogImage', url: url.href });
      if (!result?.data) throw new Error('Velog image unavailable');
      const bytes = Uint8Array.from(atob(result.data), character => character.charCodeAt(0));
      return new Blob([bytes], { type: result.type });
    }
    const response = await fetch(url, { credentials: 'omit', signal: AbortSignal.timeout(12000) });
    if (!response.ok) throw new Error('Image request failed');
    return response.blob();
  }

  async function resizeImage({ src, file, ratio, fit }) {
    const [horizontal, vertical] = ratio.split(':').map(Number);
    const aspect = horizontal / vertical;
    if (!Number.isFinite(aspect) || aspect < 0.1 || aspect > 10) {
      throw new Error('사진 비율은 1:10에서 10:1 사이로 입력해 주세요.');
    }

    let localUrl;
    const image = new Image();
    try {
      localUrl = URL.createObjectURL(file || await readImage(src));
      image.src = localUrl;
      await image.decode();
    } catch {
      throw new Error('이미지 주소에서 원본을 읽지 못했습니다. 원본 파일을 선택해 주세요.');
    } finally {
      if (localUrl) URL.revokeObjectURL(localUrl);
    }

    const maxEdge = 1440;
    const canvas = document.createElement('canvas');
    canvas.width = Math.min(maxEdge, Math.round(maxEdge * aspect));
    canvas.height = Math.round(canvas.width / aspect);
    const fitScale = fit === 'cover' ? Math.max : Math.min;
    const scale = fitScale(canvas.width / image.naturalWidth, canvas.height / image.naturalHeight);
    const width = image.naturalWidth * scale;
    const height = image.naturalHeight * scale;
    const context = canvas.getContext('2d');
    context.drawImage(image, (canvas.width - width) / 2, (canvas.height - height) / 2, width, height);

    return new Promise((resolve, reject) => {
      canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('이미지 파일을 만들지 못했습니다.')), 'image/png');
    });
  }

  globalThis.vebResizeImage = resizeImage;
})();
