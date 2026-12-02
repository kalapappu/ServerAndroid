declare module 'pdfkit' {
  interface PDFDocumentOptions {
    size?: string | [number, number];
    margin?: number;
    margins?: { top: number; bottom: number; left: number; right: number };
    autoFirstPage?: boolean;
    bufferPages?: boolean;
    info?: Record<string, string>;
  }

  interface PDFTextOptions {
    width?: number;
    height?: number;
    align?: 'left' | 'center' | 'right' | 'justify';
    continued?: boolean;
    lineBreak?: boolean;
    lineGap?: number;
    ellipsis?: boolean | string;
  }

  interface PDFImageOptions {
    width?: number;
    height?: number;
    cover?: [number, number];
    fit?: [number, number];
  }

  interface StdFontData {
    name: string;
    [key: string]: unknown;
  }

  class PDFDocument {
    constructor(options?: PDFDocumentOptions);
    page: {
      width: number;
      height: number;
      margins: { top: number; bottom: number; left: number; right: number };
    };
    y: number;
    x: number;
    on(event: 'data', cb: (chunk: Buffer) => void): this;
    on(event: 'end', cb: () => void): this;
    on(event: 'error', cb: (err: Error) => void): this;
    addPage(options?: PDFDocumentOptions): this;
    save(): this;
    restore(): this;
    clip(): this;
    rect(x: number, y: number, w: number, h: number): this;
    roundedRect(x: number, y: number, w: number, h: number, r: number): this;
    circle(x: number, y: number, r: number): this;
    moveTo(x: number, y: number): this;
    lineTo(x: number, y: number): this;
    lineWidth(w: number): this;
    fill(color?: string): this;
    fillColor(color: string): this;
    stroke(color?: string): this;
    strokeColor(color: string): this;
    font(name: string): this;
    fontSize(size: number): this;
    heightOfString(text: string, options?: PDFTextOptions): number;
    text(text: string, x?: number, y?: number, options?: PDFTextOptions): this;
    text(text: string, options?: PDFTextOptions): this;
    moveDown(lines?: number): this;
    image(src: string | Buffer, x?: number, y?: number, options?: PDFImageOptions): this;
    bufferedPageRange(): { start: number; count: number };
    switchToPage(n: number): this;
    end(): void;
  }

  export function registerStdFonts(...fontData: StdFontData[]): void;
  export default PDFDocument;
}

declare module 'pdfkit/standard-fonts/Helvetica' {
  const fontData: { name: string; [key: string]: unknown };
  export default fontData;
}

declare module 'pdfkit/standard-fonts/HelveticaBold' {
  const fontData: { name: string; [key: string]: unknown };
  export default fontData;
}
