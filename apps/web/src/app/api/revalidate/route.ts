import crypto from 'node:crypto';
import { revalidatePath, revalidateTag } from 'next/cache';
import { NextResponse } from 'next/server';

const MAX_SKEW_SECONDS = 300;

export async function POST(request: Request) {
  const secret = process.env.REVALIDATE_HMAC_SECRET;
  if (!secret) {
    return NextResponse.json({ error: 'Revalidation not configured' }, { status: 503 });
  }

  const timestampHeader = request.headers.get('x-revalidate-timestamp') ?? '';
  const signatureHeader = request.headers.get('x-revalidate-signature') ?? '';
  const timestampSec = Number(timestampHeader);

  if (!Number.isFinite(timestampSec)) {
    return NextResponse.json({ error: 'Invalid timestamp' }, { status: 401 });
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (Math.abs(nowSec - timestampSec) > MAX_SKEW_SECONDS) {
    return NextResponse.json({ error: 'Stale revalidation timestamp' }, { status: 401 });
  }

  const rawBody = await request.text();
  const expected = crypto
    .createHmac('sha256', secret)
    .update(`${timestampHeader}.${rawBody}`, 'utf8')
    .digest('hex');

  const sigBuf = Buffer.from(signatureHeader, 'hex');
  const expBuf = Buffer.from(expected, 'hex');
  if (
    sigBuf.length !== expBuf.length ||
    sigBuf.length === 0 ||
    !crypto.timingSafeEqual(sigBuf, expBuf)
  ) {
    return NextResponse.json({ error: 'Invalid signature' }, { status: 403 });
  }

  revalidateTag('portfolio-public', 'max');
  revalidatePath('/');
  revalidatePath('/projects');

  return NextResponse.json({ revalidated: true });
}
