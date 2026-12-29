/** Original line drawings for the weapons, on a grid of 24 by 24. */
const svg = (content: string): string =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="#1c1a2e" stroke-width="2" stroke-linejoin="round" stroke-linecap="round">${content}</svg>`;

export const WEAPON_ICONS: Record<string, string> = {
  'water-gun': svg(
    '<path fill="#1fc47c" d="M8 10h12v5h-5l1 6h-4l-1-6H8z"/><path fill="#ff8a1f" d="M3 11h5v3H3z"/><circle fill="#38cfff" cx="14" cy="6.5" r="3.5"/>',
  ),
  'water-balloon': svg('<circle fill="#ff4d4d" cx="12" cy="13.5" r="7.5"/><path fill="#ff4d4d" d="M12 6l-2-3h4z"/><path d="M8.5 12.5c.3-1.5 1-2.3 2-2.7"/>'),
  slingshot: svg('<path fill="#e09a4f" d="M10.5 21v-7L5 5l2.2-1.5L12 11l4.8-7.5L19 5l-5.5 9v7z"/><path d="M6 4.5c2 4 10 4 12 0"/><circle fill="#ff8a1f" cx="12" cy="7.5" r="2.5"/>'),
  'paint-blaster': svg('<path fill="#9b6bff" d="M12 3c4 0 3 3 5 4s4 1 4 4-3 2-4 4 0 5-3 5-2-3-4-3-4 2-6 0 1-4 0-6-1-4 2-5 3-3 6-3z"/><circle fill="#ffd91a" cx="11" cy="10.5" r="1.8"/>'),
  'bubble-gun': svg('<circle fill="#d3f4ff" cx="9" cy="14" r="6"/><circle fill="#d3f4ff" cx="17.5" cy="7" r="3.7"/><circle fill="#d3f4ff" cx="18.5" cy="17.5" r="2.3"/><path d="M6 12.5c.5-1.2 1.2-1.8 2.2-2.2"/>'),
  'snowball-launcher': svg('<path fill="#2f8cff" d="M9 12h11v5h-4l1 5h-4l-1-5H9z"/><path fill="#ffffff" d="M3 12h6v4H3z"/><circle fill="#ffffff" cx="14.5" cy="7" r="4.5"/><path d="M12.6 6.3c.3-.8.8-1.2 1.5-1.4"/>'),
  'foam-dart-blaster': svg('<path fill="#2f8cff" d="M2.5 9.5h13v5h-13z"/><path fill="#ff8a1f" d="M15.5 9v6h2c2.6 0 4-1.4 4-3s-1.4-3-4-3z"/>'),
  'confetti-cannon': svg('<path fill="#9b6bff" d="M3 21l5.5-12 6.5 6.5z"/><path d="M12 7c-.5-2 .5-3.5 2-4M17 12c2 .5 3.5-.5 4-2"/><circle fill="#ff8fc0" cx="18.5" cy="5" r="1.7"/><path fill="#ffd91a" d="M14 9.5l2.2-1.7 1 2.2-2 1z"/><path stroke="#1fc47c" d="M19.5 16.5h.01"/>'),
};
