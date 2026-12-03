import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { cleanRut, formatRut, validateRut } from '../src/shared/lib/rutUtils.ts';
import { sanitizeCsvCell, buildCrmCsvContent } from '../src/features/admin/exportCrmCsv.ts';
import { escapeHtml, sanitizeSubject, validateReturnUrl } from '../api/_lib/security.js';
import { calculateOrderPricing } from '../api/_lib/pricing.js';
import { formatConvertedFromCLP } from '../src/shared/lib/currency.ts';

test('rutUtils valida RUTs de 7 y 8 dígitos y rechaza inválidos', () => {
  assert.equal(cleanRut('12.345.678-5'), '123456785');
  assert.equal(formatRut('123456785'), '12.345.678-5');
  assert.equal(validateRut('11.111.111-1'), true);
  assert.equal(validateRut('7.654.321-6'), true);
  assert.equal(validateRut('7.654.321-0'), false);
  // RUT de 7 dígitos (menor a 10 millones) válido Módulo 11
  assert.equal(validateRut('9.876.543-3'), true);
  assert.equal(validateRut('12.345.678-0'), false);
});

test('exportCrmCsv neutraliza fórmulas peligrosas (CSV Injection)', () => {
  assert.equal(sanitizeCsvCell('=CMD|"/C calc"!A0'), `"'=CMD|""/C calc""!A0"`);
  assert.equal(sanitizeCsvCell('+SUM(A1:A2)'), `"'${'+SUM(A1:A2)'}"`);
  assert.equal(sanitizeCsvCell('@malicious'), `"'@malicious"`);
  assert.equal(sanitizeCsvCell('Juan Pérez'), '"Juan Pérez"');

  const csv = buildCrmCsvContent([
    {
      id: 'b-1',
      buyOrder: 'WAM-2026-1',
      customerName: '=1+1',
      pax: 2,
      totalPrice: 70000,
      passengers: []
    }
  ]);
  assert.ok(csv.includes(`"'=1+1"`));
});

test('security.js escapa HTML, limpia subjects y restringe returnUrl', () => {
  assert.equal(escapeHtml('<script>alert("xss")</script>'), '&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;');
  assert.equal(sanitizeSubject("Hola\r\nBcc: evil@attacker.com"), 'Hola Bcc: evil@attacker.com');
  assert.equal(validateReturnUrl('https://evil.com/steal'), 'https://wamani.cl/checkout');
  assert.equal(validateReturnUrl('https://wamani.cl/checkout?mode=cart'), 'https://wamani.cl/checkout?mode=cart');
});

test('pricing.js recalcula tarifas server-side para tour directo, paquete y carrito', async () => {
  const direct = await calculateOrderPricing({
    mode: 'direct',
    experienceSlug: 'andes-panoramico',
    pax: 3
  });
  assert.equal(direct.pax, 3);
  assert.ok(direct.amount >= 30000);

  const pkg = await calculateOrderPricing({
    mode: 'package',
    packageId: 'pkg-1',
    pax: 2
  });
  assert.equal(pkg.amount, 140000);
  assert.equal(pkg.pax, 2);

  const cart = await calculateOrderPricing({
    mode: 'cart',
    cartItems: [
      { tourId: 'pkg-1', tickets: [{ type: 'adult', quantity: 2 }] }
    ]
  });
  assert.equal(cart.amount, 140000);
  assert.equal(cart.experienceSlug, 'cart');

  const multiCart = await calculateOrderPricing({
    mode: 'cart',
    cartItems: [
      { tourId: 'parque-safari-desde-santiago', tickets: [{ type: 'adult', quantity: 2 }] },
      { tourId: 'concha-y-toro-centro-del-vino', tickets: [{ type: 'adult', quantity: 2 }] }
    ]
  });
  assert.equal(multiCart.pax, 2);
  assert.equal(multiCart.amount, 250000);

  const asymmetricCart = await calculateOrderPricing({
    mode: 'cart',
    cartItems: [
      { tourId: 'parque-safari-desde-santiago', tickets: [{ type: 'adult', quantity: 2 }] },
      { tourId: 'concha-y-toro-centro-del-vino', tickets: [{ type: 'adult', quantity: 3 }] }
    ]
  });
  assert.equal(asymmetricCart.pax, 3);
});

test('mockData incluye variedad real de dificultades y currency.ts formatea sin prefijo duplicado', () => {
  const mockRaw = fs.readFileSync(new URL('../src/entities/experience/api/mockData.ts', import.meta.url), 'utf8');
  const diffs = new Set([...mockRaw.matchAll(/difficulty:\s*'([^']+)'/g)].map(m => m[1]));
  assert.ok(diffs.has('easy'));
  assert.ok(diffs.has('moderate'));
  assert.ok(diffs.has('hard'));

  const usd = formatConvertedFromCLP(100000, 'USD');
  const brl = formatConvertedFromCLP(100000, 'BRL');
  assert.ok(usd.includes('$110') && !usd.includes('USD US$'));
  assert.ok(brl.includes('R$') && brl.includes('550'));
});
