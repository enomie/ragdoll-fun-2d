/* Ragdoll Fun — caution signs (docs/signs.md): a yellow plate with a header, an icon and a message, bare or on a signpost with a sign foot.
 * Only drawn: nothing collides with them and they take no rope anchor. Level data: `signs` in levels.js. Drawn in centimetres. */
(function (root) {
  'use strict';
  const BR = (root.BR = root.BR || {});
  const P = BR.PAL;

  const W = 250, ROUND = 22, INSET = 11, LINE = 6, PAD = 9;          // plate: width, corners, black line in from the edge, gap to the content
  const HEADER = 52, HEADER_FONT = 42, ICON = 150, FONT = 28, LEADING = 32, GAP = 10;
  const POLE = 75, TUBE = 8, FOOT_W = 62, FOOT_H = 14;                // signpost and sign foot
  const SIZE = 0.55;                                                   // of the whole plate; the one place that sets how big signs are
  const CAPS = 0.711;                                                  // height of the capitals of the typeface, of its size
  const inner = W - 2 * (INSET + LINE + PAD);
  const font = (size) => "700 " + size + "px 'Roboto Condensed', sans-serif";

  /* Every sign there is: one row each. Its message is the key `sign.<name>` in src/locales/. The icon is SVG path data in a square of
   * 100 x 100: `fill` is filled (even-odd, so an inner outline is a hole), `line` stroked, `width` wide. */
  const SIGNS = {
    helmet: {
      fill: 'M8 42C14 40 18 38 21 36C23 15 38 4 56 4C77 4 90 20 90 42Z M36 54a5.5 5.5 0 1 0 11 0a5.5 5.5 0 1 0-11 0Z',
      line: 'M27 45C28 53 23 59 18 66C19 70 24 68 27 71C27 74 26 77 29 79C27 82 29 84 30 86C31 91 37 91 45 90L45 97M80 45C81 56 74 61 71 69C69 76 70 87 72 97',
    },
    load: {
      fill: 'M40 4h20v14l-4 10h-12l-4-10Z M18 64h64v32h-64Z M28 70h6v20h-6Z M47 70h6v20h-6Z M66 70h6v20h-6Z',
      line: 'M50 28v8C60 37 60 50 50 50C45 50 43 46 44 43M50 50L22 64M50 50L78 64',
    },
    gloves: {
      fill: 'M33 96V74L15 52C11 45 20 39 26 45L34 54V20C34 12 45 12 45 20V46H47V10C47 2 58 2 58 10V46H60V15C60 7 71 7 71 15V50H73V30C73 22 84 22 84 30V68C84 80 78 84 76 96Z M33 80h45v6h-45Z',
      line: '',
    },
    goggles: {
      fill: '',
      line: 'M16 32H84C90 32 92 36 92 42V58C92 68 85 72 77 72H69C60 72 59 61 50 61C41 61 40 72 31 72H23C15 72 8 68 8 58V42C8 36 10 32 16 32ZM8 46H2M92 46H98',
      width: 8,
    },
    ears: {
      fill: 'M15 40h11c4 0 6 2 6 6v24c0 4-2 6-6 6h-11c-6 0-9-8-9-18s3-18 9-18Z M85 40h-11c-4 0-6 2-6 6v24c0 4 2 6 6 6h11c6 0 9-8 9-18s-3-18-9-18Z',
      line: 'M19 40C19 -2 81 -2 81 40M36 38C42 25 58 25 64 38M36 76C40 86 45 90 50 90C55 90 60 86 64 76',
    },
    mask: {
      fill: 'M13 54L36 47L46 76L25 83C17 80 13 68 13 54Z M36 33a5.5 5.5 0 1 0 11 0a5.5 5.5 0 1 0-11 0Z',
      line: 'M24 49C21 46 25 40 27 34C25 14 42 5 57 5C78 5 89 21 89 41C89 57 77 63 74 72C72 79 73 89 74 97M34 81C35 89 39 90 45 89L45 97M36 47L76 38M46 76L74 58',
    },
    fire: {
      fill: 'M50 3C56 24 83 34 83 63C83 84 68 97 50 97C32 97 17 84 17 63C17 50 23 40 32 33C32 44 37 50 43 52C39 34 43 17 50 3Z M50 55C55 67 66 70 66 80C66 88 59 92 50 92C41 92 34 88 34 80C34 72 46 68 50 55Z',
      line: '',
    },
    slippery: {
      fill: 'M60 18a10 10 0 1 0 20 0a10 10 0 1 0-20 0Z M6 92C18 82 34 84 42 88C54 82 76 84 94 92Z',
      line: 'M62 36L47 55L70 62L84 78M47 55L27 52L9 38M60 38L39 32L32 14M62 37L81 44L93 32',
      width: 9,
    },
  };
  const paths = {}; // built once, at the first drawing
  function pathsOf(name) {
    if (!paths[name] && typeof Path2D !== 'undefined') paths[name] = { fill: new Path2D(SIGNS[name].fill), line: new Path2D(SIGNS[name].line) };
    return paths[name];
  }

  /** The words of a text in lines no wider than `width`; a longer word gets a line of its own. */
  function wrap(text, width, measure) {
    const lines = [];
    for (const word of text.split(' ')) {
      const last = lines.length - 1, joined = last < 0 ? word : lines[last] + ' ' + word;
      if (last >= 0 && measure(joined) <= width) lines[last] = joined; else lines.push(word);
    }
    return lines;
  }
  const heightOf = (lines) => 2 * (INSET + LINE + PAD) + HEADER + ICON + 2 * GAP + lines * LEADING;

  // the lines of each message, kept until the language changes or the typeface arrives
  let fonts = 0;
  if (typeof document !== 'undefined' && document.fonts) document.fonts.load(font(FONT)).then(() => { fonts++; }, () => {});
  const laid = new Map();
  function layout(ctx, sign) {
    let l = laid.get(sign);
    if (l && l.lang === BR.getLang() && l.fonts === fonts) return l;
    ctx.font = font(FONT);
    const lines = wrap(BR.t('sign.' + sign.name), inner, (s) => ctx.measureText(s).width);
    l = { lang: BR.getLang(), fonts, lines, header: BR.t('sign.caution'), h: heightOf(lines.length) };
    laid.set(sign, l);
    return l;
  }

  function rounded(ctx, x, y, w, h, r) {
    ctx.beginPath(); ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  /** Signpost and sign foot, standing at (0, 0). */
  function post(ctx) {
    ctx.fillStyle = BR.materials.metal.flat;
    ctx.fillRect(-TUBE / 2, -POLE - ROUND, TUBE, POLE + ROUND - FOOT_H / 2); // up behind the plate
    ctx.beginPath(); ctx.moveTo(-FOOT_W / 2, 0);
    ctx.bezierCurveTo(-FOOT_W / 3, -FOOT_H, -FOOT_W / 6, -FOOT_H, 0, -FOOT_H);
    ctx.bezierCurveTo(FOOT_W / 6, -FOOT_H, FOOT_W / 3, -FOOT_H, FOOT_W / 2, 0);
    ctx.closePath(); ctx.fillStyle = BR.materials.plastic.flat; ctx.fill();
  }

  /** The plate with its lower edge at y = bottom, centred on x = 0. */
  function plate(ctx, sign, l, bottom) {
    const top = bottom - l.h, x = -W / 2;
    rounded(ctx, x, top, W, l.h, ROUND); ctx.fillStyle = P.c4; ctx.fill();
    rounded(ctx, x + INSET, top + INSET, W - 2 * INSET, l.h - 2 * INSET, ROUND - INSET / 2); ctx.strokeStyle = P.g10; ctx.lineWidth = LINE; ctx.stroke();
    let y = top + INSET + LINE + PAD;
    rounded(ctx, -inner / 2, y, inner, HEADER, 8); ctx.fillStyle = P.c1; ctx.fill();
    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = P.g1; ctx.font = font(HEADER_FONT); ctx.fillText(l.header, 0, y + (HEADER + CAPS * HEADER_FONT) / 2); // the capitals in the middle of the bar
    y += HEADER + GAP;
    const icon = pathsOf(sign.name);
    if (icon) {
      ctx.save(); ctx.translate(-ICON / 2, y); ctx.scale(ICON / 100, ICON / 100);
      ctx.fillStyle = ctx.strokeStyle = P.g10; ctx.lineWidth = SIGNS[sign.name].width || 5; ctx.lineCap = ctx.lineJoin = 'round';
      ctx.fill(icon.fill, 'evenodd'); ctx.stroke(icon.line); ctx.restore();
    }
    y += ICON + GAP;
    ctx.fillStyle = P.g10; ctx.font = font(FONT);
    for (let k = 0; k < l.lines.length; k++) ctx.fillText(l.lines[k], 0, y + LEADING * (k + 0.5) + CAPS * FONT / 2);
  }

  /** signs: { name, x, y, post }, name a row of SIGNS; with a post, y is the surface the sign foot stands on, else the lower edge of the plate. */
  function draw(ctx, signs) {
    if (!signs) return;
    for (let k = 0; k < signs.length; k++) {
      const s = signs[k];
      ctx.save(); ctx.translate(s.x, s.y); ctx.scale(0.01, 0.01);
      if (s.post) post(ctx);
      const l = layout(ctx, s);
      if (s.post) ctx.translate(0, -POLE);
      ctx.scale(SIZE, SIZE);
      plate(ctx, s, l, 0);
      ctx.restore();
    }
  }

  BR.signs = { draw, wrap, SIGNS };
})(typeof window !== 'undefined' ? window : globalThis);
