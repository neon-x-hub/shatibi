import { NextRequest, NextResponse } from 'next/server';
import { ValidationError } from '@/domain/common/errors';
import { getAppContainer } from '@/infrastructure/container';
import { handleApiError } from '../_utils';

export async function GET() {
  try {
    const { tagRepo } = await getAppContainer();
    const tags = await tagRepo.findAll();
    return NextResponse.json({ tags });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const name = String(body.name ?? '').trim();
    if (!name) {
      throw new ValidationError('EMPTY_TAG_NAME', 'يرجى إدخال اسم الوسم.');
    }
    const color = String(body.color ?? 'emerald');
    const { tagRepo } = await getAppContainer();
    const tag = await tagRepo.create({ name, color });
    return NextResponse.json({ tag }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
