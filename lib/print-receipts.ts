// Prints one or many payment receipts (payslips) from a hidden frame, one receipt per page.
// The markup is self-contained, so it prints the same from every panel.

export interface ReceiptItem {
  payment: any;
  studentName: string;
  registrationNumber: string;
}

const esc = (value: unknown) =>
  String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));

const label = (value?: string) => esc((value || '').replace(/_/g, ' '));

function receiptHtml({ payment, studentName, registrationNumber }: ReceiptItem, logo: string) {
  const when = new Date(payment.paid_at || payment.created_at || Date.now()).toLocaleString();
  const row = (k: string, v: string, extra = '') => `<div class="row"><span class="k">${k}</span><span class="v ${extra}">${v}</span></div>`;
  return `
    <section class="receipt">
      <div class="head">
        <img src="${logo}" alt="ZMC" />
        <h2>Official Receipt</h2>
        <p>Zanzibar Metropolitan College</p>
        <p class="small">Receipt No: RCT-${String(payment.id).padStart(6, '0')}</p>
      </div>
      ${row('Student Name:', esc(studentName))}
      ${row('Registration No:', esc(registrationNumber || 'N/A'))}
      ${row('Fee Type:', label(payment.fee_type), 'cap')}
      ${row('Payment Method:', label(payment.method), 'cap')}
      ${row('Control Number:', esc(payment.control_number), 'mono')}
      ${row('Date Processed:', esc(when))}
      <div class="amount"><span>Amount Paid</span><strong>TSH ${Number(payment.amount).toLocaleString()}</strong></div>
      <div class="foot">
        <p>This is an electronically generated receipt.</p>
        <p class="small">Printed on ${esc(new Date().toLocaleString())}</p>
      </div>
      ${payment.status === 'completed' ? '<div class="stamp">PAID</div>' : ''}
    </section>`;
}

const STYLES = `
  @page { size: A5 portrait; margin: 12mm; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  html, body { margin: 0; padding: 0; background: #fff; color: #0f172a; font-family: Arial, Helvetica, sans-serif; }
  .receipt { position: relative; overflow: hidden; padding: 8px 4px; page-break-after: always; break-after: page; }
  .receipt:last-child { page-break-after: auto; break-after: auto; }
  .head { text-align: center; border-bottom: 2px dashed #cbd5e1; padding-bottom: 14px; margin-bottom: 18px; }
  .head img { height: 70px; object-fit: contain; }
  .head h2 { margin: 10px 0 4px; font-size: 20px; letter-spacing: 3px; text-transform: uppercase; color: #0D7377; }
  .head p { margin: 2px 0; font-size: 13px; color: #64748b; }
  .small { font-size: 11px !important; }
  .row { display: flex; justify-content: space-between; gap: 12px; padding: 7px 0; border-bottom: 1px solid #e2e8f0; font-size: 13px; }
  .k { color: #64748b; font-weight: 600; }
  .v { font-weight: 700; text-align: right; }
  .cap { text-transform: capitalize; }
  .mono { font-family: monospace; }
  .amount { display: flex; justify-content: space-between; align-items: center; margin: 20px 0; padding: 16px; border: 1px solid #e2e8f0; border-radius: 10px; background: #f8fafc; }
  .amount span { color: #64748b; font-weight: 700; text-transform: uppercase; font-size: 12px; letter-spacing: 1px; }
  .amount strong { font-size: 22px; color: #0D7377; }
  .foot { text-align: center; border-top: 1px solid #e2e8f0; padding-top: 12px; font-size: 11px; color: #64748b; }
  .foot p { margin: 2px 0; }
  .stamp { position: absolute; top: 45%; left: 50%; transform: translate(-50%, -50%) rotate(-30deg); font-size: 90px; font-weight: 900; opacity: 0.06; pointer-events: none; }
`;

export function printReceipts(items: ReceiptItem[]) {
  if (items.length === 0) return;

  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
  document.body.appendChild(frame);

  const doc = frame.contentDocument;
  const win = frame.contentWindow;
  if (!doc || !win) {
    frame.remove();
    return;
  }

  const logo = `${window.location.origin}/logo.png`;
  const title = items.length === 1 ? `Receipt RCT-${String(items[0].payment.id).padStart(6, '0')}` : `Receipts (${items.length})`;

  doc.open();
  doc.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>${STYLES}</style></head><body>${items
    .map((item) => receiptHtml(item, logo))
    .join('')}</body></html>`);
  doc.close();

  const run = () => {
    win.focus();
    win.print();
    setTimeout(() => frame.remove(), 1500);
  };

  // Wait for the logo, otherwise the preview opens without it.
  const pending = Array.from(doc.images).filter((img) => !img.complete);
  if (pending.length === 0) {
    setTimeout(run, 300);
  } else {
    let left = pending.length;
    const done = () => { if (--left === 0) setTimeout(run, 300); };
    pending.forEach((img) => { img.onload = done; img.onerror = done; });
  }
}
