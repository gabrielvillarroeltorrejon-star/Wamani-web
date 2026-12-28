import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import dotenv from 'dotenv';
import { getAllowedOrigins } from '../api/_lib/security.js';
import healthHandler from '../api/health.js';
import webpayCreateHandler from '../api/webpay-create.js';
import webpayCommitHandler from '../api/webpay-commit.js';
import sendVoucherHandler from '../api/send-voucher.js';
import adminContentHandler from '../api/admin-content.js';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3001;

app.use(helmet());
app.use(express.json({ limit: '1mb' }));

app.use(cors({
  origin: (origin, callback) => {
    const allowed = getAllowedOrigins();
    if (!origin || allowed.includes(origin)) {
      callback(null, true);
    } else {
      callback(new Error('Bloqueado por política CORS de Wamani Experience'));
    }
  },
  credentials: true
}));

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Demasiadas solicitudes desde esta IP, por favor reintenta más tarde.' }
});
app.use('/api/', apiLimiter);

app.get('/api/health', (req, res) => healthHandler(req, res));
app.post(['/api/webpay-create', '/api/webpay/create'], (req, res) => webpayCreateHandler(req, res));
app.post(['/api/webpay-commit', '/api/webpay/commit'], (req, res) => webpayCommitHandler(req, res));
app.post(['/api/send-voucher', '/api/email/send-voucher'], (req, res) => sendVoucherHandler(req, res));
app.all('/api/admin-content', express.json({ limit: '4mb' }), (req, res) => adminContentHandler(req, res));

app.listen(PORT, () => {
  console.log(`Wamani Experience Backend API escuchando en puerto ${PORT}`);
});
