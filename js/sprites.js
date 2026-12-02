/*
 * Hand-placed pixel art: characters are character-maps rendered onto canvases
 * at integer scale; the desert-palace backdrop is generated pixel by pixel.
 */
(function (root) {
  'use strict';

  const PALETTE = {
    k: '#24161a', // outline
    o: '#e0622c', // saffron cloth
    O: '#a9421d',
    p: '#d9508a', // pink turban
    P: '#9e2f63',
    s: '#c98a5a', // skin
    S: '#94603c',
    d: '#8a5634', // darker skin
    D: '#5e3a24',
    e: '#1a1010', // eyes
    w: '#f4ead8', // white
    b: '#3a2b26', // beard / hair
    h: '#141018', // black hair
    r: '#8a5a32', // brown kurta
    R: '#61401f',
    c: '#b0242c', // crimson
    C: '#741820',
    g: '#d9d4c8', // dhoti
    G: '#a5a096',
    t: '#5a3a22', // wood
    T: '#3a2414',
    y: '#f2b632', // brass / gold
    Y: '#b97d12',
    m: '#8a92c8', // steel
    M: '#535a96',
    n: '#2d5f6e', // teal cloth
    N: '#1d3f4a',
  };

  const GURU = [
    '...yy.................',
    '..yYYy................',
    '..yYYy....kkkk........',
    '...yy...kkooookk......',
    '...tt..kooooooook.....',
    '...tt.kOoooooooooOk...',
    '...tt.kOOoooooooOOk...',
    '...tt.kkOOOOOOOOOkk...',
    '...tt..ksssssssssk....',
    '...tt..ksessssessk....',
    '...tt..kssssSssssk....',
    '...tt..kbsssssssbk....',
    '...tt..kbbbwwwbbbk....',
    '...tt...kbbbbbbbk.....',
    '...tt....kbbbbbk......',
    '...tt.kkrrbbbbbrrkk...',
    '..kttkrrrrrrrrrrrrRk..',
    '.ksttsrrrrrrrrrrrrRRk.',
    '.kssssrrrrrrrrrrrrRRk.',
    '..kttkrrrrrrrrrrrRrRk.',
    '...ttkoooooooooooRrsk.',
    '...ttkOOOOOOOOOOOOksk.',
    '...tt.krrrrrrrrrrrRk..',
    '...tt.kggggggggggggk..',
    '...tt.kgggggGggggggk..',
    '...tt.kggggGkGggggGk..',
    '...tt.kgggGk.kggggGk..',
    '...tt.kgggGk.kggggGk..',
    '...tt.kgggGk.kggggGk..',
    '...tt..kgGk...kggGk...',
    '...tt.ksssk...ksssk...',
    '...TT.kkkkk...kkkkk...',
  ];

  const RANI = [
    '..................kw..',
    '.................kwk..',
    '........kkk.....kwk...',
    '.......khhhk...kwk....',
    '......khhhhhk.kwk.....',
    '.....khhhhhhhkwk......',
    '.....khhhhhhhkk.......',
    '.....khhdddhhkdk......',
    '.....khdedddedk.......',
    '.....khdddddddk.......',
    '.....khdddcdddk.......',
    '......khdddddk.yk.....',
    '.......kkddkkdddk.....',
    '......kcccyyccckk.....',
    '.....kcccccyccck......',
    '....kdkcccccyyck......',
    '...kddkccccccccyk.....',
    '...kdk.kccccccccck....',
    '...kdk.kCcccccccCck...',
    '...kyk.kyyyyyyyyyk....',
    '....k..koooooooooOk...',
    '......koooooooooooOk..',
    '......kooooOkooooooOk.',
    '.....kdddddk.kddddddk.',
    '.....kdddDk...kdddDk..',
    '.....knnnnk...knnnnk..',
    '.....knnNk.....knnNk..',
    '.....knnNk.....knnNk..',
    '.....kyyyk.....kyyyk..',
    '....kdddk.......kdddk.',
    '....kkkkk.......kkkkk.',
  ];

  const VILLAGER = [
    '....kkkkkk....',
    '..kkppppppkk..',
    '.kppppppppPPk.',
    '.kPpppppppPPk.',
    '.kkPPPPPPPPkk.',
    '..kdddddddDk..',
    '..kdeddddeDk..',
    '..kddddDdddk..',
    '..kddkkkkddk..',
    '..kddwwwwddk..',
    '...kddddddk...',
    '..kkrrkkrrkk..',
    '.krrrrrrrrrrk.',
    'krrrrrrrrrrrRk',
  ];

  const CHIP = [
    '..kkkk..',
    '.kyyyyk.',
    'kyYwwYyk',
    'kywyywyk',
    'kywyywyk',
    'kyYwwYyk',
    '.kyyyyk.',
    '..kkkk..',
  ];

  function drawSprite(canvas, map, scale, flip) {
    const w = Math.max(...map.map((r) => r.length));
    const h = map.length;
    canvas.width = w * scale;
    canvas.height = h * scale;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    for (let y = 0; y < h; y++) {
      const row = map[y];
      for (let x = 0; x < row.length; x++) {
        const col = PALETTE[row[x]];
        if (!col) continue;
        ctx.fillStyle = col;
        const px = flip ? (w - 1 - x) : x;
        ctx.fillRect(px * scale, y * scale, scale, scale);
      }
    }
    return canvas;
  }

  // --------------------------------------------------- desert palace scene
  function hash(x, y) {
    let h = (x * 374761393 + y * 668265263) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  function drawScene(canvas, W, H) {
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    const img = ctx.createImageData(W, H);
    const set = (x, y, hex) => {
      if (x < 0 || y < 0 || x >= W || y >= H) return;
      const i = (y * W + x) * 4;
      img.data[i] = parseInt(hex.slice(1, 3), 16);
      img.data[i + 1] = parseInt(hex.slice(3, 5), 16);
      img.data[i + 2] = parseInt(hex.slice(5, 7), 16);
      img.data[i + 3] = 255;
    };

    // dusty sky bands with ordered dithering between them
    const sky = ['#efd9b4', '#e8cda2', '#e2c191', '#dbb37f'];
    const bandH = Math.ceil((H * 0.62) / sky.length);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const b = Math.min(sky.length - 1, Math.floor(y / bandH));
        const inBand = y - b * bandH;
        const useNext = b < sky.length - 1 && inBand > bandH - 3 && (x + y) % 2 === 0;
        set(x, y, sky[useNext ? b + 1 : b]);
      }

    // hazy palace silhouette
    const cx = Math.floor(W * 0.5);
    const base = Math.floor(H * 0.52);
    const haze = '#d2ab80', haze2 = '#c79f74';
    const rect = (x0, y0, x1, y1, c) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) set(x, y, c); };
    const dome = (x0, w, top, c) => {
      const r = w / 2;
      for (let dx = 0; dx < w; dx++) {
        const t = (dx - r + 0.5) / r;
        const hh = Math.round(Math.sqrt(Math.max(0, 1 - t * t)) * r * 1.1);
        for (let y = top - hh; y < top; y++) set(x0 + dx, y, c);
      }
      set(x0 + Math.floor(r), top - Math.round(r * 1.1) - 1, c);
      set(x0 + Math.floor(r), top - Math.round(r * 1.1) - 2, c);
    };
    // long crenellated wall
    const wallTop = base - 6;
    rect(0, wallTop, W, base + 4, haze);
    for (let x = 0; x < W; x += 6) dome(x, 4, wallTop, haze);
    // central block
    const bw = Math.floor(W * 0.22);
    rect(cx - bw / 2, base - 24, cx + bw / 2, base, haze2);
    dome(cx - 8, 16, base - 24, haze2);
    // side towers with chhatris
    for (const s of [-1, 1]) {
      const tx = cx + s * (bw / 2 + 4) - 3;
      rect(tx, base - 30, tx + 6, base, haze2);
      dome(tx - 1, 8, base - 30, haze2);
      const tx2 = cx + s * (bw / 2 + 18) - 2;
      rect(tx2, base - 18, tx2 + 5, base, haze);
      dome(tx2 - 1, 7, base - 18, haze);
    }
    // arches on the central block
    for (let i = -2; i <= 2; i++) {
      const ax = cx + i * 7 - 2;
      rect(ax, base - 14, ax + 4, base - 2, '#bd9268');
      set(ax, base - 14, haze2); set(ax + 3, base - 14, haze2);
    }

    // dunes
    const dune = (y0, amp, freq, phase, c, c2) => {
      for (let x = 0; x < W; x++) {
        const top = Math.round(y0 + Math.sin(x * freq + phase) * amp + Math.sin(x * freq * 2.7 + phase) * amp * 0.35);
        for (let y = top; y < H; y++) set(x, y, (y === top || (y === top + 1 && x % 3 === 0)) ? c2 : c);
      }
    };
    dune(H * 0.6, 3, 0.03, 1.2, '#cf8a45', '#e0a55c');
    dune(H * 0.7, 4, 0.024, 4.1, '#c16f2f', '#d98a43');
    // rock ledge (dark)
    for (let x = 0; x < W; x++) {
      const top = Math.round(H * 0.84 + Math.sin(x * 0.05) * 2 + (hash(x >> 2, 9) > 0.7 ? 1 : 0));
      for (let y = top; y < H; y++) set(x, y, y < top + 2 ? '#5a3326' : '#24203a');
    }
    // sand speckles
    for (let y = Math.floor(H * 0.6); y < H * 0.84; y++)
      for (let x = 0; x < W; x++) if (hash(x, y) > 0.985) set(x, y, '#a85a26');

    // agave plants
    const agave = (px, py, size) => {
      const greens = ['#3f7a2a', '#5a9a3a', '#7bbd4c'];
      for (let l = -3; l <= 3; l++) {
        const len = size - Math.abs(l) * 1.2;
        for (let i = 0; i < len; i++) {
          const x = Math.round(px + l * i * 0.38);
          const y = Math.round(py - i);
          set(x, y, greens[(i + l + 6) % 3]);
          if (i < len / 2) set(x + 1, y, greens[0]);
        }
      }
    };
    agave(Math.floor(W * 0.08), Math.floor(H * 0.86), 18);
    agave(Math.floor(W * 0.93), Math.floor(H * 0.85), 22);
    agave(Math.floor(W * 0.78), Math.floor(H * 0.87), 11);

    ctx.putImageData(img, 0, 0);
    return canvas;
  }

  root.Sprites = { PALETTE, GURU, RANI, VILLAGER, CHIP, drawSprite, drawScene };
})(typeof self !== 'undefined' ? self : this);
