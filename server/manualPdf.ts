import fs from 'fs';
import path from 'path';
import PDFDocument, { registerStdFonts } from 'pdfkit';
import Helvetica from 'pdfkit/standard-fonts/Helvetica';
import HelveticaBold from 'pdfkit/standard-fonts/HelveticaBold';

registerStdFonts(Helvetica, HelveticaBold);

interface GalleryItem {
  code: string;
  name: string;
  subtitle: string;
  subgroup: string;
  kind: 'photo' | 'vector';
  photoFile?: string;
  shape:
    | 'frame'
    | 'gallery3'
    | 'poster'
    | 'canvas'
    | 'planner'
    | 'tablet'
    | 'phone'
    | 'laptop'
    | 'card'
    | 'sticker'
    | 'clipboard'
    | 'notebook'
    | 'graphic'
    | 'tshirt'
    | 'hoodie'
    | 'mug'
    | 'tote'
    | 'pillow'
    | 'tumbler'
    | 'cap'
    | 'jewelry'
    | 'candle'
    | 'woodsign';
  wallHex: string;
  surfaceHex: string;
  accentHex: string;
}

const DIGITAL_GALLERY: GalleryItem[] = [
  { code: 'T-01', name: 'Living Room Sofa Frame', subtitle: 'Wall Art · Framed Print', subgroup: 'Digital Wall Art & Framed Prints', kind: 'vector', shape: 'frame', wallHex: '#F5F2EC', surfaceHex: '#C5B8A5', accentHex: '#18181B' },
  { code: 'T-02', name: 'Bedroom Above Bed', subtitle: 'Wall Art · White Frame', subgroup: 'Digital Wall Art & Framed Prints', kind: 'vector', shape: 'frame', wallHex: '#F8F6F2', surfaceHex: '#D6CEC2', accentHex: '#64748B' },
  { code: 'T-03', name: 'Nursery Wall', subtitle: 'Wall Art · Wood Frame', subgroup: 'Digital Wall Art & Framed Prints', kind: 'vector', shape: 'frame', wallHex: '#F6EFEA', surfaceHex: '#E4D2C1', accentHex: '#C79E73' },
  { code: 'T-04', name: 'Gallery Wall Set', subtitle: 'Wall Art · 3-Frame Set', subgroup: 'Digital Wall Art & Framed Prints', kind: 'vector', shape: 'gallery3', wallHex: '#F3F1ED', surfaceHex: '#D2C8BA', accentHex: '#262626' },
  { code: 'T-05', name: 'Office Desk Leaning Frame', subtitle: 'Wall Art · Desk Frame', subgroup: 'Digital Wall Art & Framed Prints', kind: 'vector', shape: 'frame', wallHex: '#F4F3EF', surfaceHex: '#B89470', accentHex: '#292524' },
  { code: 'T-06', name: 'Entryway Console', subtitle: 'Wall Art · Console Frame', subgroup: 'Digital Wall Art & Framed Prints', kind: 'vector', shape: 'frame', wallHex: '#F7F4EE', surfaceHex: '#9D7B5A', accentHex: '#8B6542' },
  { code: 'T-07', name: 'Kitchen Wall Small Frame', subtitle: 'Wall Art · Kitchen Print', subgroup: 'Digital Wall Art & Framed Prints', kind: 'vector', shape: 'frame', wallHex: '#FAF9F6', surfaceHex: '#C9A984', accentHex: '#6D7F6E' },
  { code: 'T-08', name: 'Close-Up Frame', subtitle: 'Wall Art · Texture Detail', subgroup: 'Digital Wall Art & Framed Prints', kind: 'vector', shape: 'frame', wallHex: '#F2EDE4', surfaceHex: '#DDD3C4', accentHex: '#231F20' },
  { code: 'T-09', name: 'Poster With Clips', subtitle: 'Wall Art · Wooden Hanger', subgroup: 'Digital Wall Art & Framed Prints', kind: 'vector', shape: 'poster', wallHex: '#F6F4EF', surfaceHex: '#FFFFFF', accentHex: '#B68A5D' },
  { code: 'T-10', name: 'Canvas Print', subtitle: 'Wall Art · Stretched Canvas', subgroup: 'Digital Wall Art & Framed Prints', kind: 'vector', shape: 'canvas', wallHex: '#F8F7F4', surfaceHex: '#D6CCBE', accentHex: '#9C8B7A' },
  { code: 'CS-01', name: 'Oak Framed Wall Print', subtitle: 'Classic Studio · Wall Art', subgroup: 'Digital Wall Art & Framed Prints', kind: 'photo', photoFile: 'mockup_framed_art_1795179932940.jpg', shape: 'frame', wallHex: '#F3EFE8', surfaceHex: '#D8C7B0', accentHex: '#8C6239' },
  { code: 'T-11', name: 'Planner On Desk', subtitle: 'Digital · Printable Planner', subgroup: 'Digital Planners & Printables', kind: 'vector', shape: 'planner', wallHex: '#EFECE6', surfaceHex: '#D7C4AE', accentHex: '#6F4E37' },
  { code: 'T-12', name: 'Tablet Planner', subtitle: 'Digital · iPad / Tablet', subgroup: 'Digital Planners & Printables', kind: 'vector', shape: 'tablet', wallHex: '#F3F1ED', surfaceHex: '#D5C3AF', accentHex: '#1E293B' },
  { code: 'T-18', name: 'Worksheet On Clipboard', subtitle: 'Digital · PDF Worksheet', subgroup: 'Digital Planners & Printables', kind: 'vector', shape: 'clipboard', wallHex: '#F3EFEA', surfaceHex: '#9E744F', accentHex: '#475569' },
  { code: 'T-19', name: 'Notebook And Bookmark', subtitle: 'Digital · Cover + Mark', subgroup: 'Digital Planners & Printables', kind: 'vector', shape: 'notebook', wallHex: '#F1EDE7', surfaceHex: '#D6C4AE', accentHex: '#B45309' },
  { code: 'T-20', name: "What's Included Graphic", subtitle: 'Digital · Info Background', subgroup: 'Digital Planners & Printables', kind: 'vector', shape: 'graphic', wallHex: '#FBF7F2', surfaceHex: '#E6D6C3', accentHex: '#06B6D4' },
  { code: 'CS-02', name: 'Tablet Digital Planner', subtitle: 'Classic Studio · Digital', subgroup: 'Digital Planners & Printables', kind: 'photo', photoFile: 'mockup_ipad_planner_1795179944563.jpg', shape: 'tablet', wallHex: '#EEF2F6', surfaceHex: '#CBD5E1', accentHex: '#1E293B' },
  { code: 'T-13', name: 'Phone Wallpaper', subtitle: 'Digital · Smartphone', subgroup: 'Phone, Laptop, Cards & Stickers', kind: 'vector', shape: 'phone', wallHex: '#EFEBE5', surfaceHex: '#E4C2A8', accentHex: '#111827' },
  { code: 'T-14', name: 'Laptop Template', subtitle: 'Digital · Sheet / Web UI', subgroup: 'Phone, Laptop, Cards & Stickers', kind: 'vector', shape: 'laptop', wallHex: '#F4F4F5', surfaceHex: '#D6C6B4', accentHex: '#18181B' },
  { code: 'T-15', name: 'Wedding Invitation', subtitle: 'Digital · Wedding Suite', subgroup: 'Phone, Laptop, Cards & Stickers', kind: 'vector', shape: 'card', wallHex: '#F5EFE7', surfaceHex: '#EFE7DC', accentHex: '#B58D6E' },
  { code: 'T-16', name: 'Greeting Card On Shelf', subtitle: 'Digital · Folded Card', subgroup: 'Phone, Laptop, Cards & Stickers', kind: 'vector', shape: 'card', wallHex: '#F6F3EE', surfaceHex: '#C5A27B', accentHex: '#9E7B56' },
  { code: 'T-17', name: 'Sticker Sheet Flat Lay', subtitle: 'Digital · Printable Stickers', subgroup: 'Phone, Laptop, Cards & Stickers', kind: 'vector', shape: 'sticker', wallHex: '#DFC7AB', surfaceHex: '#C29B74', accentHex: '#EA580C' },
];

const PHYSICAL_GALLERY: GalleryItem[] = [
  { code: 'T-21', name: 'T-Shirt Folded', subtitle: 'Physical · Folded Tee', subgroup: 'T-Shirts & Apparel', kind: 'vector', shape: 'tshirt', wallHex: '#DEC5A7', surfaceHex: '#F8F8F7', accentHex: '#A67E56' },
  { code: 'T-22', name: 'T-Shirt On Hanger', subtitle: 'Physical · Hanging Tee', subgroup: 'T-Shirts & Apparel', kind: 'vector', shape: 'tshirt', wallHex: '#F5F3EF', surfaceHex: '#FAF9F6', accentHex: '#A97C50' },
  { code: 'T-23', name: 'Hoodie Flat Lay', subtitle: 'Physical · Sweatshirt', subgroup: 'T-Shirts & Apparel', kind: 'vector', shape: 'hoodie', wallHex: '#ECE9E4', surfaceHex: '#F5F4F1', accentHex: '#64748B' },
  { code: 'T-31', name: 'Embroidered Cap', subtitle: 'Physical · Wood Surface', subgroup: 'T-Shirts & Apparel', kind: 'vector', shape: 'cap', wallHex: '#E5D3BE', surfaceHex: '#F4F1EA', accentHex: '#9A7452' },
  { code: 'CS-03', name: 'Heavyweight Cotton Tee', subtitle: 'Classic Studio · Apparel', subgroup: 'T-Shirts & Apparel', kind: 'photo', photoFile: 'mockup_tshirt_flatlay_1795179933237.jpg', shape: 'tshirt', wallHex: '#EDE7DE', surfaceHex: '#FFFFFF', accentHex: '#334155' },
  { code: 'T-24', name: 'Mug On Kitchen Counter', subtitle: 'Physical · 11oz Ceramic', subgroup: 'Mugs & Drinkware', kind: 'vector', shape: 'mug', wallHex: '#F6F4F0', surfaceHex: '#CFC6BA', accentHex: '#78716C' },
  { code: 'T-25', name: 'Mug Desk Lifestyle', subtitle: 'Physical · Desk Coffee Mug', subgroup: 'Mugs & Drinkware', kind: 'vector', shape: 'mug', wallHex: '#F4F4F5', surfaceHex: '#D4B99B', accentHex: '#475569' },
  { code: 'T-28', name: '20oz Skinny Tumbler', subtitle: 'Physical · Outdoor Scene', subgroup: 'Mugs & Drinkware', kind: 'vector', shape: 'tumbler', wallHex: '#E7F0EB', surfaceHex: '#B89572', accentHex: '#475569' },
  { code: 'CS-04', name: 'Matte Ceramic Mug 11oz', subtitle: 'Classic Studio · Drinkware', subgroup: 'Mugs & Drinkware', kind: 'photo', photoFile: 'mockup_ceramic_mug_1795179930531.jpg', shape: 'mug', wallHex: '#F5F1EB', surfaceHex: '#FFFFFF', accentHex: '#78716C' },
  { code: 'T-26', name: 'Tote Bag On Chair', subtitle: 'Physical · Canvas Tote', subgroup: 'Tote Bags & Candles', kind: 'vector', shape: 'tote', wallHex: '#F5F2EC', surfaceHex: '#EFE7DA', accentHex: '#A87C50' },
  { code: 'CS-05', name: 'Natural Heavy Canvas Tote', subtitle: 'Classic Studio · Bags', subgroup: 'Tote Bags & Candles', kind: 'photo', photoFile: 'mockup_canvas_tote_1795179948145.jpg', shape: 'tote', wallHex: '#F4EFE6', surfaceHex: '#E7DEC8', accentHex: '#92400E' },
  { code: 'T-33', name: 'Candle Label', subtitle: 'Physical · Scented Jar', subgroup: 'Tote Bags & Candles', kind: 'vector', shape: 'candle', wallHex: '#F5EFE6', surfaceHex: '#CBB195', accentHex: '#8B5A2B' },
  { code: 'CS-06', name: 'Amber Apothecary Candle', subtitle: 'Classic Studio · Home', subgroup: 'Tote Bags & Candles', kind: 'photo', photoFile: 'mockup_candle_jar_1795179933100.jpg', shape: 'candle', wallHex: '#F3ECE2', surfaceHex: '#B45309', accentHex: '#78350F' },
  { code: 'T-27', name: 'Pillow On Sofa', subtitle: 'Physical · Throw Pillow', subgroup: 'More Physical Products', kind: 'vector', shape: 'pillow', wallHex: '#EFECE6', surfaceHex: '#B8AD9E', accentHex: '#9C836B' },
  { code: 'T-29', name: 'Phone Case Marble', subtitle: 'Physical · Marble Scene', subgroup: 'More Physical Products', kind: 'vector', shape: 'phone', wallHex: '#F8FAFC', surfaceHex: '#E2E8F0', accentHex: '#334155' },
  { code: 'T-30', name: 'Laptop Sticker', subtitle: 'Physical · Vinyl Die-Cut', subgroup: 'More Physical Products', kind: 'vector', shape: 'laptop', wallHex: '#E7DFD5', surfaceHex: '#CBD5E1', accentHex: '#475569' },
  { code: 'T-32', name: 'Necklace Card', subtitle: 'Physical · Jewelry Card', subgroup: 'More Physical Products', kind: 'vector', shape: 'jewelry', wallHex: '#F3ECE4', surfaceHex: '#FFFDF9', accentHex: '#C9A255' },
  { code: 'T-34', name: 'Card And Envelope', subtitle: 'Physical · Greeting Set', subgroup: 'More Physical Products', kind: 'vector', shape: 'card', wallHex: '#F2EDE6', surfaceHex: '#CBB295', accentHex: '#A68A6E' },
  { code: 'T-35', name: 'Wooden Sign', subtitle: 'Physical · Farmhouse Sign', subgroup: 'More Physical Products', kind: 'vector', shape: 'woodsign', wallHex: '#F7F5F0', surfaceHex: '#B99268', accentHex: '#8B6239' },
];

