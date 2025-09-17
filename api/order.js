import fs from 'fs';
import path from 'path';
import PDFDocument from 'pdfkit';
import axios from 'axios';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Método no permitido' });
  }

  try {
    const { customer, method, cart, total, amount, nequi_phone } = req.body;
    if (!customer || !cart) {
      return res.status(400).json({ error: 'Faltan datos' });
    }

    const TELEGRAM_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
    const CHAT_ID = process.env.TELEGRAM_CHAT_ID;

    if (!TELEGRAM_TOKEN || !CHAT_ID) {
      return res.status(500).json({ error: 'Telegram no configurado' });
    }

    // Generar PDF temporal
    const fileName = `receipt-${Date.now()}.pdf`;
    const filePath = path.join('/tmp', fileName);
    await generateReceiptPDF(filePath, { customer, method, cart, total, amount, nequi_phone });

    // Enviar PDF a Telegram
    const url = `https://api.telegram.org/bot${TELEGRAM_TOKEN}/sendDocument`;
    const formData = new FormData();
    formData.append('chat_id', CHAT_ID);
    formData.append('caption', `Comprobante de pago día ${new Date().toLocaleDateString('es-CO')}`);
    formData.append('document', fs.createReadStream(filePath));

    await axios.post(url, formData, { headers: formData.getHeaders() });

    return res.json({ ok: true, message: 'Comprobante generado y enviado a Telegram' });
  } catch (err) {
    console.error('Error en /api/order:', err.message);
    return res.status(500).json({ error: 'Error interno', details: err.message });
  }
}

function generateReceiptPDF(filePath, data) {
  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({ margin: 40 });
      const stream = fs.createWriteStream(filePath);
      doc.pipe(stream);

      doc.fontSize(20).text('Comprobante de pago — DB Fashion', { align: 'center' });
      doc.moveDown();
      doc.fontSize(12).text(`Fecha: ${new Date().toLocaleString()}`);
      doc.moveDown();
      doc.fontSize(14).text('Datos del cliente:');
      doc.fontSize(12).text(`Nombre: ${data.customer.name}`);
      doc.text(`Teléfono: ${data.customer.phone}`);
      doc.text(`Dirección: ${data.customer.address}`);
      doc.moveDown();
      doc.fontSize(14).text('Productos:');
      data.cart.forEach(item => {
        doc.fontSize(12).text(`${item.name} x${item.qty} — $${item.price * item.qty}`);
      });
      doc.moveDown();
      doc.fontSize(14).text(`Total: $${data.total}`);
      if (data.method === 'nequi' || data.method === 'daviplata') {
        doc.moveDown();
        doc.fontSize(12).text(`Método: ${data.method}`);
        doc.text(`Monto pagado: $${data.amount}`);
        if (data.nequi_phone) doc.text(`Número Nequi/Daviplata: ${data.nequi_phone}`);
      }

      doc.end();
      stream.on('finish', resolve);
      stream.on('error', reject);
    } catch (e) {
      reject(e);
    }
  });
}
