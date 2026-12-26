declare module 'qrcode/lib/core/qrcode' {
  const QRCode: { create(text: string, options?: { errorCorrectionLevel?: 'L' | 'M' | 'Q' | 'H' }): { modules: { size: number; get(row: number, col: number): number } } };
  export default QRCode;
}
