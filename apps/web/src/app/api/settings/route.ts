import { NextRequest, NextResponse } from 'next/server';
import { ValidationError } from '@/domain/common/errors';
import { MushafDiskCacheSettings } from '@/domain/deck/entities';
import { getAppContainer } from '@/infrastructure/container';
import { handleApiError } from '../_utils';

export async function GET() {
  try {
    const { settingsRepo, mushafDiskCache } = await getAppContainer();
    const [settings, cacheStats] = await Promise.all([
      settingsRepo.get(),
      mushafDiskCache.getStats(),
    ]);
    return NextResponse.json({ settings, cacheStats });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = (await req.json()) as Record<string, unknown>;
    const allowedPatch: Record<string, unknown> = {};

    if (body.language !== undefined) {
      if (body.language !== 'ar') {
        throw new ValidationError('UNSUPPORTED_LANGUAGE', 'اللغة العربية فقط متاحة حالياً.');
      }
      allowedPatch.language = 'ar';
    }

    if (body.themeMode !== undefined) {
      if (body.themeMode !== 'light' && body.themeMode !== 'dark' && body.themeMode !== 'system') {
        throw new ValidationError('INVALID_THEME_MODE', 'وضع المظهر غير صالح.');
      }
      allowedPatch.themeMode = body.themeMode;
    }

    if (body.mushafCache !== undefined) {
      if (!body.mushafCache || typeof body.mushafCache !== 'object') {
        throw new ValidationError('INVALID_CACHE_SETTINGS', 'إعدادات التخزين المؤقت غير صالحة.');
      }
      const rawCache = body.mushafCache as Record<string, unknown>;
      if (rawCache.mode !== 'disabled' && rawCache.mode !== 'capped') {
        throw new ValidationError('INVALID_CACHE_MODE', 'وضع التخزين المؤقت يجب أن يكون معطّلاً أو محدّداً بحجم.');
      }
      const cachePatch: Partial<MushafDiskCacheSettings> = {
        mode: rawCache.mode,
      };
      if (rawCache.maxSizeMb !== undefined) {
        const parsedMb = Number(rawCache.maxSizeMb);
        if (!Number.isFinite(parsedMb) || parsedMb < 1 || parsedMb > 10240) {
          throw new ValidationError(
            'INVALID_CACHE_SIZE',
            'الحد الأقصى لحجم التخزين المؤقت يجب أن يكون بين 1 و 10240 ميغابايت.'
          );
        }
        cachePatch.maxSizeMb = Math.round(parsedMb);
      }
      allowedPatch.mushafCache = cachePatch;
    }

    if (typeof body.timezone === 'string' && body.timezone.trim()) {
      allowedPatch.timezone = body.timezone.trim();
    }
    if (
      typeof body.dayRolloverHour === 'number' &&
      Number.isInteger(body.dayRolloverHour) &&
      body.dayRolloverHour >= 0 &&
      body.dayRolloverHour <= 23
    ) {
      allowedPatch.dayRolloverHour = body.dayRolloverHour;
    }
    if (body.revealDefaults && typeof body.revealDefaults === 'object') {
      allowedPatch.revealDefaults = body.revealDefaults;
    }
    if (typeof body.preferredTafseerId === 'string') {
      allowedPatch.preferredTafseerId = body.preferredTafseerId;
    }
    if (typeof body.preferredReciterId === 'string') {
      allowedPatch.preferredReciterId = body.preferredReciterId;
    }
    if (typeof body.autoPlayRecitationAfterReveal === 'boolean') {
      allowedPatch.autoPlayRecitationAfterReveal = body.autoPlayRecitationAfterReveal;
    }
    if (
      typeof body.autoRecitationSpeed === 'number' &&
      body.autoRecitationSpeed >= 0.5 &&
      body.autoRecitationSpeed <= 2.5
    ) {
      allowedPatch.autoRecitationSpeed = body.autoRecitationSpeed;
    }
    if (
      typeof body.autoRecitationVolume === 'number' &&
      body.autoRecitationVolume >= 0 &&
      body.autoRecitationVolume <= 1
    ) {
      allowedPatch.autoRecitationVolume = body.autoRecitationVolume;
    }
    if (
      body.autoRecitationRepeat === 1 ||
      body.autoRecitationRepeat === 2 ||
      body.autoRecitationRepeat === 3
    ) {
      allowedPatch.autoRecitationRepeat = body.autoRecitationRepeat;
    }

    const { settingsRepo, mushafDiskCache } = await getAppContainer();
    const settings = await settingsRepo.save(allowedPatch);
    if (allowedPatch.mushafCache && settings.mushafCache?.mode === 'capped') {
      await mushafDiskCache.enforceLimit(settings.mushafCache.maxSizeMb * 1024 * 1024);
    }
    const cacheStats = await mushafDiskCache.getStats();
    const res = NextResponse.json({ settings, cacheStats });
    if (settings.themeMode) {
      res.cookies.set('shatibi-theme', settings.themeMode, {
        path: '/',
        maxAge: 60 * 60 * 24 * 365,
        sameSite: 'lax',
      });
    }
    return res;
  } catch (err) {
    return handleApiError(err);
  }
}
