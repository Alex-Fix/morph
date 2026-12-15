type Dict = Readonly<Record<string, string>>;

/** audio page texts: English text -> translation. */
export const dict: Dict = {
  'Choose another file': 'Scegli un altro file',
  'Choose an audio or video file': 'Scegli un file audio o video',
  'Start (optional)': 'Inizio (facoltativo)',
  'End (optional)': 'Fine (facoltativo)',
  'Use seconds (90) or minutes:seconds (1:30) to keep only part of the file. For a video, the sound is taken out.': 'Usa secondi (90) o minuti:secondi (1:30) per tenere solo una parte del file. Per un video viene estratto l’audio.',
  'Converting': 'Conversione',
  'Loading the audio engine': 'Caricamento del motore audio',
  'Converting…': 'Conversione…',
  'Loading the audio engine…': 'Caricamento del motore audio…',
  'Converted audio preview': 'Anteprima dell’audio convertito',
  'Download {name}': 'Scarica {name}',
  'Choose or drop an audio or video file': 'Scegli o trascina un file audio o video',
  'You are offline and the conversion engine is not saved on this device yet. Connect once and use [Offline use] to save it.': 'Sei offline e il motore di conversione non è ancora salvato su questo dispositivo. Connettiti una volta e salvalo da [Uso offline].',
  'Convert to MP3, M4A, OGG, FLAC or WAV, trim it, or pull the sound out of a video. It all happens on this device and nothing is uploaded.': 'Converti in MP3, M4A, OGG, FLAC o WAV, ritaglia o estrai l’audio da un video. Tutto avviene su questo dispositivo e non viene caricato nulla.',
  'FLAC (lossless)': 'FLAC (lossless)',
  'WAV (uncompressed)': 'WAV (non compresso)',
  'That time is too large.': 'Questo tempo è troppo grande.',
  'The end must be later than the start.': 'La fine deve essere successiva all’inizio.',
  'Please choose an audio or video file.': 'Scegli un file audio o video.',
  'Check the times.': 'Controlla i tempi.',
  'Could not convert this file.': 'Impossibile convertire questo file.',
};
