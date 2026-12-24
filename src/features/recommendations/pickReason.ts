import type { TitleLanguage } from '@/data/models';
import { resolveTitle } from '@/data/titles';
import type { DailyPick } from '../../../supabase/functions/_shared/recommendations';

/** Why a title was picked, in one line. */
export function pickReason({ reason }: DailyPick, language: TitleLanguage): string {
  switch (reason.kind) {
    case 'planned': return 'On your planning list';
    case 'sequel': return `Continues ${resolveTitle(reason.title, language)}`;
    case 'similar': return `Similar to ${resolveTitle(reason.title, language)}`;
    case 'genre': return `Matches your interest in ${reason.genre}`;
    case 'theme': return `Shares a theme you like: ${reason.theme}`;
    default: return 'Popular with anime fans';
  }
}
