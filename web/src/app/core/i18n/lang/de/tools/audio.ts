type Dict = Readonly<Record<string, string>>;

/** audio page texts: English text -> translation. */
export const dict: Dict = {
  'Choose another file': 'Andere Datei wählen',
  'Choose an audio or video file': 'Audio- oder Videodatei wählen',
  'Start (optional)': 'Start (optional)',
  'End (optional)': 'Ende (optional)',
  'Use seconds (90) or minutes:seconds (1:30) to keep only part of the file. For a video, the sound is taken out.': 'Sekunden (90) oder Minuten:Sekunden (1:30) angeben, um nur einen Teil der Datei zu behalten. Bei einem Video wird der Ton extrahiert.',
  'Converting': 'Konvertieren',
  'Loading the audio engine': 'Audio-Engine wird geladen',
  'Converting…': 'Konvertieren…',
  'Loading the audio engine…': 'Audio-Engine wird geladen…',
  'Converted audio preview': 'Vorschau des konvertierten Audios',
  'Download {name}': '{name} herunterladen',
  'Choose or drop an audio or video file': 'Audio- oder Videodatei wählen oder hier ablegen',
  'You are offline and the conversion engine is not saved on this device yet. Connect once and use [Offline use] to save it.': 'Sie sind offline und die Konvertierungs-Engine ist noch nicht auf diesem Gerät gespeichert. Einmal verbinden und unter [Offline-Nutzung] speichern.',
  'Convert to MP3, M4A, OGG, FLAC or WAV, trim it, or pull the sound out of a video. It all happens on this device and nothing is uploaded.': 'In MP3, M4A, OGG, FLAC oder WAV konvertieren, kürzen oder den Ton aus einem Video herausziehen. Alles passiert auf diesem Gerät, nichts wird hochgeladen.',
  'FLAC (lossless)': 'FLAC (verlustfrei)',
  'WAV (uncompressed)': 'WAV (unkomprimiert)',
  'That time is too large.': 'Diese Zeit ist zu groß.',
  'The end must be later than the start.': 'Das Ende muss nach dem Start liegen.',
  'Please choose an audio or video file.': 'Bitte eine Audio- oder Videodatei wählen.',
  'Check the times.': 'Zeiten prüfen.',
  'Could not convert this file.': 'Diese Datei konnte nicht konvertiert werden.',
};
