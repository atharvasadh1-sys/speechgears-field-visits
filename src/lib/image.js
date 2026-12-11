// Image fingerprinting & watermarking (all done in the app, not by the user)

export async function sha256Hex(blob) {
  const buf = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** 64-bit difference hash (dHash) – robust to resizing/re-compression. */
export function dHashHex(source) {
  const c = document.createElement('canvas');
  c.width = 9; c.height = 8;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(source, 0, 0, 9, 8);
  const d = ctx.getImageData(0, 0, 9, 8).data;
  const g = (x, y) => { const i = (y * 9 + x) * 4; return d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114; };
  let hex = '';
  for (let y = 0; y < 8; y++) {
    let byte = 0;
    for (let x = 0; x < 8; x++) byte = (byte << 1) | (g(x, y) > g(x + 1, y) ? 1 : 0);
    hex += byte.toString(16).padStart(2, '0');
  }
  return hex;
}

export function canvasToBlob(canvas, quality = 0.9) {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not encode photo'))), 'image/jpeg', quality));
}

function wrap(ctx, text, maxWidth, maxLines) {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line); line = w;
      if (lines.length === maxLines) break;
    } else line = test;
  }
  if (lines.length < maxLines && line) lines.push(line);
  if (lines.length === maxLines && words.join(' ').length > lines.join(' ').length) {
    let last = lines[maxLines - 1];
    while (ctx.measureText(`${last}…`).width > maxWidth && last.length) last = last.slice(0, -1);
    lines[maxLines - 1] = `${last}…`;
  }
  return lines;
}

/**
 * Draws the Speechgears evidence watermark on a copy of the captured frame.
 * info: { name, employeeId, visitCode, dateTime, lat, lng, accuracy, address }
 */
export function watermark(source, info) {
  const W = source.width, H = source.height;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  ctx.drawImage(source, 0, 0);

  const fs = Math.max(14, Math.round(W * 0.021));
  const pad = Math.round(fs * 0.9);
  const lh = Math.round(fs * 1.38);
  ctx.font = `500 ${fs}px Inter, Arial, sans-serif`;
  const addr = wrap(ctx, info.address || 'Address unavailable', W - pad * 2, 2);

  const lines = [
    { t: `${info.name}${info.employeeId ? ` (${info.employeeId})` : ''}  •  Visit ${info.visitCode}`, w: 600 },
    { t: info.dateTime, w: 500 },
    { t: `GPS ${info.lat.toFixed(6)}, ${info.lng.toFixed(6)}  (±${Math.round(info.accuracy)} m)`, w: 500 },
    ...addr.map((t) => ({ t, w: 400 })),
  ];
  const headH = Math.round(fs * 1.7);
  const bandH = pad * 2 + headH + lines.length * lh;
  const y0 = H - bandH;

  ctx.fillStyle = 'rgba(11, 28, 56, 0.78)';
  ctx.fillRect(0, y0, W, bandH);
  ctx.fillStyle = '#14a39a';
  ctx.fillRect(0, y0, W, Math.max(3, Math.round(fs * 0.18)));

  ctx.textBaseline = 'top';
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 ${Math.round(fs * 1.25)}px Inter, Arial, sans-serif`;
  ctx.fillText('SPEECHGEARS', pad, y0 + pad);
  const brandW = ctx.measureText('SPEECHGEARS').width;
  ctx.font = `500 ${Math.round(fs * 0.85)}px Inter, Arial, sans-serif`;
  ctx.fillStyle = '#7fe0d8';
  ctx.fillText('FIELD VISIT • IN-APP CAMERA', pad + brandW + fs, y0 + pad + Math.round(fs * 0.3));

  let y = y0 + pad + headH;
  for (const l of lines) {
    ctx.font = `${l.w} ${fs}px Inter, Arial, sans-serif`;
    ctx.fillStyle = '#ffffff';
    ctx.fillText(l.t, pad, y);
    y += lh;
  }
  return c;
}
