// Paper edges and citation ink follow the January–December calendar illustrations.
const versePalettes = [
  ["#adcef1","#41678e"], ["#c2c9ef","#535e91"], ["#f0c6d3","#97536b"],
  ["#dfc5f3","#805595"], ["#d8e8a0","#607526"], ["#a4dfdf","#29777b"],
  ["#99d2f3","#226699"], ["#f9da88","#865d17"], ["#bfd6aa","#506f35"],
  ["#f4b389","#a14f25"], ["#edc294","#8d5228"], ["#a1afe4","#394d91"]
];

function drawVerseCard(canvas, text, citation, month) {
  const [edge, ink] = versePalettes[month - 1];
  const ctx = canvas.getContext("2d");
  const family = '"Noto Serif KR", "Noto Serif CJK KR", Georgia, serif';
  const font = size => '500 ' + size + 'px ' + family;
  const width = 1200;
  const measure = s => ctx.measureText(s).width;
  function wrap(limit) {
    const lines = [];
    let line = "";
    for (const word of text.trim().split(/\s+/)) {
      const next = line ? line + " " + word : word;
      if (measure(next) <= limit) { line = next; continue; }
      if (line) lines.push(line);
      line = "";
      for (const ch of word) {
        if (measure(line + ch) > limit) { lines.push(line); line = ""; }
        line += ch;
      }
    }
    if (line) lines.push(line);
    return lines;
  }

  let size = 56, lines;
  for (; size >= 24; size -= 2) {
    ctx.font = font(size);
    lines = wrap(836);
    if (lines.length * size * 1.55 <= 550 || size === 24) break;
  }
  // Balance the short final line without adding extra rows.
  for (let limit = 816; limit >= 540 && lines.length > 1; limit -= 20) {
    const candidate = wrap(limit);
    if (candidate.length > lines.length) break;
    if (measure(candidate.at(-1)) > measure(lines.at(-1))) lines = candidate;
  }
  const step = size * 1.55;
  const block = (lines.length - 1) * step + 112;
  canvas.width = width;
  canvas.height = Math.max(700, Math.ceil(block + 204));
  const height = canvas.height;
  ctx.fillStyle = edge;
  ctx.fillRect(0, 0, width, height);
  ctx.shadowColor = "#38231740";
  ctx.shadowBlur = 35;
  ctx.fillStyle = "#fffaf0";
  ctx.fillRect(122, -50, 956, height + 100);
  ctx.shadowBlur = 0;
  ctx.shadowColor = "transparent";
  ctx.globalAlpha = .14;
  ctx.fillStyle = ink;
  ctx.fillRect(122, 0, 12, height);
  ctx.fillRect(1066, 0, 12, height);
  const wash = ctx.createLinearGradient(0, 0, width, height);
  wash.addColorStop(0, edge);
  wash.addColorStop(.5, "#ffffff");
  wash.addColorStop(1, edge);
  ctx.fillStyle = wash;
  ctx.fillRect(134, 0, 932, height);
  ctx.globalAlpha = 1;
  // Fine, monochrome paper grain.
  const paper = ctx.getImageData(0, 0, width, height);
  const pixels = paper.data;
  for (let i = 0; i < pixels.length; i += 4) {
    const grain = (Math.random() - .5) * 12;
    for (let c = 0; c < 3; c++) pixels[i + c] += grain;
  }
  ctx.putImageData(paper, 0, 0);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#352f2a";
  ctx.font = font(size);
  const top = (height - block) / 2;
  lines.forEach((line,i) => ctx.fillText(line, 600, top + step * i));
  ctx.fillStyle = ink;
  ctx.font = font(Math.min(38, size));
  ctx.fillText(citation, 600, top + block, 830);
}

// Sheep portraits on the original calendar headers, in 400px-wide layout units.
// Each tuple holds the horizontal center, vertical center and crop diameter.
const sheepPortraits = [
  [284,64,49], [261,59,59], [263,58,60], [247,67,44],
  [254,55,66], [271,63,48], [282,55,65], [257,59,59],
  [238,57,64], [245,65,46], [256,57,63], [280,63,48]
];

async function stampVerseCard(canvas, month, source) {
  const art = new Image();
  art.src = source;
  try {
    await art.decode();
  } catch {
    // A calendar may not be cached yet when reading offline.
    art.src = "lamb.png";
    try { await art.decode(); } catch { return; }
  }
  const ctx = canvas.getContext("2d");
  const [x,y,d] = sheepPortraits[month - 1];
  const scale = art.naturalWidth / 400;
  ctx.save();
  ctx.translate(1068, canvas.height - 108);
  ctx.rotate(-0.1);
  ctx.fillStyle = "#fffaf0";
  ctx.shadowColor = "#46352745";
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 4;
  ctx.beginPath();
  ctx.arc(0,0,87,0,Math.PI*2);
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.strokeStyle = versePalettes[month - 1][1];
  ctx.lineWidth = 3;
  ctx.setLineDash([4,6]);
  ctx.beginPath();
  ctx.arc(0,0,80,0,Math.PI*2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0,0,73,0,Math.PI*2);
  ctx.clip();
  if (art.src.endsWith("/lamb.png")) ctx.drawImage(art,-73,-73,146,146);
  else ctx.drawImage(art,(x-d/2)*scale,(y-d/2)*scale,d*scale,d*scale,-73,-73,146,146);
  ctx.restore();
}