const C = {
  midnight: '#090D16',
  panel: '#111726',
  panelLight: '#171F33',
  cyan: '#06B6D4',
  cyanBright: '#22D3EE',
  purple: '#6366F1',
  gold: '#F59E0B',
  emerald: '#059669',
  red: '#DC2626',
  slate900: '#0F172A',
  slate700: '#334155',
  slate500: '#64748B',
  border: '#CBD5E1',
  softBg: '#F8FAFC',
};

function resolvePublicFile(baseDirs: string[], ...segments: string[]): string | null {
  for (const dir of baseDirs) {
    if (!dir) continue;
    const full = path.join(dir, ...segments);
    if (fs.existsSync(full)) return full;
  }
  return null;
}

function drawVectorThumbnail(
  doc: InstanceType<typeof PDFDocument>,
  x: number,
  y: number,
  w: number,
  h: number,
  item: GalleryItem
) {
  doc.save();
  doc.roundedRect(x, y, w, h, 3).clip();
  doc.rect(x, y, w, h).fill(item.wallHex);
  doc.rect(x, y + h * 0.68, w, h * 0.32).fill(item.surfaceHex);

  const cx = x + w / 2;
  const cy = y + h * 0.46;

  switch (item.shape) {
    case 'frame': {
      const fw = w * 0.4;
      const fh = h * 0.56;
      doc.rect(cx - fw / 2, cy - fh / 2, fw, fh).fill(item.accentHex);
      doc.rect(cx - fw / 2 + 3, cy - fh / 2 + 3, fw - 6, fh - 6).fill('#FFFFFF');
      doc.rect(cx - fw / 2 + 7, cy - fh / 2 + 7, fw - 14, fh - 14).strokeColor(C.cyan).lineWidth(0.7).stroke();
      break;
    }
    case 'gallery3': {
      const fw = w * 0.21;
      const fh = h * 0.46;
      [-w * 0.25, 0, w * 0.25].forEach((dx, idx) => {
        doc.rect(cx + dx - fw / 2, cy - fh / 2, fw, fh).fill(item.accentHex);
        doc.rect(cx + dx - fw / 2 + 2.5, cy - fh / 2 + 2.5, fw - 5, fh - 5).fill(idx === 1 ? '#FFFFFF' : '#E2E8F0');
      });
      break;
    }
    case 'poster': {
      const pw = w * 0.36;
      const ph = h * 0.58;
      doc.rect(cx - pw / 2 - 2, cy - ph / 2 - 2.5, pw + 4, 3.5).fill(item.accentHex);
      doc.rect(cx - pw / 2, cy - ph / 2, pw, ph).fill('#FFFFFF');
      doc.rect(cx - pw / 2 - 2, cy + ph / 2 - 1, pw + 4, 3.5).fill(item.accentHex);
      doc.rect(cx - pw / 2 + 5, cy - ph / 2 + 6, pw - 10, ph - 12).strokeColor(C.purple).lineWidth(0.7).stroke();
      break;
    }
    case 'canvas': {
      const cw = w * 0.44;
      const ch = h * 0.52;
      doc.rect(cx - cw / 2 + 2.5, cy - ch / 2 + 2.5, cw, ch).fill('#CBD5E1');
      doc.rect(cx - cw / 2, cy - ch / 2, cw, ch).fill('#FFFFFF');
      doc.rect(cx - cw / 2 + 4, cy - ch / 2 + 4, cw - 8, ch - 8).strokeColor(item.accentHex).lineWidth(0.7).stroke();
      break;
    }
    case 'planner': {
      const pw = w * 0.52;
      const ph = h * 0.48;
      doc.roundedRect(cx - pw / 2, cy - ph / 2 + 3, pw, ph, 2).fill('#FFFFFF');
      doc.moveTo(cx, cy - ph / 2 + 3).lineTo(cx, cy + ph / 2 + 3).strokeColor('#CBD5E1').lineWidth(0.9).stroke();
      for (let i = 0; i < 3; i++) {
        const ly = cy - ph / 2 + 10 + i * 6;
        doc.moveTo(cx - pw / 2 + 6, ly).lineTo(cx - 4, ly).strokeColor('#94A3B8').lineWidth(0.6).stroke();
        doc.moveTo(cx + 4, ly).lineTo(cx + pw / 2 - 6, ly).strokeColor('#94A3B8').lineWidth(0.6).stroke();
      }
      break;
    }
    case 'tablet': {
      const tw = w * 0.54;
      const th = h * 0.48;
      doc.roundedRect(cx - tw / 2, cy - th / 2 + 2, tw, th, 3).fill(item.accentHex);
      doc.rect(cx - tw / 2 + 4, cy - th / 2 + 6, tw - 8, th - 8).fill('#FFFFFF');
      break;
    }
    case 'phone': {
      const pw = w * 0.24;
      const ph = h * 0.62;
      doc.roundedRect(cx - pw / 2, cy - ph / 2 + 2, pw, ph, 4).fill(item.accentHex);
      doc.roundedRect(cx - pw / 2 + 2.5, cy - ph / 2 + 5.5, pw - 5, ph - 8, 2).fill('#FFFFFF');
      break;
    }
    case 'laptop': {
      const lw = w * 0.5;
      const lh = h * 0.36;
      doc.roundedRect(cx - lw / 2, cy - lh / 2 - 2, lw, lh, 2.5).fill(item.accentHex);
      doc.rect(cx - lw / 2 + 3.5, cy - lh / 2 + 1.5, lw - 7, lh - 6).fill('#FFFFFF');
      doc.rect(cx - lw / 2 - 6, cy + lh / 2 - 2, lw + 12, 5).fill('#94A3B8');
      break;
    }
    case 'card':
    case 'sticker':
    case 'clipboard':
    case 'notebook':
    case 'graphic': {
      const cw = w * 0.42;
      const ch = h * 0.56;
      if (item.shape === 'clipboard') {
        doc.roundedRect(cx - cw / 2 - 3, cy - ch / 2 - 2, cw + 6, ch + 6, 2).fill(item.surfaceHex);
        doc.rect(cx - 8, cy - ch / 2 - 4, 16, 5).fill('#64748B');
      }
      doc.roundedRect(cx - cw / 2, cy - ch / 2 + 2, cw, ch, 2).fill('#FFFFFF').strokeColor('#CBD5E1').lineWidth(0.6).stroke();
      doc.rect(cx - cw / 2 + 5, cy - ch / 2 + 9, cw - 10, 4).fill(item.accentHex);
      doc.rect(cx - cw / 2 + 5, cy - ch / 2 + 16, cw - 15, 2.5).fill('#CBD5E1');
      doc.rect(cx - cw / 2 + 5, cy - ch / 2 + 21, cw - 10, 2.5).fill('#E2E8F0');
      break;
    }
    case 'tshirt':
    case 'hoodie': {
      const bw = w * 0.36;
      const bh = h * 0.52;
      doc.roundedRect(cx - bw / 2, cy - bh / 2 + 3, bw, bh, 2.5).fill('#FFFFFF');
      doc.rect(cx - bw / 2 - 10, cy - bh / 2 + 3, 12, 14).fill('#FFFFFF');
      doc.rect(cx + bw / 2 - 2, cy - bh / 2 + 3, 12, 14).fill('#FFFFFF');
      doc.circle(cx, cy - bh / 2 + 4, 5.5).fill(item.wallHex);
      doc.rect(cx - bw * 0.28, cy - 5, bw * 0.56, bh * 0.42).strokeColor(C.cyan).lineWidth(0.7).stroke();
      break;
    }
    case 'mug': {
      const mw = w * 0.28;
      const mh = h * 0.44;
      doc.circle(cx + mw / 2 + 2, cy + 3, 8).strokeColor('#FFFFFF').lineWidth(3).stroke();
      doc.roundedRect(cx - mw / 2, cy - mh / 2 + 3, mw, mh, 2.5).fill('#FFFFFF');
      doc.rect(cx - mw / 2 + 5, cy - 4, mw - 10, mh * 0.48).strokeColor(C.purple).lineWidth(0.7).stroke();
      break;
    }
    case 'tote': {
      const tw = w * 0.36;
      const th = h * 0.44;
      doc.circle(cx, cy - th / 2 + 3, 9.5).strokeColor(item.accentHex).lineWidth(2).stroke();
      doc.roundedRect(cx - tw / 2, cy - th / 2 + 6, tw, th, 2).fill('#FBF6EC');
      doc.rect(cx - tw * 0.3, cy, tw * 0.6, th * 0.45).strokeColor(item.accentHex).lineWidth(0.7).stroke();
      break;
    }
    case 'pillow': {
      const s = Math.min(w, h) * 0.54;
      doc.roundedRect(cx - s / 2, cy - s / 2 + 3, s, s, 6).fill('#FFFFFF');
      doc.rect(cx - s * 0.28, cy - s * 0.24 + 3, s * 0.56, s * 0.52).strokeColor(item.accentHex).lineWidth(0.7).stroke();
      break;
    }
    case 'tumbler': {
      const tw = w * 0.17;
      const th = h * 0.58;
      doc.roundedRect(cx - tw / 2, cy - th / 2 + 3, tw, th, 2.5).fill('#FFFFFF');
      doc.rect(cx - tw / 2 - 1, cy - th / 2 + 1.5, tw + 2, 4).fill('#475569');
      doc.rect(cx - tw * 0.32, cy - 6, tw * 0.64, th * 0.42).strokeColor(C.cyan).lineWidth(0.7).stroke();
      break;
    }
    case 'cap': {
      doc.circle(cx, cy + 3, 14).fill('#FFFFFF');
      doc.roundedRect(cx - 17, cy + 10, 34, 7, 3).fill(item.accentHex);
      doc.rect(cx - 8, cy - 3, 16, 8).strokeColor(C.gold).lineWidth(0.7).stroke();
      break;
    }
    case 'jewelry': {
      const cw = w * 0.32;
      const ch = h * 0.52;
      doc.roundedRect(cx - cw / 2, cy - ch / 2 + 3, cw, ch, 2).fill('#FFFFFF');
      doc.circle(cx, cy + 2, 8.5).strokeColor(C.gold).lineWidth(1.3).stroke();
      break;
    }
    case 'candle': {
      const jw = w * 0.26;
      const jh = h * 0.46;
      doc.roundedRect(cx - jw / 2, cy - jh / 2 + 5, jw, jh, 2.5).fill(item.accentHex);
      doc.rect(cx - jw / 2 + 2.5, cy - 2, jw - 5, jh * 0.44).fill('#FFFDF7');
      break;
    }
    case 'woodsign': {
      const sw = w * 0.56;
      const sh = h * 0.42;
      doc.rect(cx - sw / 2, cy - sh / 2 + 3, sw, sh).fill(item.accentHex);
      doc.rect(cx - sw / 2 + 4, cy - sh / 2 + 7, sw - 8, sh - 8).fill('#FAF6F0');
      break;
    }
  }
  doc.restore();
}

