import { NextResponse } from 'next/server';
import { getAppContainer } from '@/infrastructure/container';
import { handleApiError } from '../_utils';

export async function GET() {
  try {
    const { mushafRepo } = await getAppContainer();
    const mushafs = await mushafRepo.findAll();
    return NextResponse.json({ mushafs });
  } catch (err) {
    return handleApiError(err);
  }
}
