type Dict = Readonly<Record<string, string>>;

/** svg page texts: English text -> translation. */
export const dict: Dict = {
  'Decimal places': 'Miejsca po przecinku',
  'What to remove': 'Co usunąć',
  'Comments and editor data': 'Komentarze i dane edytora',
  'Untick this if other pages link to parts of the file, like logo.svg#icon': 'Odznacz, jeśli inne strony odwołują się do części pliku, np. logo.svg#icon',
  'Unused ids': 'Nieużywane identyfikatory',
  'Scripts and event handlers': 'Skrypty i obsługa zdarzeń',
  'Title and description (screen readers use them)': 'Tytuł i opis (korzystają z nich czytniki ekranu)',
  'SVG code': 'Kod SVG',
  'Optimized': 'Zoptymalizowany',
  'Save SVG': 'Zapisz SVG',
  'Optimized SVG code': 'Zoptymalizowany kod SVG',
  '{n}% smaller. Done on this device; nothing is uploaded.': '{n}% mniej. Wykonano na tym urządzeniu; nic nie jest wysyłane.',
  'Before': 'Przed',
  'After': 'Po',
  'The SVG before optimizing': 'SVG przed optymalizacją',
  'The SVG after optimizing': 'SVG po optymalizacji',
  'Compare the two pictures before you use the result: rounding more decimals makes files smaller but can shift fine details.': 'Porównaj oba obrazy przed użyciem wyniku: zaokrąglenie do mniejszej liczby miejsc zmniejsza pliki, ale może zmienić drobne szczegóły.',
  'Paste or choose an SVG to optimize it.': 'Wklej lub wybierz plik SVG, aby go zoptymalizować.',
  'This SVG is too large for this page (limit 2 MB).': 'Ten plik SVG jest za duży dla tej strony (limit 2 MB).',
  'SVG files that define their own entities are not supported.': 'Pliki SVG, które definiują własne encje, nie są obsługiwane.',
  'This is not a valid SVG. Check that it starts with <svg> and every tag is closed.': 'To nie jest prawidłowy plik SVG. Sprawdź, czy zaczyna się od <svg> i czy wszystkie znaczniki są zamknięte.',
  'Could not optimize this SVG.': 'Nie udało się zoptymalizować tego SVG.',
  'This file could not be read.': 'Nie udało się odczytać tego pliku.',
};
