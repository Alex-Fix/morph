type Dict = Readonly<Record<string, string>>;

/** audio page texts: English text -> translation. */
export const dict: Dict = {
  'Choose another file': 'Elige otro archivo',
  'Choose an audio or video file': 'Elige un archivo de audio o vídeo',
  'Start (optional)': 'Inicio (opcional)',
  'End (optional)': 'Fin (opcional)',
  'Use seconds (90) or minutes:seconds (1:30) to keep only part of the file. For a video, the sound is taken out.': 'Usa segundos (90) o minutos:segundos (1:30) para conservar solo una parte del archivo. En un vídeo se extrae el sonido.',
  'Converting': 'Convirtiendo',
  'Loading the audio engine': 'Cargando el motor de audio',
  'Converting…': 'Convirtiendo…',
  'Loading the audio engine…': 'Cargando el motor de audio…',
  'Converted audio preview': 'Vista previa del audio convertido',
  'Download {name}': 'Descargar {name}',
  'Choose or drop an audio or video file': 'Elige o suelta un archivo de audio o vídeo',
  'You are offline and the conversion engine is not saved on this device yet. Connect once and use [Offline use] to save it.': 'No tienes conexión y el motor de conversión aún no está guardado en este dispositivo. Conéctate una vez y guárdalo en [Uso sin conexión].',
  'Convert to MP3, M4A, OGG, FLAC or WAV, trim it, or pull the sound out of a video. It all happens on this device and nothing is uploaded.': 'Convierte a MP3, M4A, OGG, FLAC o WAV, recorta o extrae el sonido de un vídeo. Todo ocurre en este dispositivo y no se sube nada.',
  'FLAC (lossless)': 'FLAC (sin pérdida)',
  'WAV (uncompressed)': 'WAV (sin comprimir)',
  'That time is too large.': 'Ese tiempo es demasiado grande.',
  'The end must be later than the start.': 'El final debe ser posterior al inicio.',
  'Please choose an audio or video file.': 'Elige un archivo de audio o vídeo.',
  'Check the times.': 'Revisa los tiempos.',
  'Could not convert this file.': 'No se pudo convertir este archivo.',
};
