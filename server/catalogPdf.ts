import fs from 'fs';
import path from 'path';
import PDFDocument, { registerStdFonts } from 'pdfkit';
import Helvetica from 'pdfkit/standard-fonts/Helvetica';
import HelveticaBold from 'pdfkit/standard-fonts/HelveticaBold';

registerStdFonts(Helvetica, HelveticaBold);

const C = {
  bg: '#090D16',
  panel: '#111726',
  cyan: '#06B6D4',
  cyanBright: '#22D3EE',
  purple: '#A855F7',
  indigo: '#6366F1',
  gold: '#F59E0B',
  goldBright: '#FBBF24',
  white: '#FFFFFF',
  slate300: '#CBD5E1',
  slate400: '#94A3B8',
  crimsonBg: '#23090C',
  red: '#DC2626',
  redBright: '#EF4444',
};

function resolvePublicFile(baseDirs: string[], ...segments: string[]): string | null {
  for (const dir of baseDirs) {
    if (!dir) continue;
    const full = path.join(dir, ...segments);
    if (fs.existsSync(full)) return full;
  }
  return null;
}

export async function generateClientCatalogPdfBuffer(baseDirs: string[]): Promise<Buffer> {
  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margin: 0,
      bufferPages: true,
      info: {
        Title: 'Pappu Only Etsy — Official Client Catalog & Product Brochure',
        Author: 'S S Soft Automation Technologies',
        Subject: 'Windows Desktop Etsy Automation & AI Studio — Client Catalog',
      },
    });

    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', (err: Error) => reject(err));

    const W = doc.page.width;
    const H = doc.page.height;

    const logoWidePath =
      resolvePublicFile(baseDirs, 'assets', 'pappu-logo-wide.png') ||
      resolvePublicFile(baseDirs, 'assets', 'pappu-logo.png');

    const drawDarkPageFrame = (pageNumber?: number) => {
      doc.rect(0, 0, W, H).fill(C.bg);
      // Outer neon cyan frame + subtle inner purple hairline (matching reference style)
      doc.rect(26, 26, W - 52, H - 52).strokeColor(C.cyan).lineWidth(1.5).stroke();
      doc.rect(31, 31, W - 62, H - 62).strokeColor(C.indigo).lineWidth(0.7).stroke();

      if (pageNumber) {
        doc
          .font('Helvetica')
          .fontSize(9)
          .fillColor(C.slate400)
          .text(`— ${pageNumber} —`, 0, H - 52, { width: W, align: 'center', lineBreak: false });
      }
    };

    const drawCheckRow = (y: number, title: string, desc: string) => {
      // Crisp cyan checkmark icon drawn with vector lines
      doc.save();
      doc
        .moveTo(64, y + 7)
        .lineTo(68, y + 11)
        .lineTo(76, y + 3)
        .strokeColor(C.cyanBright)
        .lineWidth(1.9)
        .stroke();
      doc.restore();

      doc.font('Helvetica-Bold').fontSize(12).fillColor(C.white).text(title, 86, y, { width: W - 150 });
      doc.font('Helvetica').fontSize(10).fillColor(C.slate300).text(desc, 86, y + 16, { width: W - 150 });
    };

    // =========================================================================
    // PAGE 1 — MIDNIGHT DARK COVER (Theme-Matched Pappu Logo, NO WASADISA Text)
    // =========================================================================
    drawDarkPageFrame();

    doc
      .font('Helvetica-Bold')
      .fontSize(12.5)
      .fillColor(C.goldBright)
      .text('COMMERCIAL DESKTOP SUITE', 0, 68, { width: W, align: 'center' });

    const imgW = 310;
    const imgH = 248;
    const imgX = (W - imgW) / 2;
    const imgY = 104;
    if (logoWidePath) {
      try {
        doc.save();
        doc.roundedRect(imgX, imgY, imgW, imgH, 12).clip();
        doc.image(logoWidePath, imgX, imgY, { width: imgW, height: imgH, cover: [imgW, imgH] });
        doc.restore();
        doc.roundedRect(imgX, imgY, imgW, imgH, 12).strokeColor(C.cyanBright).lineWidth(1.8).stroke();
      } catch {
        // Ignore image error
      }
    }

    doc
      .font('Helvetica-Bold')
      .fontSize(34)
      .fillColor(C.white)
      .text('PAPPU ONLY ETSY', 0, imgY + imgH + 34, { width: W, align: 'center' });

    doc
      .font('Helvetica-Bold')
      .fontSize(13.5)
      .fillColor(C.cyanBright)
      .text('Windows Desktop Etsy Automation & AI Studio', 0, imgY + imgH + 80, { width: W, align: 'center' });

    doc
      .font('Helvetica-Bold')
      .fontSize(14.5)
      .fillColor(C.goldBright)
      .text('Ek Hi Software — Research Se Listing Tak Sab Kuch', 0, imgY + imgH + 108, {
        width: W,
        align: 'center',
      });

    doc.rect(W / 2 - 90, imgY + imgH + 138, 180, 1.5).fill(C.cyan);

    doc
      .font('Helvetica-Bold')
      .fontSize(12.5)
      .fillColor(C.purple)
      .text('7 FREE AI PROVIDERS  •  KOI MONTHLY TOOL FEE NAHI', 0, imgY + imgH + 156, {
        width: W,
        align: 'center',
      });

    doc
      .font('Helvetica')
      .fontSize(10.5)
      .fillColor(C.slate300)
      .text(
        'Live Auto-Model Sync · 41 Mockups + Optional 3D Preview · Safe Etsy OAuth Queue · WhatsApp & Telegram Bots',
        56,
        imgY + imgH + 182,
        { width: W - 112, align: 'center', lineGap: 3 }
      );

    // Bottom Brand Footer
    doc
      .font('Helvetica-Bold')
      .fontSize(12.5)
      .fillColor(C.white)
      .text('S S Soft Automation Technologies', 0, H - 118, { width: W, align: 'center' });
    doc
      .font('Helvetica')
      .fontSize(11)
      .fillColor(C.cyanBright)
      .text('WhatsApp: +92 316 1146799  •  Email: admin@sairatex.com', 0, H - 98, { width: W, align: 'center' });
    doc
      .font('Helvetica')
      .fontSize(10)
      .fillColor(C.slate400)
      .text('Made in Pakistan', 0, H - 78, { width: W, align: 'center' });

    // =========================================================================
    // PAGE 2 — SAB KUCH FREE AI & ALL-IN-ONE FEATURES
    // =========================================================================
    doc.addPage();
    drawDarkPageFrame(2);

    doc
      .font('Helvetica-Bold')
      .fontSize(11)
      .fillColor(C.cyanBright)
      .text('PAPPU ONLY ETSY', 0, 68, { width: W, align: 'center' });
    doc
      .font('Helvetica-Bold')
      .fontSize(28)
      .fillColor(C.white)
      .text('SAB KUCH EK HI JAGAH!', 0, 88, { width: W, align: 'center' });

    const page2Items: Array<[string, string]> = [
      ['7 Free AI Providers + Live Auto-Models', 'Gemini, Groq, OpenRouter, GitHub, Mistral, NVIDIA & Cloudflare — khud model sync + auto-fallback'],
      ['AI Titles, Descriptions & Exact 13 Tags', '140-char Etsy SEO title aur 2-20 char buyer-intent 13 tags ek click mein tayyar'],
      ['Zero-Watermark AI Images & Puter.com', 'Cloudflare FLUX (FREE daily neurons) + Puter.com sign-in (FLUX.2 Pro / GPT Image / Gemini 3 Pro)'],
      ['41 Built-in Realistic Mockup Templates', 'Digital Wall Art, Planners, T-Shirts, Mugs, Tumblers, Tote Bags & Candles — sab ready scenes'],
      ['Optional 3D Product Preview (FREE)', 'Framed Art, Ceramic Mug aur Tote Bag ko 360° ghumayein — halka WebGL1, aam PC par smooth'],
      ['Pro Product Hunting & Watchlist Alerts', 'Est. Sales, $5 Price Sweet Spot, 30-Day Winners, Occasion Calendar & Telegram/WhatsApp alerts'],
      ['Profit & Etsy Fee Calculator', 'Listing, transaction aur payment fees kaat kar asal net munafa pehle hi maloom'],
      ['WhatsApp QR + Telegram Bots', 'Phone se /niche, /seo, /mockup, /watch aur /queue + YES bhejein — PC app kaam kare'],
      ['Parallel Multi-Tasking Top Series Tabs', 'SEO, Mockups, Research aur Queue sab ek saath bina band hue parallel chalayein'],
      ['3 Excel-Ready CSV Exports & Roman Urdu Manual', 'Apna data apne paas CSV mein nikalein + mukammal step-by-step Roman Urdu User Manual'],
    ];

    let y2 = 148;
    for (const [t, d] of page2Items) {
      drawCheckRow(y2, t, d);
      y2 += 56;
    }

    doc
      .font('Helvetica-Bold')
      .fontSize(12)
      .fillColor(C.goldBright)
      .text('Aur sab se barh kar: KOI ALAG MONTHLY AI YA MOCKUP TOOL SUBSCRIPTION NAHI!', 48, H - 104, {
        width: W - 96,
        align: 'center',
      });

    // =========================================================================
    // PAGE 3 — PROTECT YOUR ETSY
    // =========================================================================
    doc.addPage();
    drawDarkPageFrame(3);

    doc
      .font('Helvetica-Bold')
      .fontSize(10.5)
      .fillColor(C.cyanBright)
      .text('APKI SHOP  —  APKI MEHNAT  —  HIFAZAT HAMARI ZIMMEDARI', 0, 72, { width: W, align: 'center' });
    doc
      .font('Helvetica-Bold')
      .fontSize(28)
      .fillColor(C.white)
      .text('PROTECT YOUR ETSY', 0, 96, { width: W, align: 'center' });

    const page3Items: Array<[string, string]> = [
      ['Rozana Mehfooz Limit (Server-Side Lock)', 'Nayi shop: max 12 listings/day — Purani shop (6+ mahine): max 25/day'],
      ['Insani Waqfa (Human-Speed Delays)', 'Har publish ke darmiyan 3–6 minute (180–360 sec) ka natural random gap'],
      ['48-Brand Trademark Warning Scanner', 'Disney, Nike, Marvel, Gucci waghera naam aate hi foran warning — galti se pehle hifazat'],
      ['Permanent 1 License = 1 Verified Shop', 'Shop sirf asli Etsy OAuth verify hone par bind hoti hai — ghalat keystring par koi lock nahi'],
      ['PC Machine-ID + Reinstall Auto-Restore', 'Same PC par Windows/app reinstall karein toh license backup se khud restore ho jati hai'],
      ['Auto-Pause & Duplicate Se Hifazat', 'Etsy 401/403/429 par queue khud pause + alert; stuck publish dobara duplicate nahi banti'],
      ['Apki API Keys & Etsy Login Apke PC Par', 'Tamaam keys aur OAuth tokens sirf aapke local Windows PC par rehte hain — kahin upload nahi'],
    ];

    let y3 = 166;
    for (const [t, d] of page3Items) {
      drawCheckRow(y3, t, d);
      y3 += 72;
    }

    doc
      .font('Helvetica-Bold')
      .fontSize(13)
      .fillColor(C.goldBright)
      .text('Etsy ki policy ka ehtram = shop ki lambi zindagi', 48, H - 110, { width: W - 96, align: 'center' });

    // =========================================================================
    // PAGE 4 — EK PRICE — POORA SAAL (Clean Comparison & Order CTA)
    // =========================================================================
    doc.addPage();
    drawDarkPageFrame(4);

    doc
      .font('Helvetica-Bold')
      .fontSize(11)
      .fillColor(C.cyanBright)
      .text('PAPPU ONLY ETSY', 0, 74, { width: W, align: 'center' });
    doc
      .font('Helvetica-Bold')
      .fontSize(23)
      .fillColor(C.white)
      .text('EK SOFTWARE — MUKAMMAL SYSTEM', 42, 98, { width: W - 84, align: 'center' });

    // Card 1 — Separate Paid Tools
    doc
      .roundedRect(58, 174, W - 116, 134, 10)
      .fillColor(C.panel)
      .fill()
      .strokeColor(C.cyan)
      .lineWidth(1.1)
      .stroke();
    doc
      .font('Helvetica-Bold')
      .fontSize(12.5)
      .fillColor(C.slate400)
      .text('ALAG ALAG PAID TOOLS', 80, 196, { width: W - 160 });
    doc
      .font('Helvetica')
      .fontSize(11.5)
      .fillColor(C.slate300)
      .text('Alag Keyword Research + Alag AI SEO Writer + Alag Mockup Generator + Alag Bot', 80, 222, {
        width: W - 160,
        lineGap: 3,
      });
    doc
      .font('Helvetica-Bold')
      .fontSize(12.5)
      .fillColor(C.goldBright)
      .text('Har mahine alag dollar fees — aur phir bhi sab alag alag platforms!', 80, 272, { width: W - 160 });

    // Card 2 — Pappu Only Etsy All-in-One
    doc
      .roundedRect(58, 332, W - 116, 152, 10)
      .fillColor(C.panel)
      .fill()
      .strokeColor(C.gold)
      .lineWidth(1.3)
      .stroke();
    doc
      .font('Helvetica-Bold')
      .fontSize(12.5)
      .fillColor(C.cyanBright)
      .text('PAPPU ONLY ETSY — SAB KUCH EK HI WINDOWS DESKTOP APP MEIN', 80, 354, { width: W - 160 });
    doc
      .font('Helvetica-Bold')
      .fontSize(13.5)
      .fillColor(C.white)
      .text('Windows Installer (.exe) + Portable (.exe) + Live User Manual', 80, 384, { width: W - 160 });
    doc
      .font('Helvetica')
      .fontSize(10.8)
      .fillColor(C.slate300)
      .text(
        '• 7 Free AI Providers + Puter.com + Cloudflare FLUX (Zero Monthly AI Bill)\n• 1-Time KeyVault Activation (PC-Bound ya Unbound + Same-PC Reinstall Safe)\n• Complete Roman Urdu Step-by-Step Setup & WhatsApp Support',
        80,
        412,
        { width: W - 160, lineGap: 4 }
      );

    // Order & Demo Contact Section
    doc
      .font('Helvetica-Bold')
      .fontSize(14)
      .fillColor(C.goldBright)
      .text('LIVE DEMO, LICENSE KEY AUR ORDER KE LIYE RABTA KAREIN', 48, 534, { width: W - 96, align: 'center' });
    doc
      .font('Helvetica-Bold')
      .fontSize(15)
      .fillColor(C.cyanBright)
      .text('WhatsApp: +92 316 1146799', 48, 566, { width: W - 96, align: 'center' });
    doc
      .font('Helvetica')
      .fontSize(11.5)
      .fillColor(C.slate300)
      .text('Email: admin@sairatex.com   •   S S Soft Automation Technologies   •   Made in Pakistan', 48, 594, {
        width: W - 96,
        align: 'center',
      });

    // =========================================================================
    // PAGE 5 — ! DISCLAIMER ! & ! INTIBAAH ! (Reference Red Dark Card Style)
    // =========================================================================
    doc.addPage();
    doc.rect(0, 0, W, H).fill(C.crimsonBg);
    doc.rect(26, 26, W - 52, H - 52).strokeColor(C.red).lineWidth(1.8).stroke();
    doc.rect(31, 31, W - 62, H - 62).strokeColor('#7F1D1D').lineWidth(0.9).stroke();

    doc
      .font('Helvetica-Bold')
      .fontSize(24)
      .fillColor(C.redBright)
      .text('! DISCLAIMER !', 0, 86, { width: W, align: 'center' });

    const engDisclaimer = [
      'This software works with free third-party AI and cloud services. Their rules, limits and availability can change at any time. S S Soft Automation Technologies is not responsible for any such change.',
      'Pappu Only Etsy is an independent desktop productivity tool and is not affiliated with, sponsored, or endorsed by Etsy, Inc. Etsy policies can change at any time — every action taken on your shop is your own responsibility.',
      'Any loss to a shop caused by user mistakes, trademark violations, exceeding daily limits, or policy changes of Etsy or any third-party service is not the company\'s responsibility.',
      'The company\'s responsibility is limited to providing the software and its user manual.',
    ];

    let dy5 = 140;
    for (const p of engDisclaimer) {
      doc.font('Helvetica').fontSize(11).fillColor('#FDE2E2').text(p, 72, dy5, {
        width: W - 144,
        align: 'center',
        lineGap: 3.5,
      });
      dy5 = doc.y + 16;
    }

    doc.rect(110, dy5 + 8, W - 220, 1.2).fill(C.red);

    doc
      .font('Helvetica-Bold')
      .fontSize(22)
      .fillColor(C.redBright)
      .text('! INTIBAAH !', 0, dy5 + 32, { width: W, align: 'center' });

    const urduDisclaimer = [
      'Ye software mukhtalif muft (free) third-party services ke saath chalta hai. Un ke usool, hudood aur dastiyabi kabhi bhi badal sakti hai — is ki zimmedari company par nahi.',
      'Etsy ki policies kabhi bhi badal sakti hain. Apni shop par kiya gaya har amal, trademark checking aur daily limit ka ehtram aap ki apni zimmedari hai.',
      'Aap ki apni ghalti, ya Etsy ya kisi service ki policy ki tabdeeli se shop ko nuqsan ho to S S Soft Automation Technologies zimmedar nahi hogi.',
      'Company ki zimmedari sirf software aur is ka user manual farahem karna hai.',
    ];

    let uy5 = dy5 + 76;
    for (const p of urduDisclaimer) {
      doc.font('Helvetica').fontSize(11).fillColor('#FDE2E2').text(p, 72, uy5, {
        width: W - 144,
        align: 'center',
        lineGap: 3.5,
      });
      uy5 = doc.y + 16;
    }

    doc
      .font('Helvetica')
      .fontSize(9)
      .fillColor('#FCA5A5')
      .text('— 5 —', 0, H - 52, { width: W, align: 'center', lineBreak: false });

    doc.end();
  });
}
