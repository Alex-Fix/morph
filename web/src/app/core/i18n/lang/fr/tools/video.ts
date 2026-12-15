type Dict = Readonly<Record<string, string>>;

/** video page texts: English text -> translation. */
export const dict: Dict = {
  'Choose another video': 'Choisir une autre vidéo',
  'Choose a video': 'Choisir une vidéo',
  'Converting…': 'Conversion…',
  'Loading the video engine…': 'Chargement du moteur vidéo…',
  'Converted video preview': 'Aperçu de la vidéo convertie',
  'Converted GIF preview': 'Aperçu du GIF converti',
  'Choose or drop a video': 'Choisissez ou déposez une vidéo',
  'You are offline and the conversion engine is not saved on this device yet. Connect once and use [Offline use] to save it.': 'Vous êtes hors ligne et le moteur de conversion n’est pas encore enregistré sur cet appareil. Connectez-vous une fois et enregistrez-le dans [Utilisation hors ligne].',
  'Converted to MP4, WebM or GIF on this device, never uploaded. Large files can take a while.': 'La conversion en MP4, WebM ou GIF se fait sur cet appareil, rien n’est envoyé. Les gros fichiers peuvent prendre du temps.',
  'Please choose a video file.': 'Veuillez choisir un fichier vidéo.',
  'Could not convert this video.': 'Impossible de convertir cette vidéo.',
  'Could not load the video engine.': 'Impossible de charger le moteur vidéo.',
  'This video could not be converted.': 'Impossible de convertir cette vidéo.',
  'This video could not be converted. It may be too large or use an unsupported codec.': 'Impossible de convertir cette vidéo. Elle est peut-être trop volumineuse ou utilise un codec non pris en charge.',
};
