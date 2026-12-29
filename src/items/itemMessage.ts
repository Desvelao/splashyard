import { t } from '../i18n/language';
import { shownName } from '../i18n/names';
import type { Competitor } from '../game/Competitor';
import type { CarriedItem, ItemChange } from './CarriedItems';

/** What the player is told when something happens to a flag or the golden duck. */
export function itemMessage(change: ItemChange, item: CarriedItem, by: Competitor | null, you: Competitor): string {
  const isYou = by === you;
  const name = by ? shownName(by.name) : t('Somebody');
  if (item.kind === 'duck') {
    if (change === 'taken') return isYou ? t('You have the Golden Duck! Keep it!') : t('{name} has the Golden Duck!', { name });
    return isYou ? t('You lost the Golden Duck. Get it!') : t('{name} lost the Golden Duck. Get it!', { name });
  }
  const isOwn = item.team === you.team?.id;
  const isBlue = item.team === 'blue';
  const flag = isOwn ? t('your flag') : isBlue ? t('the blue flag') : t('the orange flag');
  switch (change) {
    case 'taken':
      return isYou ? t('You have {flag}! Bring it to your base!', { flag }) : t('{name} took {flag}!', { name, flag });
    case 'dropped':
      if (isOwn) return t('{name} lost your flag. Touch it to save it!', { name });
      return isYou ? t('You lost {flag}.', { flag }) : t('{name} lost {flag}.', { name, flag });
    case 'returned':
      return isOwn ? t('Your flag is back!') : isBlue ? t('The blue flag is back.') : t('The orange flag is back.');
    case 'scored':
      return isYou ? t('You brought home {flag}!', { flag }) : t('{name} brought home {flag}!', { name, flag });
  }
}
