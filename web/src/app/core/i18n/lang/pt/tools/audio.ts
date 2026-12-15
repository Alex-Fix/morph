type Dict = Readonly<Record<string, string>>;

/** audio page texts: English text -> translation. */
export const dict: Dict = {
  'Choose another file': 'Escolher outro arquivo',
  'Choose an audio or video file': 'Escolha um arquivo de áudio ou vídeo',
  'Start (optional)': 'Início (opcional)',
  'End (optional)': 'Fim (opcional)',
  'Use seconds (90) or minutes:seconds (1:30) to keep only part of the file. For a video, the sound is taken out.': 'Use segundos (90) ou minutos:segundos (1:30) para manter apenas parte do arquivo. Em um vídeo, o som é extraído.',
  'Converting': 'Convertendo',
  'Loading the audio engine': 'Carregando o mecanismo de áudio',
  'Converting…': 'Convertendo…',
  'Loading the audio engine…': 'Carregando o mecanismo de áudio…',
  'Converted audio preview': 'Prévia do áudio convertido',
  'Download {name}': 'Baixar {name}',
  'Choose or drop an audio or video file': 'Escolha ou solte um arquivo de áudio ou vídeo',
  'You are offline and the conversion engine is not saved on this device yet. Connect once and use [Offline use] to save it.': 'Você está offline e o mecanismo de conversão ainda não está salvo neste dispositivo. Conecte-se uma vez e salve-o em [Uso offline].',
  'Convert to MP3, M4A, OGG, FLAC or WAV, trim it, or pull the sound out of a video. It all happens on this device and nothing is uploaded.': 'Converta para MP3, M4A, OGG, FLAC ou WAV, corte ou extraia o som de um vídeo. Tudo acontece neste dispositivo e nada é enviado.',
  'FLAC (lossless)': 'FLAC (sem perdas)',
  'WAV (uncompressed)': 'WAV (sem compactação)',
  'That time is too large.': 'Esse tempo é grande demais.',
  'The end must be later than the start.': 'O fim deve ser depois do início.',
  'Please choose an audio or video file.': 'Escolha um arquivo de áudio ou vídeo.',
  'Check the times.': 'Confira os tempos.',
  'Could not convert this file.': 'Não foi possível converter este arquivo.',
};
