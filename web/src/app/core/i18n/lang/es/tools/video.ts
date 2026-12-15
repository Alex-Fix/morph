type Dict = Readonly<Record<string, string>>;

/** video page texts: English text -> translation. */
export const dict: Dict = {
  'Choose another video': 'Elegir otro vídeo',
  'Choose a video': 'Elegir un vídeo',
  'Converting…': 'Convirtiendo…',
  'Loading the video engine…': 'Cargando el motor de vídeo…',
  'Converted video preview': 'Vista previa del vídeo convertido',
  'Converted GIF preview': 'Vista previa del GIF convertido',
  'Choose or drop a video': 'Elige o suelta un vídeo',
  'You are offline and the conversion engine is not saved on this device yet. Connect once and use [Offline use] to save it.': 'Estás sin conexión y el motor de conversión aún no está guardado en este dispositivo. Conéctate una vez y guárdalo en [Uso sin conexión].',
  'Converted to MP4, WebM or GIF on this device, never uploaded. Large files can take a while.': 'La conversión a MP4, WebM o GIF se hace en este dispositivo y nada se sube. Los archivos grandes pueden tardar.',
  'Please choose a video file.': 'Elige un archivo de vídeo.',
  'Could not convert this video.': 'No se pudo convertir este vídeo.',
  'Could not load the video engine.': 'No se pudo cargar el motor de vídeo.',
  'This video could not be converted.': 'No se pudo convertir este vídeo.',
  'This video could not be converted. It may be too large or use an unsupported codec.': 'No se pudo convertir este vídeo. Puede ser demasiado grande o usar un códec no compatible.',
};