export async function generateUserManualPdfBuffer(baseDirs: string[]): Promise<Buffer> {
  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      autoFirstPage: false,
      bufferPages: true,
      info: {
        Title: 'Pappu Only Etsy — Complete 16-Page Roman Urdu User Manual (v8)',
        Author: 'S S Soft Automation Technologies',
        Subject: 'Commercial Windows Edition — Complete Setup, All Free APIs, Etsy Keystring, 8s Video, 41-Template Gallery & Phase 1-4 Research/Studio/AI Tools',
      },
    });

    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', (err: Error) => reject(err));

    const margin = 40;
    const pageW = 595.28;
    const pageH = 841.89;
    const contentW = pageW - margin * 2;

    const addFixedPage = () => {
      // Zero bottom/top margins so explicit page layout NEVER triggers unplanned PDFKit blank pages
      doc.addPage({ size: 'A4', margins: { top: 0, bottom: 0, left: 0, right: 0 } });
      doc.y = 44;
    };

    const coverLogoPath =
      resolvePublicFile(baseDirs, 'assets', 'pappu-logo-wide.png') ||
      resolvePublicFile(baseDirs, 'assets', 'pappu-logo.png');

    const drawBand = (num: string, title: string, accent = C.cyan) => {
      const y = doc.y + 3;
      doc.roundedRect(margin, y, contentW, 22, 4).fill(C.panel);
      doc.rect(margin, y, 5, 22).fill(accent);
      doc
        .font('Helvetica-Bold')
        .fontSize(10)
        .fillColor('#FFFFFF')
        .text(`${num}. ${title}`, margin + 12, y + 6, { width: contentW - 20, lineBreak: false });
      doc.y = y + 28;
    };

    const drawSub = (text: string, color = C.purple) => {
      doc
        .font('Helvetica-Bold')
        .fontSize(9)
        .fillColor(color)
        .text(text, margin, doc.y, { width: contentW });
      doc.y += 2;
    };

    const drawBullet = (text: string, boldPrefix?: string, fontSize = 8.2) => {
      const y = doc.y;
      if (boldPrefix) {
        doc
          .font('Helvetica-Bold')
          .fontSize(fontSize)
          .fillColor(C.slate900)
          .text(`• ${boldPrefix}: `, margin + 2, y, { width: contentW - 4, continued: true, lineGap: 1.6 })
          .font('Helvetica')
          .fillColor(C.slate700)
          .text(text, { lineGap: 1.6 });
      } else {
        doc
          .font('Helvetica')
          .fontSize(fontSize)
          .fillColor(C.slate700)
          .text(`• ${text}`, margin + 2, y, { width: contentW - 4, lineGap: 1.6 });
      }
      doc.y += 2.2;
    };

    const drawCallout = (
      title: string,
      body: string,
      bg: string,
      border: string,
      titleColor: string,
      bodyColor = C.slate700
    ) => {
      doc.font('Helvetica').fontSize(8.1);
      const bh = Math.ceil(doc.heightOfString(body, { width: contentW - 20, lineGap: 1.6 }));
      const h = 24 + bh;
      const y = doc.y + 2;
      doc.roundedRect(margin, y, contentW, h, 5).fillColor(bg).fill().strokeColor(border).lineWidth(0.9).stroke();
      doc.font('Helvetica-Bold').fontSize(8.6).fillColor(titleColor).text(title, margin + 10, y + 6, { width: contentW - 20 });
      doc.font('Helvetica').fontSize(8.1).fillColor(bodyColor).text(body, margin + 10, y + 18, { width: contentW - 20, lineGap: 1.6 });
      doc.y = y + h + 6;
    };

    // =========================================================================
    // PAGE 1 — EXECUTIVE MIDNIGHT COVER (New Theme-Matched Logo + 6 Highlight Cards)
    // =========================================================================
    addFixedPage();
    doc.rect(0, 0, pageW, pageH).fill(C.midnight);
    doc.rect(0, 0, pageW, 9).fill(C.gold);
    doc.rect(0, pageH - 9, pageW, 9).fill(C.cyan);

    const artW = 246;
    const artH = 196;
    const artX = (pageW - artW) / 2;
    const artY = 44;
    if (coverLogoPath) {
      try {
        doc.save();
        doc.roundedRect(artX, artY, artW, artH, 12).clip();
        doc.image(coverLogoPath, artX, artY, { width: artW, height: artH, cover: [artW, artH] });
        doc.restore();
        doc.roundedRect(artX, artY, artW, artH, 12).strokeColor(C.cyan).lineWidth(1.6).stroke();
      } catch {
        // Ignore image error
      }
    }

    doc.font('Helvetica-Bold').fontSize(28).fillColor('#FFFFFF').text('PAPPU ONLY ETSY', margin, artY + artH + 22, { width: contentW, align: 'center' });
    doc.font('Helvetica-Bold').fontSize(10).fillColor(C.cyanBright).text('COMMERCIAL WINDOWS DESKTOP EDITION  ·  v8 ROMAN URDU USER MANUAL', margin, artY + artH + 56, { width: contentW, align: 'center' });
    doc.rect(pageW / 2 - 58, artY + artH + 74, 116, 2.2).fill(C.gold);
    doc.font('Helvetica-Bold').fontSize(14).fillColor(C.gold).text('SEO Se Last Tak Ka Complete System', margin, artY + artH + 86, { width: contentW, align: 'center' });

    // 4 Real Studio Photo Previews Strip (from classic v4 cover)
    const stripFiles = [
      { file: 'mockup_framed_art_1795179932940.jpg', label: 'Wall Art Frames' },
      { file: 'mockup_tshirt_flatlay_1795179933237.jpg', label: 'Apparel & POD' },
      { file: 'mockup_ceramic_mug_1795179930531.jpg', label: 'Drinkware Mockups' },
      { file: 'mockup_ipad_planner_1795179944563.jpg', label: 'Digital Planners' },
    ];
    const sGap = 10;
    const sW = (contentW - sGap * 3) / 4;
    const sY = artY + artH + 114;
    stripFiles.forEach((s, idx) => {
      const sx = margin + idx * (sW + sGap);
      doc.roundedRect(sx, sY, sW, 92, 6).fillColor(C.panel).fill().strokeColor('#24304A').lineWidth(0.8).stroke();
      const fp = resolvePublicFile(baseDirs, 'mockups', s.file);
      if (fp) {
        try {
          doc.save();
          doc.roundedRect(sx + 4, sY + 4, sW - 8, 68, 4).clip();
          doc.image(fp, sx + 4, sY + 4, { width: sW - 8, height: 68, cover: [sW - 8, 68] });
          doc.restore();
        } catch {
          // ignore
        }
      }
      doc.font('Helvetica-Bold').fontSize(7.6).fillColor('#E2E8F0').text(s.label, sx + 4, sY + 76, { width: sW - 8, align: 'center', lineBreak: false });
    });

    // 6 Executive Feature Cards (2x3 Grid — combining v4 visual polish + all v5 upgrades)
    const coverCards: Array<[string, string]> = [
      ['7 FREE AI Providers + Live Models', 'Gemini, Groq, OpenRouter, GitHub, Mistral, NVIDIA & Cloudflare — auto-sync + fallback'],
      ['41 Ready Mockups + 3D Preview', '35 Templates (0.2s offline) + 6 Studio Photos + Puter.com + Optional 3D WebGL1'],
      ['Pro Hunting & 3 CSV Exports', 'Est. Sales, $5 Sweet Spot, 30-Day Winners, Occasion Calendar, Watchlist & CSV'],
      ['1 Thumbnail + 4 Mockups + 8s Video', 'Desktop upload ya 1-click Mockup Studio bridge -> /queue -> YES draft publish'],
      ['Top Series Parallel Multi-Tasking', 'Direct top tabs (1 to 6 + AI Chat) — SEO, Mockups, Research, Bots, Shop Report sab ek saath parallel chalayein'],
      ['Anti-Ban Shield & Machine-ID Lock', 'New Shop 12/day · Established 25/day · 48-Brand Trademark Scanner · Reinstall safe'],
    ];
    const cardW2 = (contentW - 12) / 2;
    const cardStartY = sY + 106;
    coverCards.forEach(([title, sub], i) => {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const cx = margin + col * (cardW2 + 12);
      const cy = cardStartY + row * 56;
      doc.roundedRect(cx, cy, cardW2, 48, 6).fillColor(C.panel).fill().strokeColor('#24304A').lineWidth(0.8).stroke();
      doc.font('Helvetica-Bold').fontSize(8.8).fillColor(C.cyanBright).text(title, cx + 10, cy + 8, { width: cardW2 - 20, lineBreak: false });
      doc.font('Helvetica').fontSize(7.6).fillColor('#CBD5E1').text(sub, cx + 10, cy + 21, { width: cardW2 - 20, lineGap: 1.5 });
    });

    // Bottom Brand Card
    const fY = pageH - 102;
    doc.roundedRect(margin, fY, contentW, 74, 8).fillColor(C.panel).fill().strokeColor(C.gold).lineWidth(1.1).stroke();
    doc.font('Helvetica-Bold').fontSize(11.5).fillColor('#FFFFFF').text('S S SOFT AUTOMATION TECHNOLOGIES', margin, fY + 11, { width: contentW, align: 'center' });
    doc.font('Helvetica').fontSize(8.8).fillColor(C.cyanBright).text('Official Support Email: admin@sairatex.com   |   WhatsApp Support: +92 316 1146799', margin, fY + 28, { width: contentW, align: 'center' });
    doc.font('Helvetica').fontSize(8.1).fillColor('#CBD5E1').text('Normal Windows 10 / 11 PC (4GB RAM / Core i3) par bhi bilkul smooth chalta hai — koi heavy GPU zaroori nahi!', margin, fY + 43, { width: contentW, align: 'center' });
    doc.font('Helvetica-Bold').fontSize(8.1).fillColor('#FBBF24').text('IMPORTANT: Page 16 (aakhri page) par Legal Disclaimer & Etsy Compliance Notice zaroor parhein.', margin, fY + 57, { width: contentW, align: 'center' });

    // =========================================================================
    // PAGE 2 — INDEX + SECTION 01 (FAST INSTALL, 4-STEP FLOW, PC SPECS & LICENSE)
    // =========================================================================
    addFixedPage();
    drawBand('00', 'Is 16-Page Manual Mein Kya Shamil Hai (Complete Index)', C.cyan);
    drawBullet('Page 2 · Section 01: Fast Windows Install, PC Specs (4GB RAM), Smart Machine-ID License & Parallel Multi-Tasking', undefined, 8);
    drawBullet('Page 3 · Section 02: Tamam 7 Free AI Providers + Puter.com + Cloudflare Setup Direct Links (Koi Card Zaroori Nahi)', undefined, 8);
    drawBullet('Page 4 · Section 02-B & 03: Normal Etsy Shop Owner Keystring 6-Step Guide + 60-Sec Telegram Bot + Exact .env Format Box', undefined, 8);
    drawBullet('Page 5 · Section 04: Product Hunting, 13-Tag SEO Builder, Listing Audit, Chrome Bridge & 3 Excel CSV Exports', undefined, 8);
    drawBullet('Page 6 · Section 05 & 06: 35+6 Mockups, Template Manager, Drag/Tilt/Blend, Live Quota (1-200), 3D Preview & 8-Sec Video Tray', undefined, 8);
    drawBullet('Pages 7–8 · Visual Mockup Gallery: Tamam 41 Built-in Templates (22 Digital + 19 Physical) Ki Grouped Picture Gallery', undefined, 8);
    drawBullet('Page 9 · Section 07 & 08: Master Bot Commands Table, WhatsApp QR Bot, Anti-Ban Shield (12/25) & Troubleshooting', undefined, 8);
    drawBullet('Page 10 · Section 10: Phase-1 Ke 5 Naye Research Buttons — Trending, Score Card, Tag Insights, Audit & Calendar', undefined, 8);
    drawBullet('Page 11 · Section 11: Phase-2 — Listing Analyser, Review Insights, Product Seeker & Library (Series-Wise)', undefined, 8);
    drawBullet('Page 12 · Section 12: Phase-3 — AI Brand Builder, Logo & Banner (500x500/3360x840), Make Products & Shop Report', undefined, 8);
    drawBullet('Page 13 · Section 13: Phase-4 — AI Image Studio + AI Chat Assistant Buttons, 430x740 Window & Attach Guide', undefined, 8);
    drawBullet('Page 14 · Section 14: Live Testing Sawal-Jawab — Score Card, Tags, Data Unavailable, Paste & Keys', undefined, 8);
    drawBullet('Page 15 · Section 15: Har Button Ko Kya Chahiye + OAuth Connect + Render Keys (Ek Nazar)', undefined, 8);
    drawBullet('Page 16 · Section 09: ZAROORI AHTIYAT, Legal Disclaimer & Etsy Compliance Notice (Roman Urdu + English)', undefined, 8);

    doc.y += 4;
    drawBand('01', 'Fast Windows Install, Normal PC Specs & 1-Time Smart License Activation', C.cyan);
    drawCallout(
      'Fast Windows Installer (Sirf 5–10 Second · Zero Node.js Needed · Clean Exit)',
      'Pappu-Only-Etsy-Setup.exe ultra-fast install hota hai, Windows PC par Node.js install karne ki zaroorat nahi, aur App band karne par background process 0.5 sec mein khud-bakhud close ho jata hai (Task Manager "End Task" ki zaroorat nahi!).',
      '#ECFDF5',
      '#6EE7B7',
      '#047857'
    );

    // 4-Step Visual Install Flow (restored from v4!)
    const flowSteps = [
      ['1. Run Setup.exe', '5–10 sec fast install'],
      ['2. Enter License Key', '1-time smart verify'],
      ['3. Paste Free Keys', 'Ctrl+K (Skip allowed)'],
      ['4. Start Selling!', 'Research, Mockup, Etsy'],
    ];
    const fGap = 14;
    const fW = (contentW - fGap * 3) / 4;
    const fy = doc.y + 2;
    flowSteps.forEach(([t, s], idx) => {
      const fx = margin + idx * (fW + fGap);
      const isLast = idx === 3;
      doc.roundedRect(fx, fy, fW, 42, 6).fillColor(isLast ? '#ECFEFF' : '#F8FAFC').fill().strokeColor(isLast ? C.cyan : C.border).lineWidth(1).stroke();
      doc.font('Helvetica-Bold').fontSize(8.2).fillColor(isLast ? '#0E7490' : C.slate900).text(t, fx + 4, fy + 9, { width: fW - 8, align: 'center', lineBreak: false });
      doc.font('Helvetica').fontSize(7.2).fillColor(C.slate500).text(s, fx + 4, fy + 24, { width: fW - 8, align: 'center', lineBreak: false });
      if (idx < 3) {
        doc.font('Helvetica-Bold').fontSize(11).fillColor(C.cyan).text('>', fx + fW + 3, fy + 14, { width: 10, align: 'center', lineBreak: false });
      }
    });
    doc.y = fy + 50;

    drawSub('A. Windows Software Chalane Ke 3 Tareeqay');
    drawBullet('Double-click -> Next -> Install. Desktop aur Start Menu par theme-matched Pappu Logo shortcut khud ban jayega.', '1. Pappu-Only-Etsy-Setup.exe (Recommended)');
    drawBullet('Kisi bhi folder ya USB se bina install kiye seedha chalayein. Windows SmartScreen aaye toh "More info -> Run anyway" click karein.', '2. Pappu-Only-Etsy-Portable.exe (Direct Run)');
    drawBullet('PC par Build-Windows-EXE.bat (auto Portable Node.js download) ya GitHub Actions workflow dono se clean EXE tayyar hoti hai.', '3. PC 1-Click Build & GitHub Actions');

    doc.y += 2;
    drawSub('B. 1-Time License Activation, Smart Machine-ID & Reinstall Auto-Restore');
    drawBullet('Software kholte hi Activate screen aayegi. S S Soft se mili license key (SOFT-XXXXX-...) paste karke "Verify & Unlock Studio" dabayein.', '1. Instant Activation');
    drawBullet('Aapke PC ka asli hardware Machine-ID (PC-...) khud auto-fill ho jata hai. Server unbound aur PC-bound dono keys ko smart tareeqay se verify karta hai (doosre PC par locked key phir bhi block rehti hai).', '2. Bound & Unbound Smart Support');
    drawBullet('License backup copy AppData\\Roaming\\Pappu Only Etsy\\license.json mein mehfooz rehti hai. Same PC par Windows/app uninstall karke dobara install karne par key khud restore ho jati hai — dubara nahi mangi jayegi!', '3. Reinstall Par Key Safe');
    drawBullet('Shop sirf tab permanently bind hoti hai jab asli Etsy shop OAuth se verify aur connect ho jaye — ghalat keystring ya manual shop name likhne se koi shop bind nahi hoti!', '4. Permanent 1-License = 1-Shop Safe Lock');

    doc.y += 2;
    drawSub('C. Normal PC Requirements (Zero Heavy Load!) & Parallel Multi-Tasking');
    drawBullet('Sirf 4 GB RAM aur normal Core i3 laptop (Windows 10/11) par bilkul smooth chalta hai — koi graphics card (GPU) zaroori nahi! Offline 35 Mockups 0.2s mein 0% heavy load par aur Cloud AI Cloudflare/Groq servers par chalta hai.', 'Normal PC Smooth Performance');
    drawBullet('Midnight Navy Dark default theme (+ upar Day/Dark toggle) aur TOP par direct series tabs (1 · Hunting -> 2 · SEO -> 3 · Mockups -> 4 · Draft/Publish -> 5 · Bots -> Settings). Saari khuli tabs background mein ek saath parallel chalti hain!', 'Theme & Parallel Multi-Tasking');

    // =========================================================================
    // PAGE 3 — SECTION 02 (ALL 7 FREE AI PROVIDERS + PUTER.COM + CLOUDFLARE)
    // =========================================================================
    addFixedPage();
    drawBand('02', 'Tamam FREE AI Providers & Direct Signup Links (Koi Credit Card Zaroori Nahi!)', C.gold);
    drawCallout(
      'IMPORTANT: Har AI Account 100% FREE Banta Hai — Top Bar "API Keys" (Ctrl+K) Se Kabhi Bhi Update Karein!',
      'Software ke andar Settings -> Step 1 (ya Ctrl+K) mein har key ke samne alag box hai. Bina restart kiye keys foran LIVE active ho jati hain. Jo key na ho uska box khali chhor dein — app khud aglay configured FREE provider par auto-shift ho jati hai!',
      '#EFF6FF',
      '#93C5FD',
      '#1D4ED8'
    );

    const drawApiCard = (
      title: string,
      badge: string,
      badgeColor: string,
      link: string,
      boxes: string,
      steps: string
    ) => {
      doc.font('Helvetica').fontSize(7.8);
      const sh = Math.ceil(doc.heightOfString(steps, { width: contentW - 20, lineGap: 1.4 }));
      const cardH = 44 + sh;
      const y = doc.y + 2;
      doc.roundedRect(margin, y, contentW, cardH, 5).fillColor('#FFFFFF').fill().strokeColor(C.border).lineWidth(0.7).stroke();
      doc.font('Helvetica-Bold').fontSize(8.8).fillColor(C.slate900).text(title, margin + 10, y + 6, { width: contentW - 125, lineBreak: false });
      doc.roundedRect(pageW - margin - 108, y + 5, 100, 14, 3).fill(badgeColor);
      doc.font('Helvetica-Bold').fontSize(6.6).fillColor('#FFFFFF').text(badge, pageW - margin - 108, y + 8.5, { width: 100, align: 'center', lineBreak: false });
      doc.font('Helvetica-Bold').fontSize(7.6).fillColor('#1D4ED8').text(`Free Link: ${link}`, margin + 10, y + 20, { width: contentW - 20, lineBreak: false });
      doc.font('Helvetica-Bold').fontSize(7.4).fillColor('#B45309').text(`App Box: ${boxes}`, margin + 10, y + 31, { width: contentW - 20, lineBreak: false });
      doc.font('Helvetica').fontSize(7.8).fillColor(C.slate700).text(steps, margin + 10, y + 42, { width: contentW - 20, lineGap: 1.4 });
      doc.y = y + cardH + 4;
    };

    drawApiCard(
      '1. Puter.com Free Account (Bina API Key Ke! — HD Mockups)',
      'FREE SIGN-IN',
      C.purple,
      'https://puter.com',
      'Koi API key nahi — sirf Puter Username/Password popup login',
      'Puter.com par Sign Up karein -> App mein "3 · Design & Mockups" -> Provider "Puter.com (Sign-in)" -> model chunein (Auto Sasta, FREE FLUX, Nano Banana, Flash — sirf free/saste) -> "Generate via Puter.com" dabane par login popup (EXE ke andar bhi) khulega!'
    );

    drawApiCard(
      '2. Google Gemini AI (Primary Fast & Deep Research AI)',
      'RECOMMENDED · FREE',
      C.emerald,
      'https://aistudio.google.com/apikey',
      'GEMINI_API_KEY',
      'Gmail se sign in karein -> "Create API Key" -> "AIzaSy..." key Copy karke paste karein. Asal models: gemini-3.8-flash (naya default), backup gemini-3.6-flash / 3.5-flash-lite / 3.1-flash-lite (sab Stable).'
    );

    drawApiCard(
      '3. Groq FREE AI (Sab Se Tez — Llama 3.3 70B & Llama 3.1 8B)',
      'ULTRA FAST · FREE',
      '#0284C7',
      'https://console.groq.com',
      'GROQ_API_KEY',
      'Google/GitHub ya Email se free account (no card) -> Left menu "API Keys" -> "Create API Key" -> "gsk_..." key foran Copy karein (sirf 1 dafa dikhti hai) -> Save karein. Rozana 1,000 (70B) se 14,400 (8B) free requests!'
    );

    drawApiCard(
      '4. Cloudflare Workers AI (Zero-Watermark FLUX HD Mockups + Text AI)',
      '10K NEURONS/DAY FREE',
      '#EA580C',
      'https://dash.cloudflare.com/sign-up',
      'CLOUDFLARE_ACCOUNT_ID + CLOUDFLARE_API_TOKEN (2 Boxes)',
      'Free account -> Dashboard mein "AI" -> "Workers AI" -> "Use REST API" -> Account ID copy karein aur "Create a Workers AI API Token" se Token banayein. Inhi 2 keys se ~40-58 HD mockups/day FREE + Text AI fallback dono chalte hain!'
    );

    drawApiCard(
      '5. OpenRouter FREE AI (Smart Free Router)',
      'OPTIONAL · FREE',
      '#475569',
      'https://openrouter.ai/keys',
      'OPENROUTER_API_KEY',
      'Free Sign In -> "Create Key" -> "sk-or-..." key Copy karke paste karein. Default "openrouter/free" khud active free model select kar leta hai.'
    );

    drawApiCard(
      '6. GitHub Models FREE Token (GPT-4o / GPT-4o Mini Free Tier)',
      'OPTIONAL · FREE',
      '#475569',
      'https://github.com/settings/personal-access-tokens',
      'GITHUB_MODELS_TOKEN',
      'GitHub login -> Settings -> Developer settings -> Personal access tokens -> Fine-grained tokens -> Generate new token -> Account Permissions mein "Models" ko "Read-only" set karein -> "github_pat_..." Copy karein.'
    );

    drawApiCard(
      '7. Mistral AI & NVIDIA NIM (2 Mazeed FREE Backup AI Providers)',
      'OPTIONAL · FREE',
      '#475569',
      'https://console.mistral.ai   |   https://build.nvidia.com',
      'MISTRAL_API_KEY   |   NVIDIA_API_KEY',
      'Mistral: API Keys -> Create new key. NVIDIA NIM: koi model kholein -> "Get API Key" -> "nvapi-..." copy karein. Auto-Fallback Tartib: Gemini -> Groq -> OpenRouter -> GitHub -> Mistral -> NVIDIA -> Cloudflare Text (+ "Sync Models" live button)!'
    );

    // =========================================================================
    // PAGE 4 — SECTION 02-B (NORMAL ETSY SHOP OWNER KEYSTRING GUIDE) + SECTION 03 (TELEGRAM + .ENV)
    // =========================================================================
    addFixedPage();
    drawBand('02-B', 'Normal Etsy Shop Owner: Etsy API Keystring & Shared Secret Kaise Lein? (6 Steps)', C.gold);
    drawCallout(
      'ZAROORI BAAT: Etsy Keystring 100% OPTIONAL Hai — Baad Mein Kabhi Bhi Daal Sakte Hain!',
      'Bina Etsy Keystring ke bhi Niche Research, AI SEO, 13 Tags, 41 Mockups, 3D Preview, CSV Exports aur Bots 100% chalte hain! Aur shop sirf tab bind hoti hai jab asli Etsy OAuth verify ho — ghalat keystring se koi shop lock nahi hoti.',
      '#FFFBEB',
      '#FCD34D',
      '#B45309'
    );

    drawBullet('Apne normal Etsy seller account mein login karein aur browser mein https://www.etsy.com/developers/your-apps (ya https://developers.etsy.com) kholein.', 'Step 1 (Developer Portal)');
    drawBullet('"Create a New App" par click karein. Form mein likhein — Application Name: "MyShopManager" (ya apni shop ka naam) | Describe your application: "Personal shop management tool for drafting my own listings and SEO research" | Website: apni Etsy shop ka URL (https://www.etsy.com/shop/YourShopName).', 'Step 2 (Simple Form Fill Karein)');
    drawBullet('"Who will be the users of this application?" mein "Just myself or colleagues" select karein. "Is your application commercial?" par "No" rakhein -> Terms accept karke "Create App" dabayein.', 'Step 3 (Personal Use Select Karein)');
    drawBullet('Etsy jab aapki personal app approve kar de (aam tor par 1–3 din mein email aati hai), "Your Apps" page par aapko "Keystring" (Client ID) aur "Shared Secret" mil jayegi — dono copy kar lein.', 'Step 4 (Keystring & Secret Copy)');
    drawBullet('Etsy Developer Portal mein apni App -> "Manage" -> "Callback URLs" mein yeh exact URL add karke Save karein: http://localhost:3000/api/etsy/oauth/callback', 'Step 5 (Callback URL Lazmi Add Karein)');
    drawBullet('Ab Pappu Only Etsy -> Settings & Keys -> Step 1 mein Keystring & Shared Secret Save karein -> Step 2 mein "Connect Etsy Shop (OAuth)" dabayein -> Etsy par "Grant Access" click karein. Verify hote hi shop safely connect ho jayegi!', 'Step 6 (App Mein OAuth Connect)');

    doc.y += 5;
    drawBand('03', '60-Sec Telegram Bot (Zero Server!) & Backup Notepad (.env) Exact Format', C.cyan);
    drawCallout(
      'Kya Telegram Bot Chalane Ke Liye Alag Server / Domain / VPS Lena Parega? BILKUL NAHI!',
      'Pappu Only Etsy built-in "Telegram Long Polling" use karta hai — jaise hi aapka Windows PC aur app open ho, bot khud Telegram se connect ho jata hai! Phone se "/help" bhejein — 2 second mein reply aayega!',
      '#ECFDF5',
      '#6EE7B7',
      '#047857'
    );

    drawBullet('Telegram par @BotFather (https://t.me/BotFather) kholein -> Start -> /newbot bhejein -> Display Name aur Username likhein (end mein "_bot" lazmi hai, e.g. MyEtsyShop_bot).', 'Step 1 (Bot Banayein)');
    drawBullet('Mila hua Bot Token copy karke App -> Settings (ya Ctrl+K) -> Telegram Box 1 ("TELEGRAM_BOT_TOKEN") mein paste karein.', 'Step 2 (Token Paste Karein)');
    drawBullet('Privacy lock ke liye @userinfobot (https://t.me/userinfobot) par /start bhejein -> apni numeric Chat ID Box 2 ("TELEGRAM_ALLOWED_CHAT_ID") mein daal kar Save & Activate Live dabayein.', 'Step 3 (Private Chat ID Lock)');

    doc.y += 4;
    drawSub('Backup Notepad (.env) Format — Exact Copy-Paste Example (AppData\\Roaming\\Pappu Only Etsy\\.env)');
    const envLines = [
      '# Exact Format: "=" ke foran baad BINA SPACE ke apni key paste hoti hai',
      'GEMINI_API_KEY=AIzaSyD9xxxxxxxxxxxxxxxxxxxxxxxxxxxx       # FREE Primary AI',
      'GROQ_API_KEY=gsk_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx     # FREE Ultra-Fast AI',
      'OPENROUTER_API_KEY=sk-or-v1-xxxxxxxxxxxxxxxxxxxxxxxxx     # FREE Backup Router',
      'GITHUB_MODELS_TOKEN=github_pat_xxxxxxxxxxxxxxxxxxxxxx     # FREE GitHub Models',
      'MISTRAL_API_KEY=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx     # FREE Mistral Backup',
      'NVIDIA_API_KEY=nvapi-xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx     # FREE NVIDIA NIM',
      'CLOUDFLARE_ACCOUNT_ID=a1b2c3d4e5f678901234567890abcdef    # FREE HD Mockups + Text',
      'CLOUDFLARE_API_TOKEN=cf_token_xxxxxxxxxxxxxxxxxxxxxxx     # FREE 10k Neurons/Day',
      'ETSY_API_KEYSTRING=your_etsy_keystring_here               # OPTIONAL (Direct Drafts)',
      'ETSY_SHARED_SECRET=your_etsy_shared_secret_here           # OPTIONAL (Direct Drafts)',
      'TELEGRAM_BOT_TOKEN=7123456789:AAHxxxxxxxxxxxxxxxxxxxx     # OPTIONAL (Mobile Bot)',
      'TELEGRAM_ALLOWED_CHAT_ID=5123456789                       # OPTIONAL (Your Private ID)',
    ];
    const boxY = doc.y + 2;
    const boxH = envLines.length * 11.2 + 14;
    doc.roundedRect(margin, boxY, contentW, boxH, 6).fill(C.panel);
    envLines.forEach((line, idx) => {
      const color = idx === 0 ? '#94A3B8' : C.cyanBright;
      doc.font('Helvetica').fontSize(7.4).fillColor(color).text(line, margin + 10, boxY + 7 + idx * 11.2, { width: contentW - 20, lineBreak: false });
    });
    doc.y = boxY + boxH + 4;

    // =========================================================================
    // PAGE 5 — SECTION 04 (PRODUCT HUNTING, STEP 7 GAP AUDIT, PRO EXTRAS & 3 CSV EXPORTS)
    // =========================================================================
    addFixedPage();
    drawBand('04', 'Product Hunting, 13-Tag SEO Builder, Pro Free Extras & 3 Excel CSV Exports', C.cyan);

    drawSub('A. Product Hunting Tab (4 Pro-Level Tools Ek Jagah)');
    drawBullet('1-click Trending Niche Pills, 0–100 Opportunity Score + Red-Ocean warnings, Long-Tail Keywords, Price/Favorites/Badge filters aur 2–4 listings ki Side-by-Side Comparison Matrix.', '1. Niche Research, Filters & Compare');
    drawBullet('5–15 product keywords line-by-line paste karke ek click mein sabka Avg Price, Competition aur Opportunity Score side-by-side table mein compare karein.', '2. Batch Keyword Analyzer');
    drawBullet('Kisi bhi competitor Etsy shop ka naam daalein -> Min/Avg/Max price range, top listings, est. sales aur high-frequency winning tags foran nikalein.', '3. Deep Competitor Shop Spy');
    drawBullet('1-Click Chrome Bookmarklet copy karke apni residential IP par Etsy search/listing pages se live signals seedha Pappu Only Etsy app mein capture karein.', '4. Chrome Human-Speed Bridge');

    doc.y += 4;
    drawSub('B. 13-Tag SEO Builder, Listing Audit & Profit Calculator');
    drawBullet('7 Free AI Providers mein se koi bhi select karein (Live Auto-Fetch + Manual Model Save + auto-fallback ke saath). 140-char Etsy Title, exact 13 unique tags (2–20 chars), description aur Physical/Digital type khud tayyar hota hai.', '1. Multi-AI 13-Tag SEO Engine');
    drawBullet('Research tab ke Listing Audit aur Tag Insights se missing winning tags, title length aur score check karein aur 1-Click "Build SEO" se tags seedha SEO Builder mein bhejein!', '2. Listing Audit & Tag Insights Bridge');
    drawBullet('Etsy listing fee, transaction fee, payment processing aur shipping cost kaat kar exact Net Profit aur Profit Margin % pehle hi calculate kar lein.', '3. Built-in Etsy Profit & Fee Calculator');

    doc.y += 4;
    drawSub('C. Tamam 9 Naye FREE Pro Hunting Extras & 3 Excel CSV Exports');
    drawBullet('Har listing card par favorites ke hisaab se ~ Estimated Sales (favorites x 0.4) aur Shop Spy mein reviews x 7 fallback dikhta hai (sirf andaza hai, Etsy ka official sales data nahi).', '1. Sales Estimate (~ Nishan)');
    drawBullet('Market listings ko $5 price bands mein group karke sab se zyada demand wala optimal price range ($X–$Y) highlight karta hai — apni price usi garam band mein rakhein!', '2. Price Sweet Spot ($5 Bands)');
    drawBullet('Jab live Etsy API dates maujood hon, 1-click toggle se sirf pichhle 30 din mein launch hone wale winning products filter karein.', '3. New Winners (Last 30 Days)');
    drawBullet('Live Web Research mein har niche ke saath Growing / Stable / Declining trend arrow aur chhoti wajah dikhti hai (AI-estimated).', '4. Demand Trend Arrow');
    drawBullet('Christmas, Valentine, Mother\'s Day, Father\'s Day, Halloween waghera ke liye auto List By date (mauqe se 45 DIN PEHLE) calculate hoti hai. Eid al-Fitr aur Eid al-Adha ke liye "Check the Islamic calendar" reminder aata hai.', '5. Occasion Calendar (-45 Days)');
    drawBullet('Aapki apni pichhle 7 din ki saved research history se top keywords & average prices track hoti hain (60 din / 500 snapshots tak saved).', '6. Trending This Week');
    drawBullet('Pasandeeda keywords ya competitor shops Watchlist mein add karein -> "Check Watchlist" dabayein -> price >=15% move, score +10 jump ya shop sales >=15% badhne par Telegram/WhatsApp alert milta hai! Bot commands: /watch <keyword> aur /watchlist.', '7. Watchlist & Auto-Alerts (Max 40)');
    drawBullet('Niche Research, Batch Keyword Analyzer aur Competitor Shop Spy — teeno se 1-click Excel-ready UTF-8 CSV download karein (Type column: Digital / Physical / Unknown, Digital rows sab se upar sorted).', '8. 3 Excel-Ready UTF-8 CSV Exports');
    drawBullet('Har AI listing, mockup aur research pack local disk par Launch Packs mein save hota hai — aap kabhi bhi reuse ya ZIP export kar sakte hain.', '9. Saved Launch Packs & History');

    // =========================================================================
    // PAGE 6 — SECTION 05 (MOCKUP STUDIO, TEMPLATE MANAGER, QUOTA, 3D) + SECTION 06 (8-SEC VIDEO & MEDIA TRAY)
    // =========================================================================
    addFixedPage();
    drawBand('05', '41 Mockup Studio, Template Manager, Drag/Tilt, Live Quota (1–200) & Optional 3D', C.gold);

    drawBullet('Engine 1 (Offline HTML5+JSON Studio): Bina internet aur 0 API quota ke 0.2 sec mein UNLIMITED HD 1600px PNG mockups + Typography Art. Engine 2 (Cloudflare FLUX / Puter.com): 3 sec mein photorealistic BLANK scene bana kar PC par cache karein (agli baar 0 quota!).', 'Dual-Engine Mockup Studio');
    drawBullet('Edit Name & Scene Prompt, "+ Add New Template", "Duplicate" (built-in ki copy), "Reset to Default / Delete" aur "Export / Import JSON" — har edit permanent save hota hai.', 'Template Manager (35 + 6 + Custom)');
    drawBullet('Haath/Mouse se drag, Area X/Y/Width/Height sliders, Perspective Tilt X & Y, Smart Surface Blending (Fabric/Paper par Multiply, Frames par Glass Sheen), 1-Click Flip, White Background Cleaner (PNG transparent) aur Save Placement.', 'Pro Placement & Realism Controls');
    drawBullet('Cloudflare Free Account roz 10,000 Neurons deta hai (~40–58 HD images/day, roz 5:00 AM PKT reset). Mockup Studio top bar par "Daily Limit" box mein 1 se 200 tak number likh kar "Set" dabayein — bina restart LIVE update!', 'Live Daily AI Mockup Limit (1–200)');
    drawBullet('Canvas ke upar "3D Preview (Optional)" button DEFAULT OFF rehta hai. ON karne par aapka design 3 cheezon par 3D mein dikhta hai: Framed Wall Art, Ceramic Mug aur Tote Bag (drag se 360° ghumayein, scroll/+/- se zoom karein). Bilkul halka WebGL1 (0% idle CPU); asal HD export hamesha 2D Canvas se hota hai.', 'Optional 3D Product Preview (WebGL1)');
    drawBullet('Download & Re-Upload ki zaroorat nahi! Canvas ke neeche "Set as Listing Thumbnail #1" ya "Add as Listing Mockup" dabayein -> HD mockup seedha Etsy Draft Listing tray mein chala jata hai!', '1-Click Mockup -> Listing Bridge');

    doc.y += 6;
    drawBand('06', 'Apni Images + 8-Sec Video Upload & Command Se Direct Etsy Draft Listing', C.cyan);
    drawCallout(
      'Jis Product Ki Command Dein Gay, Usi Ki Poori Listing Aapki Apni Media Ke Saath Draft Hogi!',
      'Aap apni khud ki 1 Main Thumbnail (Rank #1) + 4 Mockups (Rank #2–#5) + 1 Product Video (5–15 sec MP4/MOV, e.g. 8 sec) upload karke Official Etsy Open API v3 se direct Draft Listing bana sakte hain!',
      '#EFF6FF',
      '#93C5FD',
      '#1D4ED8'
    );

    // Visual 6-Slot Media Tray (restored from v4!)
    const slots = [
      ['SLOT 1', 'Thumbnail #1', '#EA580C'],
      ['SLOT 2', 'Mockup #2', '#334155'],
      ['SLOT 3', 'Mockup #3', '#334155'],
      ['SLOT 4', 'Mockup #4', '#334155'],
      ['SLOT 5', 'Mockup #5', '#334155'],
      ['VIDEO', '8-Sec MP4', C.emerald],
    ];
    const mGap = 7;
    const mW = (contentW - mGap * 5) / 6;
    const my = doc.y + 2;
    slots.forEach(([s1, s2, col], idx) => {
      const mx = margin + idx * (mW + mGap);
      doc.roundedRect(mx, my, mW, 42, 5).fillColor('#FFFFFF').fill().strokeColor(col).lineWidth(1.1).stroke();
      doc.font('Helvetica-Bold').fontSize(7.6).fillColor(col).text(s1, mx + 2, my + 10, { width: mW - 4, align: 'center', lineBreak: false });
      doc.font('Helvetica').fontSize(7.2).fillColor(C.slate700).text(s2, mx + 2, my + 23, { width: mW - 4, align: 'center', lineBreak: false });
    });
    doc.y = my + 50;

    drawSub('Tareeqa A: Desktop App Se Upload (SEO Listing Builder ya Draft/Publish Tab)');
    drawBullet('Tab 2 (Keyword & SEO) ya Tab 4 (Draft & Publish) mein "Your Listing Media (1 Thumbnail + 4 Mockups + 8-Sec Video)" box mein apni files select karein — YA Mockup Studio se 1-click "Set as Listing Thumbnail #1" bhejein.', 'Step 1 (Media Attach)');
    drawBullet('Product ka naam daal kar AI SEO generate karein (140-char Title, 13 Tags, Description, Price) -> "Queue to Etsy (Human-Speed)" click karein -> Confirm karein! Pappu Official Etsy API v3 se Title, Tags, Description + 5 Images + 8s Video upload kar dega.', 'Step 2 (Queue & Publish)');

    doc.y += 3;
    drawSub('Tareeqa B: Mobile Telegram / WhatsApp Command Se (Kahien Se Bhi Control!)');
    drawBullet('Apni 1st Photo bhej kar caption mein /media likhein (Thumbnail #1 set!). Agli 4 Photos par /media likhein (Mockups #2–#5!). 8-sec Video par /media likhein (Product Video attached!).', '1. Media Bhejein (/media)');
    drawBullet('/media status likh kar dekh lein kitni photos aur video ready hain (ya /media clear se tray khali karein).', '2. Tray Check Karein');
    drawBullet('Likhein: /queue Moroccan Arabesque Gold Foil Wall Art Print 12.99 -> Pappu poora SEO + Attached Media preview dikhayega -> aap sirf "YES" reply karein -> Draft Listing + saari media Etsy shop par upload ho jayegi aur tray auto-reset ho jayega!', '3. /queue + YES Confirm');

    // =========================================================================
    // PAGE 7 — READY MOCKUP GALLERY PART 1: DIGITAL MOCKUPS (ALL 22 TEMPLATES)
    // =========================================================================
    const renderGalleryPage = (
      bandNum: string,
      bandTitle: string,
      accent: string,
      items: GalleryItem[]
    ) => {
      addFixedPage();
      drawBand(bandNum, `${bandTitle} (${items.length} Ready Templates)`, accent);

      const groups: string[] = [];
      for (const it of items) {
        if (!groups.includes(it.subgroup)) groups.push(it.subgroup);
      }

      const cols = 4;
      const gap = 8;
      const cardW = (contentW - gap * (cols - 1)) / cols;
      const imgH = 60;
      const cardH = imgH + 24;

      for (const groupName of groups) {
        const groupItems = items.filter((it) => it.subgroup === groupName);
        doc.font('Helvetica-Bold').fontSize(8.4).fillColor(C.purple).text(groupName, margin, doc.y + 1, { width: contentW, lineBreak: false });
        doc.y += 13;

        for (let i = 0; i < groupItems.length; i += cols) {
          const rowY = doc.y;
          const rowSlice = groupItems.slice(i, i + cols);

          rowSlice.forEach((item, colIdx) => {
            const cx = margin + colIdx * (cardW + gap);
            doc.roundedRect(cx, rowY, cardW, cardH, 4).fillColor('#F8FAFC').fill().strokeColor(C.border).lineWidth(0.6).stroke();

            const thumbX = cx + 3;
            const thumbY = rowY + 3;
            const thumbW = cardW - 6;
            const thumbH = imgH - 3;

            let drewPhoto = false;
            if (item.kind === 'photo' && item.photoFile) {
              const pPath = resolvePublicFile(baseDirs, 'mockups', item.photoFile);
              if (pPath) {
                try {
                  doc.save();
                  doc.roundedRect(thumbX, thumbY, thumbW, thumbH, 3).clip();
                  doc.image(pPath, thumbX, thumbY, { width: thumbW, height: thumbH, cover: [thumbW, thumbH] });
                  doc.restore();
                  drewPhoto = true;
                } catch {
                  drewPhoto = false;
                }
              }
            }
            if (!drewPhoto) {
              drawVectorThumbnail(doc, thumbX, thumbY, thumbW, thumbH, item);
            }

            doc.roundedRect(thumbX + 3, thumbY + 3, 24, 10.5, 2.5).fill(C.panel);
            doc.font('Helvetica-Bold').fontSize(6).fillColor(accent === C.gold ? C.gold : C.cyanBright).text(item.code, thumbX + 3, thumbY + 5.2, { width: 24, align: 'center', lineBreak: false });

            doc.font('Helvetica-Bold').fontSize(6.9).fillColor(C.slate900).text(item.name, cx + 4, rowY + imgH + 3, { width: cardW - 8, align: 'center', ellipsis: true, lineBreak: false });
            doc.font('Helvetica').fontSize(6.0).fillColor(C.slate500).text(item.subtitle, cx + 4, rowY + imgH + 12.5, { width: cardW - 8, align: 'center', ellipsis: true, lineBreak: false });
          });

          doc.y = rowY + cardH + 6;
        }
        doc.y += 3;
      }
    };

    renderGalleryPage('05-A', 'VISUAL GALLERY — DIGITAL MOCKUPS (Wall Art, Planners, Cards & Stickers)', C.cyan, DIGITAL_GALLERY);

    // =========================================================================
    // PAGE 8 — READY MOCKUP GALLERY PART 2: PHYSICAL MOCKUPS (ALL 19 TEMPLATES)
    // =========================================================================
    renderGalleryPage('05-B', 'VISUAL GALLERY — PHYSICAL MOCKUPS (Apparel, Mugs, Bags, Candles & Decor)', C.gold, PHYSICAL_GALLERY);

    // =========================================================================
    // PAGE 9 — SECTION 07 (MASTER COMMANDS TABLE) + SECTION 08 (WHATSAPP QR, ANTI-BAN & TROUBLESHOOTING)
    // =========================================================================
    addFixedPage();
    drawBand('07', 'Master Automation Commands Table (Telegram, WhatsApp QR & In-App Console)', C.cyan);

    const cmds: Array<[string, string]> = [
      ['/help', 'Tamam available commands aur Roman Urdu examples mobile par mangwayein.'],
      ['/niche <keyword>', 'Live Etsy niche research: avg/min/max price, $5 Sweet Spot, competition & top tags.'],
      ['/tags <keyword>', '13 verified buyer-intent Etsy tags (har tag 2 se 20 characters ke andar).'],
      ['/listing <product>', 'Complete 140-char Etsy SEO Title, 13 unique tags, description aur pricing.'],
      ['/shop <shop_name>', 'Competitor Etsy shop stats, est. sales aur high-frequency winning tags report.'],
      ['/profit <sale> <cost> [ship]', 'Etsy fees kaat kar exact Net Profit aur Margin % calculate karta hai.'],
      ['/mockup <product> | <scene>', 'Cloudflare FLUX se 3 sec mein HD zero-watermark mockup photo bhejta hai.'],
      ['[Photo/Video] + /media', '1st photo = Thumbnail #1, agli 4 = Mockups #2–#5, video = 8-Sec Product Video.'],
      ['/media status | /media clear', 'Check karein kitni media tray mein ready hai, ya tray ko clear karein.'],
      ['/queue <product> <price> + YES', 'Human-Speed Draft Queue preview aur "YES" reply se Official Etsy API v3 upload.'],
      ['/watch <keyword> | /watchlist', 'Watchlist mein keyword add karein aur price >=15% / score +10 alerts dekhein.'],
      ['/shops | /use <num> | /quota', 'Bound shop check, daily 12/25 cap status aur /pause ya /resume queue control.'],
    ];

    // Table header
    const thY = doc.y + 1;
    doc.roundedRect(margin, thY, contentW, 18, 3).fill(C.panel);
    doc.font('Helvetica-Bold').fontSize(7.8).fillColor('#FFFFFF').text('COMMAND', margin + 8, thY + 5, { width: 158, lineBreak: false });
    doc.font('Helvetica-Bold').fontSize(7.8).fillColor('#FFFFFF').text('KAAM (ROMAN URDU EXPLANATION)', margin + 170, thY + 5, { width: contentW - 178, lineBreak: false });
    doc.y = thY + 20;

    cmds.forEach(([cmd, desc], idx) => {
      const cy = doc.y;
      doc.roundedRect(margin, cy, contentW, 18.5, 2).fill(idx % 2 === 0 ? '#F8FAFC' : '#FFFFFF');
      doc.font('Helvetica-Bold').fontSize(7.8).fillColor(C.purple).text(cmd, margin + 8, cy + 5, { width: 158, lineBreak: false });
      doc.font('Helvetica').fontSize(7.8).fillColor(C.slate700).text(desc, margin + 170, cy + 5, { width: contentW - 176, lineBreak: false });
      doc.y = cy + 19.5;
    });

    doc.y += 7;
    drawBand('08', 'WhatsApp QR Bot, Built-In Anti-Ban Safety Shield & Troubleshooting', C.cyan);

    drawSub('A. WhatsApp QR Bot Pairing (No Meta Cloud API Needed!)');
    drawBullet('Tab 5 ("Bot & Webhooks") -> "WhatsApp Direct QR" -> "Connect / Generate QR" click karein -> Mobile WhatsApp mein Linked Devices -> Link a Device -> QR scan karein.', '30-Sec Pairing');
    drawBullet('Privacy mode hamesha "Self-Chat & Allowed Numbers Only" rakhein. Apne hi "Message Yourself" chat mein /niche, /listing, /mockup, /media ya /queue bhejein — Pappu foran jawab dega!', 'Private Mobile Control');

    doc.y += 3;
    drawSub('B. Built-In Etsy Anti-Ban Safety Shield');
    drawBullet('By default har listing pehle DRAFT mode mein jati hai taake aap Etsy par final review kar sakein.', 'Draft-First Protection');
    drawBullet('New Shop (Safest Default) = Max 12 drafts/day + 180–360 sec random human delay. Established Shop (6+ months) = Max 25/day + 120–240 sec delay. 401/403/429 error aate hi Queue AUTO-PAUSE + alert!', 'Daily Caps & Human Delays');
    drawBullet('48-Brand Trademark Warning Scanner (Disney, Nike, Marvel, Harry Potter, Gucci waghera) galti se pehle warning deta hai.', 'Trademark Guard');

    doc.y += 3;
    drawSub('C. Troubleshooting & Quick Fixes');
    drawBullet('Header mein "API Keys" button (ya Ctrl+K) dabayein -> Save & Activate Live — software band ya reinstall karne ki zaroorat nahi.', 'API Keys Update / Cloudflare Check');
    drawBullet('Kisi AI provider ki free limit poori ho jaye toh fikr nahi — app khud aglay configured FREE provider par auto-shift ho jati hai. Naye models ke liye "Sync Models" dabayein.', 'AI Rate Limit / Auto-Shift');
    drawBullet('Same PC par uninstall/reinstall par AppData (License, Keys, Custom Templates, Launch Packs) delete nahi hota aur license khud restore ho jati hai. PC hardware badalne par WhatsApp par rabta karein.', 'Reinstall Recovery');

    // =========================================================================
    // PAGE 10 — SECTION 10 (PHASE-1: 5 NAYE RESEARCH BUTTONS, SERIES-WISE)
    // =========================================================================
    addFixedPage();
    drawBand('10', 'Phase-1: 5 Naye Research Buttons (Series-Wise: Trending Se Calendar Tak)', C.cyan);
    drawCallout(
      'RESEARCH TAB MEIN 5 NAYE BUTTON — PURANE KE BAAD SERIES-WISE LAGE HAIN!',
      'Niche & Tag Research ke baad ab 5 naye buttons hain: 1) Trending Niches, 2) Score Card, 3) Tag Insights, 4) Listing Audit, 5) Seasonal Calendar. Har jawab 7 Free AI Providers + auto-fallback se aata hai — koi key na ho to bhi kaam chalta hai!',
      '#ECFDF5',
      '#6EE7B7',
      '#047857'
    );

    drawSub('A. 5 Buttons Series-Wise (Jis Order Mein Upar Nazar Aate Hain)');
    drawBullet('1-click ready niche pills (candle, wall art, tote bag waghera) — kisi bhi pill par click karte hi poori research chal kar Score Card par khul jati hai.', '1. Trending Niches');
    drawBullet('Har niche ka 0-100 Opportunity Score, Growing/Stable/Declining trend arrow, demand/difficulty labels aur Red-Ocean (sakht muqabla) warnings.', '2. Score Card');
    drawBullet('13 Etsy tags ki frequency aur competition analysis — kaunsa tag winning hai, kaunsa saturated (single-word) hai, sab saaf nazar aata hai.', '3. Tag Insights');
    drawBullet('Apni listing ka title, tags aur price paste karein — score, missing winning tags aur price mashwara; 1-click AI Optimize se foran behtar banayein.', '4. Listing Audit');
    drawBullet('Christmas, Valentine, Mother\'s Day, Father\'s Day, Halloween ke liye auto List-By date (mauqe se 45 DIN PEHLE); Eid ke liye Islamic calendar reminder.', '5. Seasonal Calendar');

    doc.y += 4;
    drawSub('B. 3 Excel CSV Exports (Teeno Jagah Se 1-Click Download)');
    drawBullet('Niche Research, Batch Keyword Analyzer aur Competitor Shop Spy — teeno se Excel-ready UTF-8 CSV. Type column (Digital / Physical / Unknown) ke saath Digital rows sab se upar sorted!', '1-Click CSV');

    // =========================================================================
    // PAGE 11 — SECTION 11 (PHASE-2: LISTING ANALYSER, REVIEW INSIGHTS, SEEKER, LIBRARY)
    // =========================================================================
    addFixedPage();
    drawBand('11', 'Phase-2: Listing Analyser, Review Insights, Product Seeker & Library', C.gold);
    drawCallout(
      'COMPETITOR LISTING + CUSTOMER REVIEWS + PRODUCT IDEAS + SAVED LIBRARY!',
      'Research tab mein Phase-2 ke 4 naye buttons aaye hain — Listing Analyser ke baad Review Insights, phir Product Seeker, aur aakhir mein Library. Sortable tables aur manual-entry fallback ke saath koi button kabhi khaali nahi rehta!',
      '#FFFBEB',
      '#FCD34D',
      '#92400E'
    );

    drawSub('A. 4 Buttons Series-Wise (Jis Order Mein Upar Nazar Aate Hain)');
    drawBullet('Kisi bhi Etsy listing ka link ya listing-ID paste karein — Etsy API key ho to auto-load, warna manual entry (title/price/tags) — phir side-by-side compare aur 1-click Library save.', '6. Listing Analyser');
    drawBullet('Customer reviews paste karein — AI tareef (praise), shikayat (complaints) aur behtari (improvement) points ka khulasa nikal kar deta hai.', '7. Review Insights');
    drawBullet('Keyword likhein — sellable product ideas + ready AI design prompts; har pasandeeda item 1-click mein Library mein save ho jata hai.', '8. Product Seeker');
    drawBullet('Aapki saari saved research aur product ideas browser mein mehfooz (localStorage) — dobara kholein, compare karein ya CSV nikalein. Brand Builder aur Make Products ki items bhi yahin save hoti hain!', '9. Library');

    doc.y += 4;
    drawSub('B. Sortable Tables & Smart Manual Fallback');
    drawBullet('Batch Keywords table ab column-sortable hai — kisi bhi header (Keyword, Listings, Avg Price, Difficulty, Opportunity) par click karke sort karein.', 'Click-Header Sort');
    drawBullet('Etsy API key ya internet result na mile to har tool manual entry ka rasta deta hai — Etsy page se copy-paste karein, analysis phir bhi poori milti hai.', 'Manual Entry');

    // =========================================================================
    // PAGE 12 — SECTION 12 (PHASE-3: BRAND BUILDER, LOGO/BANNER, MAKE PRODUCTS, SHOP REPORT)
    // =========================================================================
    addFixedPage();
    drawBand('12', 'Phase-3: AI Brand Builder, Logo & Banner, Make Products & Shop Report', C.cyan);
    drawCallout(
      'MOCKUP STUDIO MEIN 3 NAYE TOOLS + NAYA TOP TAB 6 · SHOP REPORT!',
      'Mockup Studio mein AI form ke neeche naya Studio Tools section hai (3 tabs), aur sab se upar Top Series bar mein naya 6 · Shop Report tab! Sab kuch parallel multi-tasking mein ek saath chalta hai.',
      '#EFF6FF',
      '#93C5FD',
      '#1D4ED8'
    );

    drawSub('A. Studio Tools — 3 Tabs Series-Wise (Jis Order Mein Nazar Aate Hain)');
    drawBullet('Shop ka naam + style likhein — AI poora brand pack banata hai: tagline, brand colors, niche direction aur design prompts.', '1. AI Brand Builder');
    drawBullet('Etsy Shop Icon (500x500) aur Big Banner (3360x840) — free generator se exact size mein HD PNG download, seedha shop par lagayein!', '2. Logo & Banner Design');
    drawBullet('Niche likhein — sellable product ideas + ready AI design prompts; pasandeeda items 1-click mein Library (Research tab) mein save!', '3. Make Products');

    doc.y += 4;
    drawSub('B. Naya Top Tab: 6 · Shop Report (Revenue, Fees & Net Profit)');
    drawBullet('OAuth se verified shop ka asli data — Revenue, Etsy Fees aur Net Profit; 1-click mein Excel-ready CSV download karein.', 'Shop Report Tab');
    drawBullet('Top Series bar (1 · Hunting -> 2 · SEO -> 3 · Mockups -> 4 · Publish -> 5 · Bots -> 6 · Report + AI Chat) — khuli tabs background mein parallel chalti rehti hain!', 'Parallel Tabs');

    // =========================================================================
    // PAGE 13 — SECTION 13 (PHASE-4: AI IMAGE STUDIO + AI CHAT ASSISTANT GUIDE)
    // =========================================================================
    addFixedPage();
    drawBand('13', 'Phase-4: AI Image Studio + AI Chat Assistant (Mukammal Guide)', C.gold);
    drawCallout(
      'DO NAYE BUTTON — PROMPT AUTO-COPY + CHHOTI 430x740 POPUP WINDOW!',
      'Mockup Studio mein AI form ke neeche AI Studio section hai: 2 buttons + image wapas lane ka attach zone. Koi auto-download ya scraping nahi — aap khud Generate dabate hain, image khud copy/paste ya upload karte hain!',
      '#FFFBEB',
      '#FCD34D',
      '#92400E'
    );

    drawSub('A. Button 1: AI Image Studio (Bina Login Ke Chalta Hai)');
    drawBullet('Button dabate hi aapka current prompt auto-copy ho jata hai + Toast: Prompt copied! — saath hi 430x740 ki chhoti popup window khulti hai.', '1-Click Open');
    drawBullet('Wahan apna prompt paste karein, Art Style/Shape aur How many chunein, Generate dabayein — neeche scroll karke pasand ki image Copy ya Download karein.', 'Generate Tariqa');

    doc.y += 2;
    drawSub('B. Button 2: AI Chat Assistant (Sirf Pehli Baar Free Login)');
    drawBullet('Doosra button AI Chat kholta hai (compact in-app workspace, same session) — pehli baar ek-daafa free login, uske baad EXE mein bhi session yaad rehta hai. Left sidebar aur Top navigation bar dono mein alag AI Chat Assistant tab maujood hai!', 'Chat + Sidebar/Top Tab');

    doc.y += 2;
    drawSub('C. Image Wapas App Mein Kaise Lagayein (3 Aasaan Tareeqay)');
    drawBullet('Copy ki hui image par app mein kahin bhi Ctrl+V dabayein; ya Paste Copied Image button; ya download ki file ko drag-drop / Upload Generated Image (PNG/JPG/WEBP, auto 2048px) — phir Attach to Pack (pehle Launch Pack select karein!).', 'Paste / Upload / Attach');

    doc.y += 2;
    drawSub('D. Mobile Bot Command: aiimage (Manual Command)');
    drawBullet('Telegram/WhatsApp par likhein: aiimage cute soy candle logo with leaves — bot ready-to-paste prompt + chhota guide wapas bhejta hai. Popup na khule to browser mein popups allow karein!', 'aiimage <prompt>');

    // =========================================================================
    // PAGE 14 — SECTION 14 (LIVE TESTING SAWAL-JAWAB: SCORE CARD, TAGS, DATA UNAVAILABLE, PASTE, KEYS)
    // =========================================================================
    addFixedPage();
    drawBand('14', 'Live Testing Sawal-Jawab (Score Card, Tags, Data Unavailable)', C.cyan);
    drawCallout(
      'YE SAWAL ASAL TESTING MEIN AAYE — JAWAB YAHIN PARHEIN!',
      'App chalate waqt jo confusion hui uska hal neeche series-wise likha hai. Support par yehi baatein baar-baar poochi jati hain — pehle ye page parhein!',
      '#ECFDF5',
      '#6EE7B7',
      '#047857'
    );

    drawSub('A. Score Card Khali ("No Score Card yet")');
    drawBullet('Research run karne ke foran baad Score Card kholein. Naye version mein aakhri result browser mein save rehta hai - tab badalne ya refresh ke baad bhi Score Card + Tag Insights wahi milte hain.', 'Kyun aya tha?');
    drawBullet('Phir bhi khali mile to Niche Research mein keyword dobara run karein, ya "Go to Niche Research" dabayein. Score Card par "Build SEO" dabane se tags seedha SEO mein chale jate hain.', 'Hal');

    doc.y += 4;
    drawSub('B. Tag Insights: "Copy Top 13" Aur "Export CSV"');
    drawBullet('"Copy Top 13" dabate hi 13 winning tags copy ho jate hain - seedha Tab 2 ke "Reference Winning Tags (Comma Separated)" box mein paste karein.', '"Copy Top 13"');
    drawBullet('"Export CSV" se tags ki Excel-ready file download hoti hai. Niche Research tab mein bhi pooray result ki CSV milti hai.', '"Export CSV"');

    doc.y += 4;
    drawSub('C. Views / Favorites Mein "Data unavailable"');
    drawBullet('Ye column asal Etsy API ka data mangta hai. Etsy API Keystring "Not Set" ho to AI wale result mein views/favorites nahi hote - is liye "Data unavailable" likha aata hai.', 'Matlab');
    drawBullet('Price aur tags AI ke andaze hote hain (wo theek hain). Asal views/favs chahiye to Etsy API keystring lagayein (Section 02-B).', 'Hal');

    doc.y += 4;
    drawSub('D. Tags Kahan Paste Karoon? (Tab 2)');
    drawBullet('Pehle "Product Idea / Primary Keyword" mein apna keyword likhein (warna laal error: "Enter a product idea or keyword first."), phir tags "Reference Winning Tags (Comma Separated)" mein paste karke "Generate Complete SEO Listing" dabayein.', 'Tarteeb');
    drawBullet('Aasaan tareeqa: Score Card ka "Build SEO" button - tags khud wahan bhar jate hain.', 'Auto-fill');

    doc.y += 4;
    drawSub('E. Listing Se Mockup Tak ("Save & Create Mockups")');
    drawBullet('Listing banne ke baad "Save Launch Pack" dabayein (sabz "Saved" tik), phir "Save & Create Mockups" - seedha mockup studio khulta hai. Apni listing wahan sab se neeche "Attach to Etsy Launch Pack" wale dropdown mein hoti hai.', 'Rasta');
    drawBullet('Mockup ke baad "Set as Listing Thumbnail #1" (cover) ya "Add as Listing Mockup" dabayein, phir neeche "Attach to Etsy Launch Pack" mein "Attach" - sabz "Attached" tik aana chahiye.', '"Attach"');

    doc.y += 4;
    drawSub('F. Mockup Par Apna Design ("Design Studio" / "AI Image Studio")');
    drawBullet('Mockup mein default design nazar aaye to "Artwork Source" mein dusra button "Design Studio" dabayein, ya apni PNG "Upload PNG / SVG" se lagayein - mockup aapke design ke sath ban jayega.', 'Apna design');
    drawBullet('Nayi tasveer AI se banwani ho to "AI Image Studio" dabayein, wahan Generate karke Copy karein, wapas aakar "Paste Copied Image" ya "Upload Generated Image" se layein, phir "Attach to Pack".', '"AI Image Studio"');

    doc.y += 4;
    drawSub('G. API Keys Kahan Lagani Hain? (Render Par Wipe Ka Masla)');
    drawBullet('App ke andar Settings mein save ki keys Render par har deploy (nayi ZIP upload) ke baad wipe ho jati hain. Is liye keys Render dashboard ke Environment section mein ek dafa dal dein — wahan permanent rehti hain.', 'Permanent hal');

    // =========================================================================
    // =========================================================================
    // PAGE 15 — SECTION 15 (HAR BUTTON KO KYA CHAHIYE + OAUTH + RENDER KEYS)
    // =========================================================================
    addFixedPage();
    drawBand('15', 'Har Button Ko Kya Chahiye + OAuth + Render Keys', C.gold);
    drawCallout(
      'BUTTON DABANE SE PEHLE YE PAGE PARHEIN!',
      'Jis button ko jo chahiye wo ready na ho to app error nahi, seedha batata hai. Neeche har tab ki zaroorat, OAuth tareeqa aur Render keys ek jagah!',
      '#FFFBEB',
      '#FCD34D',
      '#92400E'
    );

    drawSub('A. Har Button Ko Kya Chahiye (Ek Nazar)');
    drawBullet('License verify (internet) + kam se kam 1 AI key (Gemini free). Baqi free keys fallback ke liye.', 'Setup (ek dafa)');
    drawBullet('Niche Research: 1 AI key (keystring ho to asal data, warna AI andaza). Score Card / Tag / Audit / Calendar: pehle result chahiye. Library / CSV: local, koi key nahi.', 'Tab 1 (Research)');
    drawBullet('Listing Analyser / Review / Seeker / Watchlist: 1 AI key. Tab 2 SEO: us provider ki key (Auto = jo save ho).', 'Tab 1-2');
    drawBullet('Templates built-in (koi key nahi). Puter = browser sign-in. Cloudflare FLUX = CLOUDFLARE keys. Pollinations = muft. Brand / Logo / Make = 1 AI key.', 'Tab 3 (Mockups)');
    drawBullet('Save / Draft local. Publish / Queue: OAuth LAZMI (bina shop nahi). Tab 5 Telegram = BotFather token; WhatsApp = QR ya Phone Pairing Code.', 'Tab 4-5');
    drawBullet('Shop Report: OAuth LAZMI (bina OAuth "Connect Etsy Shop" message). AI Chat Assistant: koi AI API key zaroori nahi (sirf pehli baar free login).', 'Tab 6-7');

    doc.y += 4;
    drawSub('B. Etsy OAuth Connect (4 Steps)');
    drawBullet('Apni seller shop pehle Etsy par live karein (bina shop OAuth nahi hota).', '1. Shop');
    drawBullet('Settings & Keys me "Official Etsy Account Login (OAuth v3)" dabayein.', '2. Button');
    drawBullet('Etsy page par Allow / approve karein — wapas app khud connected dikhayega.', '3. Approve');
    drawBullet('Ek shop lock ho jayegi. Queue / Publish / Report khul jayenge.', '4. Lock');

    doc.y += 4;
    drawSub('C. Render Par Keys (Wipe Se Bachao)');
    drawBullet('App Settings ki keys har deploy (nayi ZIP) par wipe hoti hain.', 'Masla');
    drawBullet('Render dashboard ke Environment me ye naam se ek dafa dal dein: GEMINI_API_KEY, GROQ_API_KEY, OPENROUTER_API_KEY, GITHUB_MODELS_TOKEN, MISTRAL_API_KEY, NVIDIA_API_KEY, CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_API_TOKEN, ETSY_API_KEYSTRING, ETSY_SHARED_SECRET, TELEGRAM_BOT_TOKEN. Permanent rehti hain.', 'Hal');

    // PAGE 16 — SECTION 09 (FULL-PAGE RED LEGAL DISCLAIMER & COMPLIANCE NOTICE — ROMAN URDU + ENGLISH)
    // =========================================================================
    addFixedPage();
    doc.rect(0, 0, pageW, 9).fill(C.red);
    doc.rect(0, pageH - 9, pageW, 9).fill(C.red);

    const frameX = 34;
    const frameY = 38;
    const frameW = pageW - 68;
    const frameH = pageH - 76;
    doc.roundedRect(frameX, frameY, frameW, frameH, 10).fillColor('#FFFDFD').fill().strokeColor(C.red).lineWidth(1.8).stroke();

    doc.font('Helvetica-Bold').fontSize(14).fillColor(C.red).text('SECTION 09 — IMPORTANT LEGAL DISCLAIMER & COMPLIANCE NOTICE', frameX + 18, frameY + 18, { width: frameW - 36, align: 'center' });
    doc.font('Helvetica-Bold').fontSize(10).fillColor('#991B1B').text('ZAROORI AHTIYAT & QANOONI INTIBAAH (PARHNA LAZMI HAI!)', frameX + 18, frameY + 38, { width: frameW - 36, align: 'center' });
    doc.moveTo(frameX + 24, frameY + 56).lineTo(frameX + frameW - 24, frameY + 56).strokeColor('#FCA5A5').lineWidth(0.9).stroke();

    // Roman Urdu Critical Warning Box
    const urY = frameY + 66;
    doc.roundedRect(frameX + 20, urY, frameW - 40, 146, 6).fillColor('#FEF2F2').fill().strokeColor('#FCA5A5').lineWidth(0.9).stroke();
    doc.font('Helvetica-Bold').fontSize(9.2).fillColor(C.red).text('1. NEW ETSY SHOP WARNING — DIN MEIN 12 SE ZYADA LISTINGS NA LAGAYEIN!', frameX + 30, urY + 10, { width: frameW - 60 });
    doc.font('Helvetica').fontSize(8.4).fillColor('#7F1D1D').text(
      'Naye Etsy account (0–6 mahine) par rozana 12 se zyada listings ya tez bulk upload Etsy security bot ko trigger kar sakta hai jisse account suspend ya ban ho sakta hai. Shuru ke 14 din sirf 3–6 Draft listings/day lagayein. Ek PC par bar-bar alag Etsy accounts ya shared free VPN chalane se ban aa sakta hai.',
      frameX + 30,
      urY + 24,
      { width: frameW - 60, lineGap: 2 }
    );
    doc.font('Helvetica-Bold').fontSize(9.2).fillColor(C.red).text('2. PERMANENT 1-SHOP LOCK, TRADEMARK & ZIMMEDARI (ROMAN URDU)', frameX + 30, urY + 72, { width: frameW - 60 });
    doc.font('Helvetica').fontSize(8.4).fillColor('#7F1D1D').text(
      'Ek license key = sirf EK verified Etsy shop, hamesha ke liye (shop tabdeel nahi ho sakti; nayi shop ke liye nayi license key lein). Kabhi bhi branded/trademarked naam (Nike, Disney, Marvel, Harry Potter, Gucci, Apple, Barbie, Pokemon, Sanrio waghera) title, tags, images ya video mein istemal na karein. Agar user safety caps cross kare, free third-party APIs ki limits/rules badlein, ya copyright/ToS khilaf-warzi se shop restrict/ban ho toh S S Soft Automation Technologies zimmedar NAHI hogi.',
      frameX + 30,
      urY + 86,
      { width: frameW - 60, lineGap: 2 }
    );

    // 6 Formal English Compliance Clauses (exact v4 legal protection updated for v5!)
    const clauses: Array<[string, string]> = [
      [
        '1. INDEPENDENT THIRD-PARTY SOFTWARE:',
        '"Pappu Only Etsy" is an independent commercial desktop productivity suite developed solely by S S Soft Automation Technologies. This software is NOT affiliated with, endorsed by, sponsored by, or officially connected to Etsy, Inc., Google LLC, Groq, OpenRouter, GitHub, Mistral, NVIDIA, Puter, Cloudflare, Inc., Telegram Messenger, or Meta/WhatsApp.',
      ],
      [
        '2. BUYER RESPONSIBILITY FOR ETSY POLICIES & SHOP HEALTH:',
        'Etsy enforces strict Seller Policies, Handmade/Creativity Standards, Intellectual Property rules, and API rate limits. Although Pappu Only Etsy includes Draft-First publishing, human-like delays, daily safety caps, and a 48-Brand Trademark Warning Scanner, the buyer/shop owner holds 100% sole legal and operational responsibility for every listing, title, tag, photo, video, and trademark published to their Etsy shop. S S Soft Automation Technologies shall NOT be held liable for any Etsy shop warning, listing removal, reserve, or account suspension.',
      ],
      [
        '3. USER-OWNED API KEYS & FREE QUOTA LIMITS:',
        'All third-party AI and cloud services (Gemini, Groq, OpenRouter, GitHub Models, Mistral, NVIDIA, Puter.com, Cloudflare Workers AI, Telegram Bot API, Etsy Open API v3) operate strictly under the buyer\'s own free or paid accounts and each provider\'s respective Terms of Service and rate limits. S S Soft Automation Technologies does not control third-party API uptime, limits, or pricing changes.',
      ],
      [
        '4. COPYRIGHT & INTELLECTUAL PROPERTY:',
        'Buyers must only upload and publish original artwork, properly licensed designs, mockups, and videos they have legal rights to sell. Do NOT list branded, copyrighted, or trademarked characters/logos.',
      ],
      [
        '5. LICENSE LOCK, NO AUTO-UPDATER & UPGRADE POLICY:',
        'Each license key is verified via KeyVault and bound to 1 verified Etsy shop (strictly non-transferable / non-refundable once activated). Unauthorized redistribution, cracking, or sharing of license keys will result in permanent license revocation. Automatic background updates are intentionally disabled for desktop stability.',
      ],
      [
        '6. ACCEPTANCE OF TERMS:',
        'By installing, activating, or using Pappu Only Etsy, you acknowledge that you have read, understood, and agreed to all terms above in full. The company\'s responsibility is limited strictly to providing the software and this user manual.',
      ],
    ];

    doc.y = urY + 158;
    for (const [heading, body] of clauses) {
      doc
        .font('Helvetica-Bold')
        .fontSize(8.4)
        .fillColor('#991B1B')
        .text(`${heading} `, frameX + 24, doc.y, { width: frameW - 48, continued: true, lineGap: 1.8 })
        .font('Helvetica')
        .fillColor('#7F1D1D')
        .text(body, { lineGap: 1.8 });
      doc.y += 7;
    }

    // Bottom Official Support Footer inside red frame
    const ftY = frameY + frameH - 60;
    doc.moveTo(frameX + 24, ftY).lineTo(frameX + frameW - 24, ftY).strokeColor('#FCA5A5').lineWidth(0.9).stroke();
    doc.font('Helvetica-Bold').fontSize(10.5).fillColor('#991B1B').text('S S SOFT AUTOMATION TECHNOLOGIES', frameX + 20, ftY + 9, { width: frameW - 40, align: 'center' });
    doc.font('Helvetica-Bold').fontSize(8.8).fillColor('#7F1D1D').text('Official Support: admin@sairatex.com   |   WhatsApp: +92 316 1146799', frameX + 20, ftY + 25, { width: frameW - 40, align: 'center' });
    doc.font('Helvetica').fontSize(7.8).fillColor('#B91C1C').text('© 2026 S S Soft Automation Technologies. All Rights Reserved.  |  Page 16 of 16', frameX + 20, ftY + 40, { width: frameW - 40, align: 'center' });

    // =========================================================================
    // STAMP RUNNING HEADER & FOOTER ON CONTENT PAGES (Pages 2 to 14)
    // =========================================================================
    const range = doc.bufferedPageRange();
    const totalPages = range.count;
    for (let p = 1; p < totalPages - 1; p++) {
      doc.switchToPage(p);
      doc.font('Helvetica-Bold').fontSize(7.4).fillColor(C.panel).text('PAPPU ONLY ETSY v8  |  S S SOFT AUTOMATION TECHNOLOGIES', margin, 16, { width: contentW * 0.65, lineBreak: false });
      doc.font('Helvetica-Bold').fontSize(7.4).fillColor('#0E7490').text(`USER MANUAL  ·  PAGE ${p + 1} OF ${totalPages}`, margin + contentW * 0.65, 16, { width: contentW * 0.35, align: 'right', lineBreak: false });
      doc.moveTo(margin, 29).lineTo(pageW - margin, 29).strokeColor(C.cyan).lineWidth(0.8).stroke();

      doc.moveTo(margin, pageH - 32).lineTo(pageW - margin, pageH - 32).strokeColor('#E2E8F0').lineWidth(0.6).stroke();
      doc.font('Helvetica').fontSize(7.3).fillColor(C.slate500).text('Support: admin@sairatex.com  |  WhatsApp: +92 316 1146799  |  Commercial Licensed Desktop Software', margin, pageH - 23, { width: contentW - 65, lineBreak: false });
      doc.font('Helvetica-Bold').fontSize(7.3).fillColor(C.panel).text(`Page ${p + 1} of ${totalPages}`, pageW - margin - 65, pageH - 23, { width: 65, align: 'right', lineBreak: false });
    }

    doc.end();
  });
}
