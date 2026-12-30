// The animated "ads" chart, drawn on the side monitor in the room and in the Ads app.
// The numbers are made up and both places label it as a sample.
export function drawAdsChart(x, W, H, t, { bg = '#1c1a24', ink = '#f4ece2', line = '#ffb36b', bar = '#7fb0ff' } = {}) {
  x.fillStyle = bg;
  x.fillRect(0, 0, W, H);
  const pad = W * 0.05;
  const base = H * 0.94;
  x.fillStyle = bar;
  for (let i = 0; i < 8; i++) {
    const h = (0.14 + 0.1 * (Math.sin(i * 1.9 + t) + 1)) * H;
    x.fillRect(pad + i * W * 0.115, base - h, W * 0.07, h);
  }
  x.strokeStyle = line;
  x.lineWidth = Math.max(2, W / 130);
  x.lineJoin = 'round';
  x.beginPath();
  for (let i = 0; i <= 40; i++) {
    const px = pad + (i * (W - 2 * pad)) / 40;
    const py = H * 0.7 - (i / 40) * H * 0.36 - Math.sin(i * 0.7 + t * 1.5) * H * 0.06;
    i ? x.lineTo(px, py) : x.moveTo(px, py);
  }
  x.stroke();
  x.fillStyle = ink;
  x.font = `600 ${Math.round(H * 0.075)}px system-ui, sans-serif`;
  x.fillText('Leads per week (sample)', pad, H * 0.13);
}
