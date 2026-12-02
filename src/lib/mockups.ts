import type { MockupTemplate, MockupTemplatePlacement } from '../types';

export interface MockupScene {
  id: string;
  name: string;
  category: string;
  aspectLabel: string;
  imageUrl: string;
  printArea: {
    x: number;
    y: number;
    w: number;
    h: number;
  };
  defaultBlend: GlobalCompositeOperation;
  defaultOpacity: number;
}

export const MOCKUP_SCENES: MockupScene[] = [
  {
    id: 'tshirt-flatlay',
    name: 'Heavyweight Cotton Tee',
    category: 'Apparel & POD',
    aspectLabel: '1:1 Square',
    imageUrl: '/mockups/mockup_tshirt_flatlay_1795179933237.jpg',
    printArea: { x: 0.305, y: 0.275, w: 0.39, h: 0.43 },
    defaultBlend: 'multiply',
    defaultOpacity: 0.9,
  },
  {
    id: 'ceramic-mug',
    name: 'Matte Ceramic Mug (11oz)',
    category: 'Drinkware',
    aspectLabel: '1:1 Square',
    imageUrl: '/mockups/mockup_ceramic_mug_1795179930531.jpg',
    printArea: { x: 0.385, y: 0.4, w: 0.23, h: 0.25 },
    defaultBlend: 'multiply',
    defaultOpacity: 0.92,
  },
  {
    id: 'framed-wall-art',
    name: 'Oak Framed Wall Print',
    category: 'Wall Art & Printables',
    aspectLabel: '4:3 Landscape',
    imageUrl: '/mockups/mockup_framed_art_1795179932940.jpg',
    printArea: { x: 0.399, y: 0.207, w: 0.202, h: 0.425 },
    defaultBlend: 'multiply',
    defaultOpacity: 0.96,
  },
  {
    id: 'canvas-tote',
    name: 'Natural Heavy Canvas Tote',
    category: 'Bags & Accessories',
    aspectLabel: '1:1 Square',
    imageUrl: '/mockups/mockup_canvas_tote_1795179948145.jpg',
    printArea: { x: 0.32, y: 0.45, w: 0.36, h: 0.34 },
    defaultBlend: 'multiply',
    defaultOpacity: 0.88,
  },
  {
    id: 'ipad-planner',
    name: 'Tablet Digital Planner',
    category: 'Digital Downloads',
    aspectLabel: '4:3 Landscape',
    imageUrl: '/mockups/mockup_ipad_planner_1795179944563.jpg',
    printArea: { x: 0.283, y: 0.289, w: 0.434, h: 0.422 },
    defaultBlend: 'source-over',
    defaultOpacity: 1,
  },
  {
    id: 'candle-jar',
    name: 'Amber Apothecary Candle',
    category: 'Home & Fragrance',
    aspectLabel: '1:1 Square',
    imageUrl: '/mockups/mockup_candle_jar_1795179933100.jpg',
    printArea: { x: 0.33, y: 0.455, w: 0.34, h: 0.245 },
    defaultBlend: 'multiply',
    defaultOpacity: 0.94,
  },
];

export interface ArtworkPlacement {
  scale: number;
  offsetX: number;
  offsetY: number;
  rotation: number;
  skewX?: number;
  skewY?: number;
  opacity: number;
  blendMode: GlobalCompositeOperation;
  glassSheen?: boolean;
  flipScene?: boolean;
}

