type Dict = Readonly<Record<string, string>>;

/** audio page texts: English text -> translation. */
export const dict: Dict = {
  'Choose another file': 'Choisir un autre fichier',
  'Choose an audio or video file': 'Choisissez un fichier audio ou vidéo',
  'Start (optional)': 'Début (facultatif)',
  'End (optional)': 'Fin (facultatif)',
  'Use seconds (90) or minutes:seconds (1:30) to keep only part of the file. For a video, the sound is taken out.': 'Indiquez des secondes (90) ou minutes:secondes (1:30) pour ne garder qu’une partie du fichier. Pour une vidéo, le son est extrait.',
  'Converting': 'Conversion',
  'Loading the audio engine': 'Chargement du moteur audio',
  'Converting…': 'Conversion…',
  'Loading the audio engine…': 'Chargement du moteur audio…',
  'Converted audio preview': 'Aperçu de l’audio converti',
  'Download {name}': 'Télécharger {name}',
  'Choose or drop an audio or video file': 'Choisissez ou déposez un fichier audio ou vidéo',
  'You are offline and the conversion engine is not saved on this device yet. Connect once and use [Offline use] to save it.': 'Vous êtes hors ligne et le moteur de conversion n’est pas encore enregistré sur cet appareil. Connectez-vous une fois et enregistrez-le via [Utilisation hors ligne].',
  'Convert to MP3, M4A, OGG, FLAC or WAV, trim it, or pull the sound out of a video. It all happens on this device and nothing is uploaded.': 'Convertissez en MP3, M4A, OGG, FLAC ou WAV, découpez ou extrayez le son d’une vidéo. Tout se passe sur cet appareil et rien n’est envoyé.',
  'FLAC (lossless)': 'FLAC (sans perte)',
  'WAV (uncompressed)': 'WAV (non compressé)',
  'That time is too large.': 'Cette durée est trop grande.',
  'The end must be later than the start.': 'La fin doit être postérieure au début.',
  'Please choose an audio or video file.': 'Veuillez choisir un fichier audio ou vidéo.',
  'Check the times.': 'Vérifiez les durées.',
  'Could not convert this file.': 'Impossible de convertir ce fichier.',
};