export function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load image: ${src}`));
    img.src = src;
  });
}

export function generateTypographyArtworkDataUrl(options: {
  headline: string;
  subline: string;
  accentColor: string;
  inkColor: string;
  style: 'minimal' | 'editorial' | 'botanical' | 'planner';
}): string {
  const { headline, subline, accentColor, inkColor, style } = options;
  const safeHead = headline.trim() || 'SLOW MORNINGS';
  const safeSub = subline.trim() || 'EST. 2026 · HANDCRAFTED STUDIO';

  const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  const lines = safeHead.split('\n').slice(0, 3);

  let bodySvg = '';
  if (style === 'planner') {
    bodySvg = `
      <rect x="40" y="40" width="920" height="680" rx="18" fill="#FAF9F6" stroke="#E2E8F0" stroke-width="3"/>
      <text x="90" y="120" font-family="Georgia, serif" font-size="44" font-weight="700" fill="${inkColor}">${esc(lines[0] || 'Daily Focus Planner')}</text>
      <text x="90" y="160" font-family="sans-serif" font-size="18" letter-spacing="3" fill="${accentColor}">${esc(safeSub.toUpperCase())}</text>
      <line x1="90" y1="190" x2="910" y2="190" stroke="#CBD5E1" stroke-width="2"/>
      <rect x="90" y="220" width="380" height="440" rx="12" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="2"/>
      <text x="118" y="264" font-family="sans-serif" font-size="18" font-weight="700" fill="${inkColor}">TOP PRIORITIES</text>
      <line x1="118" y1="312" x2="442" y2="312" stroke="#E2E8F0" stroke-width="2"/>
      <line x1="118" y1="370" x2="442" y2="370" stroke="#E2E8F0" stroke-width="2"/>
      <line x1="118" y1="428" x2="442" y2="428" stroke="#E2E8F0" stroke-width="2"/>
      <line x1="118" y1="486" x2="442" y2="486" stroke="#E2E8F0" stroke-width="2"/>
      <line x1="118" y1="544" x2="442" y2="544" stroke="#E2E8F0" stroke-width="2"/>
      <rect x="500" y="220" width="410" height="205" rx="12" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="2"/>
      <text x="528" y="264" font-family="sans-serif" font-size="18" font-weight="700" fill="${inkColor}">SCHEDULE</text>
      <line x1="528" y1="312" x2="882" y2="312" stroke="#E2E8F0" stroke-width="2"/>
      <line x1="528" y1="365" x2="882" y2="365" stroke="#E2E8F0" stroke-width="2"/>
      <rect x="500" y="455" width="410" height="205" rx="12" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="2"/>
      <text x="528" y="499" font-family="sans-serif" font-size="18" font-weight="700" fill="${inkColor}">NOTES &amp; HABITS</text>
      <circle cx="540" cy="555" r="10" fill="none" stroke="${accentColor}" stroke-width="3"/>
      <circle cx="585" cy="555" r="10" fill="none" stroke="${accentColor}" stroke-width="3"/>
      <circle cx="630" cy="555" r="10" fill="none" stroke="${accentColor}" stroke-width="3"/>
      <circle cx="675" cy="555" r="10" fill="none" stroke="${accentColor}" stroke-width="3"/>
    `;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="760" viewBox="0 0 1000 760">${bodySvg}</svg>`;
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  }

  if (style === 'botanical') {
    bodySvg = `
      <rect x="70" y="70" width="860" height="860" fill="none" stroke="${inkColor}" stroke-width="5"/>
      <rect x="92" y="92" width="816" height="816" fill="none" stroke="${accentColor}" stroke-width="2"/>
      <path d="M500 220 C455 310, 460 400, 500 470 C540 400, 545 310, 500 220 Z" fill="none" stroke="${accentColor}" stroke-width="6"/>
      <path d="M500 245 L500 500" stroke="${accentColor}" stroke-width="5"/>
      <path d="M500 330 C435 315, 395 345, 385 395 C430 400, 470 385, 500 355" fill="none" stroke="${accentColor}" stroke-width="5"/>
      <path d="M500 350 C565 335, 605 365, 615 415 C570 420, 530 405, 500 375" fill="none" stroke="${accentColor}" stroke-width="5"/>
      ${lines
        .map(
          (line, idx) =>
            `<text x="500" y="${615 + idx * 82}" text-anchor="middle" font-family="Georgia, serif" font-size="72" font-weight="700" letter-spacing="4" fill="${inkColor}">${esc(line.toUpperCase())}</text>`
        )
        .join('')}
      <text x="500" y="${675 + (lines.length - 1) * 82}" text-anchor="middle" font-family="sans-serif" font-size="24" letter-spacing="8" fill="${accentColor}">${esc(safeSub.toUpperCase())}</text>
    `;
  } else if (style === 'editorial') {
    bodySvg = `
      <line x1="160" y1="290" x2="840" y2="290" stroke="${accentColor}" stroke-width="4"/>
      ${lines
        .map(
          (line, idx) =>
            `<text x="500" y="${430 + idx * 105}" text-anchor="middle" font-family="Georgia, serif" font-size="88" font-style="italic" font-weight="700" fill="${inkColor}">${esc(line)}</text>`
        )
        .join('')}
      <line x1="280" y1="${485 + (lines.length - 1) * 105}" x2="720" y2="${485 + (lines.length - 1) * 105}" stroke="${inkColor}" stroke-width="2"/>
      <text x="500" y="${545 + (lines.length - 1) * 105}" text-anchor="middle" font-family="sans-serif" font-size="24" font-weight="600" letter-spacing="9" fill="${accentColor}">${esc(safeSub.toUpperCase())}</text>
    `;
  } else {
    bodySvg = `
      ${lines
        .map(
          (line, idx) =>
            `<text x="500" y="${440 + idx * 96}" text-anchor="middle" font-family="system-ui, sans-serif" font-size="82" font-weight="800" letter-spacing="6" fill="${inkColor}">${esc(line.toUpperCase())}</text>`
        )
        .join('')}
      <rect x="420" y="${485 + (lines.length - 1) * 96}" width="160" height="5" fill="${accentColor}"/>
      <text x="500" y="${550 + (lines.length - 1) * 96}" text-anchor="middle" font-family="system-ui, sans-serif" font-size="24" font-weight="500" letter-spacing="8" fill="${inkColor}" opacity="0.8">${esc(safeSub.toUpperCase())}</text>
    `;
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="1000" viewBox="0 0 1000 1000">${bodySvg}</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function drawSoftDaylightOverlay(ctx: CanvasRenderingContext2D, W: number, H: number) {
  ctx.save();
  // Warm studio daylight from top-left + subtle shadow falloff at bottom-right
  const light = ctx.createLinearGradient(0, 0, W, H);
  light.addColorStop(0, 'rgba(255, 252, 244, 0.24)');
  light.addColorStop(0.55, 'rgba(255, 255, 255, 0)');
  light.addColorStop(1, 'rgba(28, 22, 16, 0.14)');
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, W, H);

  // Subtle diagonal window shadow shaft
  ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.beginPath();
  ctx.moveTo(W * 0.08, 0);
  ctx.lineTo(W * 0.42, 0);
  ctx.lineTo(W * 0.18, H);
  ctx.lineTo(0, H);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawGalleryFrame(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  frameColor: string,
  frameThickness: number,
  matPadding: number,
  fillPaper = '#FFFFFF'
) {
  ctx.save();
  ctx.shadowColor = 'rgba(15, 23, 42, 0.24)';
  ctx.shadowBlur = frameThickness * 1.9;
  ctx.shadowOffsetX = frameThickness * 0.45;
  ctx.shadowOffsetY = frameThickness * 0.75;
  ctx.fillStyle = frameColor;
  ctx.fillRect(x - frameThickness, y - frameThickness, w + frameThickness * 2, h + frameThickness * 2);
  ctx.restore();

  // Inner matboard
  ctx.fillStyle = '#F7F5F0';
  ctx.fillRect(x, y, w, h);

  // Inner beveled paper area
  const px = x + matPadding;
  const py = y + matPadding;
  const pw = w - matPadding * 2;
  const ph = h - matPadding * 2;
  ctx.fillStyle = fillPaper;
  ctx.fillRect(px, py, pw, ph);
  ctx.strokeStyle = 'rgba(0,0,0,0.08)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(px, py, pw, ph);
}

/**
 * Offline HTML5+JSON Studio Backdrop Engine (0.2s, 0 internet, 0 API, unlimited HD renders)
 */
export function renderOfflineTemplateBackdrop(
  ctx: CanvasRenderingContext2D,
  template: MockupTemplate,
  W: number,
  H: number
) {
  const s = template.offlineStyle;
  const p = template.placement;

  // Base wall / surface gradient
  const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
  bgGrad.addColorStop(0, s.wallTop);
  bgGrad.addColorStop(1, s.wallBottom);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  const bx = p.x * W;
  const by = p.y * H;
  const bw = p.w * W;
  const bh = p.h * H;
  const bt = s.backdropType;

  // Subtle wood / linen texture lines for flat-lays and wooden tables
  if (
    bt === 'sticker_flatlay' ||
    bt === 'tshirt_folded' ||
    bt === 'cap_wood' ||
    bt === 'wedding_flatlay' ||
    bt === 'necklace_card'
  ) {
    ctx.save();
    ctx.strokeStyle = 'rgba(100, 72, 46, 0.06)';
    ctx.lineWidth = Math.max(1, W * 0.002);
    for (let i = 0; i < 18; i++) {
      const yPos = (H / 18) * i;
      ctx.beginPath();
      ctx.moveTo(0, yPos);
      ctx.lineTo(W, yPos + (i % 2 === 0 ? 4 : -4));
      ctx.stroke();
    }
    ctx.restore();
  }

  switch (bt) {
    case 'wall_frame_sofa':
    case 'wall_frame_bed':
    case 'wall_frame_nursery':
    case 'console_frame':
    case 'kitchen_frame':
    case 'desk_leaning_frame':
    case 'closeup_frame': {
      // Furniture / shelf / console base at lower portion
      if (bt === 'wall_frame_sofa') {
        ctx.fillStyle = s.surfaceColor;
        drawRoundedRect(ctx, W * 0.06, H * 0.72, W * 0.88, H * 0.28, W * 0.04);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.14)';
        drawRoundedRect(ctx, W * 0.14, H * 0.67, W * 0.22, H * 0.18, W * 0.03);
        ctx.fill();
        drawRoundedRect(ctx, W * 0.64, H * 0.67, W * 0.22, H * 0.18, W * 0.03);
        ctx.fill();
      } else if (bt === 'wall_frame_bed') {
        ctx.fillStyle = s.surfaceColor;
        drawRoundedRect(ctx, W * 0.1, H * 0.66, W * 0.8, H * 0.34, W * 0.025);
        ctx.fill();
        ctx.fillStyle = '#FAF8F5';
        drawRoundedRect(ctx, W * 0.18, H * 0.72, W * 0.28, H * 0.15, W * 0.03);
        ctx.fill();
        drawRoundedRect(ctx, W * 0.54, H * 0.72, W * 0.28, H * 0.15, W * 0.03);
        ctx.fill();
      } else if (bt === 'wall_frame_nursery') {
        ctx.fillStyle = s.surfaceColor;
        ctx.fillRect(0, H * 0.76, W, H * 0.24);
        // Pastel bunting accent dots
        ctx.fillStyle = s.accentColor;
        ctx.globalAlpha = 0.45;
        ctx.beginPath();
        ctx.arc(W * 0.17, H * 0.72, W * 0.055, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      } else if (bt === 'console_frame' || bt === 'desk_leaning_frame' || bt === 'kitchen_frame') {
        const tableY = bt === 'desk_leaning_frame' ? H * 0.69 : H * 0.71;
        ctx.fillStyle = s.surfaceColor;
        ctx.fillRect(0, tableY, W, H - tableY);
        ctx.fillStyle = 'rgba(0,0,0,0.08)';
        ctx.fillRect(0, tableY, W, H * 0.012);
        // Minimalist ceramic vase / plant prop on right
        ctx.fillStyle = s.accentColor;
        drawRoundedRect(ctx, W * 0.77, tableY - H * 0.13, W * 0.08, H * 0.13, W * 0.03);
        ctx.fill();
      }

      const frameW = Math.max(10, W * (bt === 'closeup_frame' ? 0.026 : 0.018));
      const matPad = Math.max(8, W * 0.018);
      drawGalleryFrame(ctx, bx - matPad, by - matPad, bw + matPad * 2, bh + matPad * 2, s.frameColor, frameW, matPad);

      if (bt === 'closeup_frame') {
        // Soft botanical leaf shadow across corner
        ctx.save();
        ctx.fillStyle = 'rgba(30, 35, 25, 0.07)';
        ctx.beginPath();
        ctx.ellipse(W * 0.15, H * 0.28, W * 0.22, H * 0.08, 0.55, 0, Math.PI * 2);
        ctx.ellipse(W * 0.12, H * 0.46, W * 0.19, H * 0.06, 0.35, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      break;
    }

    case 'gallery_wall_3': {
      ctx.fillStyle = s.surfaceColor;
      ctx.fillRect(0, H * 0.78, W, H * 0.22);
      const frameW = Math.max(8, W * 0.014);
      const matPad = Math.max(6, W * 0.014);
      const gap = W * 0.045;
      // Left companion frame
      drawGalleryFrame(ctx, bx - bw - gap - matPad, by - matPad, bw + matPad * 2, bh + matPad * 2, s.frameColor, frameW, matPad, '#EFECE6');
      // Right companion frame
      drawGalleryFrame(ctx, bx + bw + gap - matPad, by - matPad, bw + matPad * 2, bh + matPad * 2, s.frameColor, frameW, matPad, '#EFECE6');
      // Center hero blank frame
      drawGalleryFrame(ctx, bx - matPad, by - matPad, bw + matPad * 2, bh + matPad * 2, s.frameColor, frameW, matPad, '#FFFFFF');
      break;
    }

    case 'poster_hanger': {
      // Wooden magnetic poster hanger + cord
      ctx.strokeStyle = s.accentColor;
      ctx.lineWidth = Math.max(2, W * 0.004);
      ctx.beginPath();
      ctx.moveTo(bx + bw * 0.14, by);
      ctx.lineTo(bx + bw * 0.5, by - H * 0.075);
      ctx.lineTo(bx + bw * 0.86, by);
      ctx.stroke();

      ctx.save();
      ctx.shadowColor = 'rgba(15, 23, 42, 0.18)';
      ctx.shadowBlur = W * 0.03;
      ctx.shadowOffsetY = W * 0.015;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(bx, by, bw, bh);
      ctx.restore();

      // Top & bottom wooden rail bars
      ctx.fillStyle = s.frameColor;
      drawRoundedRect(ctx, bx - W * 0.018, by - H * 0.018, bw + W * 0.036, H * 0.028, 4);
      ctx.fill();
      drawRoundedRect(ctx, bx - W * 0.018, by + bh - H * 0.01, bw + W * 0.036, H * 0.028, 4);
      ctx.fill();
      break;
    }

    case 'canvas_wall': {
      ctx.fillStyle = s.surfaceColor;
      ctx.fillRect(0, H * 0.8, W, H * 0.2);
      ctx.save();
      ctx.shadowColor = 'rgba(15, 23, 42, 0.26)';
      ctx.shadowBlur = W * 0.04;
      ctx.shadowOffsetX = W * 0.014;
      ctx.shadowOffsetY = W * 0.022;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(bx, by, bw, bh);
      ctx.restore();
      // Subtle stretched canvas side bevel
      ctx.fillStyle = s.frameColor;
      ctx.fillRect(bx + bw, by + 4, W * 0.012, bh - 4);
      break;
    }

    case 'tablet_desk':
    case 'phone_hand':
    case 'laptop_desk': {
      if (bt === 'laptop_desk') {
        ctx.fillStyle = s.surfaceColor;
        ctx.fillRect(0, H * 0.68, W, H * 0.32);
      } else if (bt === 'tablet_desk') {
        ctx.fillStyle = s.surfaceColor;
        ctx.fillRect(0, 0, W, H);
      }

      const bezel = Math.max(12, W * (bt === 'phone_hand' ? 0.02 : 0.024));
      ctx.save();
      ctx.shadowColor = 'rgba(15, 23, 42, 0.28)';
      ctx.shadowBlur = W * 0.045;
      ctx.shadowOffsetY = W * 0.02;
      ctx.fillStyle = s.frameColor;
      drawRoundedRect(ctx, bx - bezel, by - bezel, bw + bezel * 2, bh + bezel * 2, bt === 'phone_hand' ? W * 0.045 : W * 0.025);
      ctx.fill();
      ctx.restore();

      ctx.fillStyle = '#FFFFFF';
      drawRoundedRect(ctx, bx, by, bw, bh, bt === 'phone_hand' ? W * 0.028 : W * 0.008);
      ctx.fill();

      if (bt === 'laptop_desk') {
        // Metallic keyboard base
        ctx.fillStyle = '#CBD5E1';
        drawRoundedRect(ctx, bx - W * 0.09, by + bh + bezel, bw + W * 0.18, H * 0.045, 8);
        ctx.fill();
      }
      break;
    }

    case 'open_planner':
    case 'wedding_flatlay':
    case 'shelf_card':
    case 'sticker_flatlay':
    case 'clipboard_sheet':
    case 'notebook_bookmark':
    case 'card_envelope': {
      if (bt === 'shelf_card') {
        ctx.fillStyle = s.surfaceColor;
        ctx.fillRect(0, H * 0.74, W, H * 0.055);
      }
      if (bt === 'clipboard_sheet') {
        ctx.save();
        ctx.shadowColor = 'rgba(0,0,0,0.22)';
        ctx.shadowBlur = W * 0.03;
        ctx.fillStyle = s.surfaceColor;
        drawRoundedRect(ctx, bx - W * 0.04, by - H * 0.07, bw + W * 0.08, bh + H * 0.11, W * 0.025);
        ctx.fill();
        ctx.restore();
        // Metallic clipboard clip
        ctx.fillStyle = '#94A3B8';
        drawRoundedRect(ctx, bx + bw * 0.3, by - H * 0.09, bw * 0.4, H * 0.06, 8);
        ctx.fill();
      }
      if (bt === 'card_envelope') {
        // Kraft envelope behind card
        ctx.fillStyle = s.accentColor;
        drawRoundedRect(ctx, bx + bw * 0.25, by - H * 0.05, bw * 0.9, bh * 0.94, 6);
        ctx.fill();
      }
      ctx.save();
      ctx.shadowColor = 'rgba(15, 23, 42, 0.2)';
      ctx.shadowBlur = W * 0.03;
      ctx.shadowOffsetX = W * 0.008;
      ctx.shadowOffsetY = W * 0.016;
      ctx.fillStyle = s.frameColor;
      drawRoundedRect(ctx, bx, by, bw, bh, 6);
      ctx.fill();
      ctx.restore();

      if (bt === 'open_planner') {
        // Center spiral / spine line
        ctx.strokeStyle = 'rgba(0,0,0,0.12)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(bx + bw / 2, by);
        ctx.lineTo(bx + bw / 2, by + bh);
        ctx.stroke();
      }
      if (bt === 'notebook_bookmark') {
        ctx.fillStyle = s.accentColor;
        drawRoundedRect(ctx, bx + bw + W * 0.05, by + bh * 0.12, W * 0.1, bh * 0.72, 6);
        ctx.fill();
      }
      break;
    }

    case 'whats_included_bg': {
      // Soft aesthetic Etsy "What You Get" card layout
      ctx.save();
      ctx.shadowColor = 'rgba(15, 23, 42, 0.08)';
      ctx.shadowBlur = W * 0.04;
      ctx.fillStyle = '#FFFFFF';
      drawRoundedRect(ctx, W * 0.07, H * 0.07, W * 0.86, H * 0.86, W * 0.03);
      ctx.fill();
      ctx.strokeStyle = s.frameColor;
      ctx.lineWidth = Math.max(2, W * 0.003);
      ctx.stroke();
      ctx.restore();
      break;
    }

    case 'tshirt_folded':
    case 'tshirt_hanger':
    case 'hoodie_flatlay': {
      ctx.save();
      ctx.shadowColor = 'rgba(15, 23, 42, 0.2)';
      ctx.shadowBlur = W * 0.035;
      ctx.shadowOffsetY = W * 0.016;
      ctx.fillStyle = s.surfaceColor;

      if (bt === 'tshirt_folded') {
        drawRoundedRect(ctx, W * 0.18, H * 0.13, W * 0.64, H * 0.74, W * 0.035);
        ctx.fill();
        // Collar detail
        ctx.fillStyle = s.frameColor;
        ctx.beginPath();
        ctx.arc(W * 0.5, H * 0.13, W * 0.1, 0, Math.PI);
        ctx.fill();
      } else {
        // Hanging tee / hoodie silhouette
        if (bt === 'tshirt_hanger') {
          ctx.strokeStyle = s.frameColor;
          ctx.lineWidth = Math.max(5, W * 0.01);
          ctx.beginPath();
          ctx.moveTo(W * 0.3, H * 0.17);
          ctx.lineTo(W * 0.5, H * 0.1);
          ctx.lineTo(W * 0.7, H * 0.17);
          ctx.stroke();
        }
        ctx.beginPath();
        ctx.moveTo(W * 0.34, H * 0.16);
        ctx.lineTo(W * 0.12, H * 0.33);
        ctx.lineTo(W * 0.22, H * 0.48);
        ctx.lineTo(W * 0.28, H * 0.42);
        ctx.lineTo(W * 0.26, H * 0.86);
        ctx.lineTo(W * 0.74, H * 0.86);
        ctx.lineTo(W * 0.72, H * 0.42);
        ctx.lineTo(W * 0.78, H * 0.48);
        ctx.lineTo(W * 0.88, H * 0.33);
        ctx.lineTo(W * 0.66, H * 0.16);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
      break;
    }

    case 'mug_counter':
    case 'mug_desk':
    case 'tumbler_outdoor':
    case 'candle_label': {
      ctx.fillStyle = s.surfaceColor;
      ctx.fillRect(0, H * 0.74, W, H * 0.26);
      ctx.save();
      ctx.shadowColor = 'rgba(15, 23, 42, 0.22)';
      ctx.shadowBlur = W * 0.035;
      ctx.shadowOffsetY = W * 0.02;

      if (bt === 'mug_counter' || bt === 'mug_desk') {
        // Ceramic mug handle
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = W * 0.036;
        ctx.beginPath();
        ctx.arc(W * 0.68, H * 0.54, W * 0.085, -Math.PI * 0.45, Math.PI * 0.45);
        ctx.stroke();
        // Mug cylinder
        const mugGrad = ctx.createLinearGradient(W * 0.3, 0, W * 0.68, 0);
        mugGrad.addColorStop(0, '#ECEAE6');
        mugGrad.addColorStop(0.35, '#FFFFFF');
        mugGrad.addColorStop(1, '#E2DED8');
        ctx.fillStyle = mugGrad;
        drawRoundedRect(ctx, W * 0.3, H * 0.3, W * 0.37, H * 0.47, W * 0.03);
        ctx.fill();
      } else if (bt === 'tumbler_outdoor') {
        ctx.fillStyle = '#FFFFFF';
        drawRoundedRect(ctx, W * 0.37, H * 0.2, W * 0.26, H * 0.58, W * 0.025);
        ctx.fill();
        ctx.fillStyle = '#94A3B8';
        drawRoundedRect(ctx, W * 0.37, H * 0.17, W * 0.26, H * 0.045, 6);
        ctx.fill();
      } else {
        // Amber candle jar + label
        ctx.fillStyle = '#292524';
        drawRoundedRect(ctx, W * 0.3, H * 0.24, W * 0.4, H * 0.06, 8);
        ctx.fill();
        ctx.fillStyle = s.frameColor;
        drawRoundedRect(ctx, W * 0.28, H * 0.3, W * 0.44, H * 0.48, W * 0.03);
        ctx.fill();
        ctx.fillStyle = s.accentColor;
        ctx.fillRect(bx, by, bw, bh);
      }
      ctx.restore();
      break;
    }

    case 'tote_chair':
    case 'pillow_sofa':
    case 'phone_case_marble':
    case 'laptop_sticker':
    case 'cap_wood':
    case 'necklace_card':
    case 'wooden_sign':
    default: {
      if (bt === 'tote_chair') {
        ctx.strokeStyle = s.accentColor;
        ctx.lineWidth = W * 0.024;
        ctx.beginPath();
        ctx.arc(W * 0.5, H * 0.34, W * 0.13, Math.PI, 0);
        ctx.stroke();
      }
      ctx.save();
      ctx.shadowColor = 'rgba(15, 23, 42, 0.22)';
      ctx.shadowBlur = W * 0.035;
      ctx.shadowOffsetY = W * 0.018;
      ctx.fillStyle = bt === 'wooden_sign' ? s.frameColor : s.surfaceColor;
      const padX = bt === 'phone_case_marble' ? W * 0.015 : W * 0.07;
      const padY = bt === 'phone_case_marble' ? H * 0.015 : H * 0.07;
      drawRoundedRect(ctx, bx - padX, by - padY, bw + padX * 2, bh + padY * 2, bt === 'phone_case_marble' ? W * 0.05 : W * 0.03);
      ctx.fill();
      ctx.restore();

      if (bt === 'wooden_sign') {
        ctx.fillStyle = s.accentColor;
        ctx.fillRect(bx, by, bw, bh);
      } else if (bt === 'necklace_card') {
        ctx.fillStyle = s.frameColor;
        drawRoundedRect(ctx, bx, by, bw, bh, 8);
        ctx.fill();
        // Delicate gold chain arc
        ctx.strokeStyle = s.accentColor;
        ctx.lineWidth = Math.max(2, W * 0.004);
        ctx.beginPath();
        ctx.arc(bx + bw * 0.5, by + bh * 0.18, bw * 0.22, 0.15 * Math.PI, 0.85 * Math.PI);
        ctx.stroke();
      }
      break;
    }
  }

  drawSoftDaylightOverlay(ctx, W, H);
}

function drawArtworkInBox(
  ctx: CanvasRenderingContext2D,
  artImg: HTMLImageElement,
  boxX: number,
  boxY: number,
  boxW: number,
  boxH: number,
  placement: ArtworkPlacement,
  clipToBox: boolean
) {
  const artAspect = artImg.naturalWidth / Math.max(1, artImg.naturalHeight);
  const boxAspect = boxW / Math.max(1, boxH);

  let drawW = boxW;
  let drawH = boxH;
  if (artAspect > boxAspect) {
    drawW = boxW;
    drawH = boxW / artAspect;
  } else {
    drawH = boxH;
    drawW = boxH * artAspect;
  }

  drawW *= placement.scale;
  drawH *= placement.scale;

  const centerX = boxX + boxW / 2 + placement.offsetX * boxW * 0.5;
  const centerY = boxY + boxH / 2 + placement.offsetY * boxH * 0.5;

  const skewXRad = ((placement.skewX || 0) * Math.PI) / 180;
  const skewYRad = ((placement.skewY || 0) * Math.PI) / 180;

  ctx.save();
  if (clipToBox) {
    ctx.beginPath();
    ctx.rect(boxX, boxY, boxW, boxH);
    ctx.clip();
  }

  ctx.translate(centerX, centerY);
  if (skewXRad !== 0 || skewYRad !== 0) {
    ctx.transform(1, Math.tan(skewYRad), Math.tan(skewXRad), 1, 0, 0);
  }
  ctx.rotate((placement.rotation * Math.PI) / 180);
  ctx.globalAlpha = placement.opacity;
  ctx.globalCompositeOperation = placement.blendMode;
  ctx.drawImage(artImg, -drawW / 2, -drawH / 2, drawW, drawH);
  ctx.restore();

  // Clean subtle glass reflection sheen for frames & screens
  if (placement.glassSheen) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(boxX, boxY, boxW, boxH);
    ctx.clip();
    const sheen = ctx.createLinearGradient(boxX, boxY, boxX + boxW, boxY + boxH);
    sheen.addColorStop(0, 'rgba(255, 255, 255, 0.16)');
    sheen.addColorStop(0.28, 'rgba(255, 255, 255, 0.04)');
    sheen.addColorStop(0.45, 'rgba(255, 255, 255, 0.18)');
    sheen.addColorStop(0.54, 'rgba(255, 255, 255, 0)');
    sheen.addColorStop(1, 'rgba(255, 255, 255, 0.06)');
    ctx.fillStyle = sheen;
    ctx.fillRect(boxX, boxY, boxW, boxH);
    ctx.restore();
  }
}

export async function compositeMockupToCanvas(
  canvas: HTMLCanvasElement,
  scene: MockupScene,
  artworkSrc: string | null,
  placement: ArtworkPlacement,
  outputSize = 1400
): Promise<void> {
  const baseImg = await loadImageElement(scene.imageUrl);
  const aspect = baseImg.naturalWidth / baseImg.naturalHeight;
  canvas.width = outputSize;
  canvas.height = Math.round(outputSize / aspect);

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.save();
  if (placement.flipScene) {
    ctx.translate(canvas.width, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(baseImg, 0, 0, canvas.width, canvas.height);
  ctx.restore();

  if (!artworkSrc) return;

  const artImg = await loadImageElement(artworkSrc);
  const boxX = (placement.flipScene ? 1 - scene.printArea.x - scene.printArea.w : scene.printArea.x) * canvas.width;
  const boxY = scene.printArea.y * canvas.height;
  const boxW = scene.printArea.w * canvas.width;
  const boxH = scene.printArea.h * canvas.height;

  const clipToBox = scene.id === 'framed-wall-art' || scene.id === 'ipad-planner' || scene.id === 'candle-jar';
  drawArtworkInBox(ctx, artImg, boxX, boxY, boxW, boxH, placement, clipToBox);
}

export async function compositeTemplateToCanvas(
  canvas: HTMLCanvasElement,
  template: MockupTemplate,
  artworkSrc: string | null,
  placement: MockupTemplatePlacement,
  options?: {
    outputSize?: number;
    preferOffline?: boolean;
    showGuide?: boolean;
  }
): Promise<void> {
  const outputSize = options?.outputSize ?? 1200;
  const preferOffline = Boolean(options?.preferOffline);
  const showGuide = Boolean(options?.showGuide);

  let loadedAiImg: HTMLImageElement | null = null;
  if (!preferOffline && template.aiSceneUrl) {
    try {
      loadedAiImg = await loadImageElement(template.aiSceneUrl);
    } catch {
      loadedAiImg = null;
    }
  }

  if (loadedAiImg) {
    const aspect = loadedAiImg.naturalWidth / Math.max(1, loadedAiImg.naturalHeight);
    canvas.width = outputSize;
    canvas.height = Math.round(outputSize / aspect);
  } else {
    canvas.width = outputSize;
    canvas.height = outputSize;
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Draw backdrop (flipped horizontally if user toggled Flip Scene)
  ctx.save();
  if (placement.flipScene) {
    ctx.translate(canvas.width, 0);
    ctx.scale(-1, 1);
  }
  if (loadedAiImg) {
    ctx.drawImage(loadedAiImg, 0, 0, canvas.width, canvas.height);
  } else {
    renderOfflineTemplateBackdrop(ctx, template, canvas.width, canvas.height);
  }
  ctx.restore();

  const boxX = (placement.flipScene ? 1 - placement.x - placement.w : placement.x) * canvas.width;
  const boxY = placement.y * canvas.height;
  const boxW = placement.w * canvas.width;
  const boxH = placement.h * canvas.height;

  if (artworkSrc) {
    try {
      const artImg = await loadImageElement(artworkSrc);
      const clipToBox = template.surfaceKind === 'glass_frame' || template.surfaceKind === 'screen';
      drawArtworkInBox(ctx, artImg, boxX, boxY, boxW, boxH, placement, clipToBox);
    } catch {
      // Ignore transient artwork decode error
    }
  }

  // Optional subtle placement area dashed guide (preview only, never exported)
  if (showGuide) {
    ctx.save();
    ctx.strokeStyle = 'rgba(234, 88, 12, 0.72)';
    ctx.lineWidth = Math.max(2, canvas.width * 0.0022);
    ctx.setLineDash([10, 8]);
    ctx.strokeRect(boxX, boxY, boxW, boxH);
    ctx.setLineDash([]);
    // Corner anchor dots
    const dotR = Math.max(5, canvas.width * 0.006);
    ctx.fillStyle = '#EA580C';
    for (const [cx, cy] of [
      [boxX, boxY],
      [boxX + boxW, boxY],
      [boxX, boxY + boxH],
      [boxX + boxW, boxY + boxH],
    ]) {
      ctx.beginPath();
      ctx.arc(cx, cy, dotR, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}
