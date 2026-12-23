import type { Lang } from '../i18n/i18n';

/** What people type, in which language, and what has to come first: a job id, or `tool:<id>` when no job link may show. Test data only. */
export const PHRASES: readonly (readonly [lang: Lang, phrase: string, first: string])[] = [
  // From the ticket
  ['en', 'compress pdf', 'pdf-compress'], ['en', 'sign a pdf', 'pdf-sign'], ['en', 'shrink photo', 'photo-resize'],
  ['en', 'trim video', 'video-trim'], ['en', 'word to pdf', 'docs-word-pdf'], ['en', 'heic to jpg', 'gap-heic'],
  // English
  ['en', 'pdf to word', 'gap-pdf-word'], ['en', 'convert word to pdf', 'docs-word-pdf'], ['en', 'convert pdf to word', 'gap-pdf-word'],
  ['en', 'word to pdf converter', 'docs-word-pdf'], ['en', 'pdf to word converter', 'gap-pdf-word'], ['en', 'convert excel to csv', 'sheet-csv'], ['en', 'convert csv to excel', 'sheet-excel'],
  ['en', 'convert video', 'tool:video'], ['en', 'compress video', 'tool:video'], ['en', 'convert image', 'tool:image'], ['en', 'make video smaller', 'tool:video'],
  ['en', 'how to make my pdf smaller', 'pdf-compress'], ['en', 'compress pdf file online free', 'pdf-compress'],
  ['en', 'combine pdf files', 'pdf-merge'], ['en', 'delete pdf pages', 'pdf-organize'], ['en', 'reorder pages', 'pdf-arrange'],
  ['en', 'black out text', 'pdf-redact'], ['en', 'fill in a form', 'pdf-fill'], ['en', 'pdf to text', 'pdf-text'], ['en', 'pdf to jpg', 'pdf-images'],
  ['en', 'jpg to pdf', 'photo-pdf'], ['en', 'compress images', 'photo-resize'], ['en', 'remove gps', 'photo-strip'], ['en', 'screenshot to text', 'photo-ocr'],
  ['en', 'crop picture', 'imgedit-crop'], ['en', 'flip image', 'imgedit-rotate'], ['en', 'favicon', 'imgedit-icons'], ['en', 'compare photos', 'imgedit-compare'],
  ['en', 'wav to mp3', 'audio-convert'], ['en', 'cut mp3', 'audio-trim'], ['en', 'sound from video', 'audio-extract'], ['en', 'speech to text', 'audio-speech'],
  ['en', 'word to html', 'docs-word'], ['en', 'markdown to html', 'docs-markdown'], ['en', 'csv to json', 'docs-csvjson'], ['en', 'json to csv', 'docs-csvjson'],
  ['en', 'unzip', 'archive-open'], ['en', 'make a zip', 'archive-create'], ['en', 'excel to csv', 'sheet-csv'], ['en', 'csv to excel', 'sheet-excel'],
  ['en', 'miles to km', 'utils-units'], ['en', 'strong password', 'utils-password'], ['en', 'binary to hex', 'utils-bases'], ['en', 'lorem ipsum', 'utils-lorem'],
  ['en', 'pdf', 'tool:pdf'], ['en', 'PDF tools', 'tool:pdf'], ['en', 'video', 'tool:video'], ['en', 'json', 'tool:json'], ['en', 'text to pdf', 'tool:topdf'], ['en', 'qr', 'tool:qr'],
  ['en', 'convert jpg to png', 'tool:image'],
  ['en', 'run c#', 'csharp-run'], ['en', 'compile C# code', 'csharp-run'], ['en', 'run .net code', 'csharp-run'], ['en', 'csharp online', 'tool:csharp'],
  ['de', 'c# ausführen', 'csharp-run'], ['pl', 'uruchom c#', 'csharp-run'], ['uk', 'запустити c#', 'csharp-run'], ['es', 'ejecutar c#', 'csharp-run'],
  ['fr', 'exécuter c#', 'csharp-run'], ['pt', 'executar c#', 'csharp-run'], ['it', 'eseguire c#', 'csharp-run'], ['tr', 'c# çalıştır', 'csharp-run'],
  // Polish
  ['pl', 'podpisz pdf', 'pdf-sign'], ['pl', 'jak podpisać PDF', 'pdf-sign'], ['pl', 'podpisac pdf', 'pdf-sign'], ['pl', 'zmniejszyć pdf', 'pdf-compress'],
  ['pl', 'zmniejszyć zdjęcie', 'photo-resize'], ['pl', 'zmniejszyc zdjecie', 'photo-resize'], ['pl', 'połączyć pdf', 'pdf-merge'], ['pl', 'polaczyc pdf', 'pdf-merge'],
  ['pl', 'word na pdf', 'docs-word-pdf'], ['pl', 'pdf na word', 'gap-pdf-word'], ['pl', 'rozpakować zip', 'archive-open'], ['pl', 'hasło', 'utils-password'], ['pl', 'haslo', 'utils-password'],
  ['pl', 'compress pdf', 'pdf-compress'], ['pl', 'zaczernij', 'pdf-redact'],
  // Ukrainian
  ['uk', 'підписати pdf', 'pdf-sign'], ['uk', 'зменшити фото', 'photo-resize'], ['uk', 'стиснути pdf', 'pdf-compress'], ['uk', 'обрізати відео', 'video-trim'],
  ['uk', 'об’єднати pdf', 'pdf-merge'], ['uk', "об'єднати pdf", 'pdf-merge'], ['uk', 'обʼєднати pdf', 'pdf-merge'], ['uk', 'обєднати pdf', 'pdf-merge'],
  ['uk', 'word в pdf', 'docs-word-pdf'], ['uk', 'pdf у word', 'gap-pdf-word'], ['uk', 'пароль', 'utils-password'], ['uk', 'sign a pdf', 'pdf-sign'], ['uk', 'зачорнити', 'pdf-redact'],
  // German
  ['de', 'pdf verkleinern', 'pdf-compress'], ['de', 'pdf kleiner machen', 'pdf-compress'], ['de', 'Foto verkleinern', 'photo-resize'], ['de', 'pdf unterschreiben', 'pdf-sign'],
  ['de', 'word in pdf umwandeln', 'docs-word-pdf'], ['de', 'pdf in word umwandeln', 'gap-pdf-word'], ['de', 'schwärzen', 'pdf-redact'], ['de', 'schwarzen', 'pdf-redact'],
  ['de', 'excel in csv umwandeln', 'sheet-csv'], ['de', 'csv in excel umwandeln', 'sheet-excel'], ['de', 'jpg in pdf umwandeln', 'photo-pdf'], ['de', 'pdf in jpg umwandeln', 'pdf-images'],
  ['de', 'fuß in meter', 'utils-units'], ['de', 'fuss in meter', 'utils-units'], ['de', 'video schneiden', 'video-trim'], ['de', 'shrink photo', 'photo-resize'],
  // Spanish
  ['es', 'firmar pdf', 'pdf-sign'], ['es', 'comprimir un pdf', 'pdf-compress'], ['es', 'reducir foto', 'photo-resize'], ['es', 'contrasena', 'utils-password'],
  ['es', 'convertir pdf a word', 'gap-pdf-word'], ['es', 'convertir word a pdf', 'docs-word-pdf'], ['es', 'convertir excel a csv', 'sheet-csv'],
  ['es', 'pdf a word', 'gap-pdf-word'], ['es', 'de word a pdf', 'docs-word-pdf'], ['es', 'recortar video', 'video-trim'], ['es', 'censurar', 'pdf-redact'], ['es', 'word to pdf', 'docs-word-pdf'],
  // French
  ['fr', 'signer un pdf', 'pdf-sign'], ['fr', 'reduire pdf', 'pdf-compress'], ['fr', 'réduire une photo', 'photo-resize'], ['fr', 'caviarder', 'pdf-redact'],
  ['fr', "recadrer l'image", 'imgedit-crop'], ['fr', 'recadrer l’image', 'imgedit-crop'], ['fr', 'pdf en word', 'gap-pdf-word'], ['fr', 'word en pdf', 'docs-word-pdf'],
  ['fr', 'convertir pdf en word', 'gap-pdf-word'], ['fr', 'convertir un excel en csv', 'sheet-csv'],
  ['fr', 'mot de passe', 'utils-password'], ['fr', 'compress pdf', 'pdf-compress'],
  // Portuguese
  ['pt', 'assinar pdf', 'pdf-sign'], ['pt', 'diminuir pdf', 'pdf-compress'], ['pt', 'comprimir foto', 'photo-resize'], ['pt', 'pdf para word', 'gap-pdf-word'],
  ['pt', 'word para pdf', 'docs-word-pdf'], ['pt', 'cortar vídeo', 'video-trim'], ['pt', 'juntar pdf', 'pdf-merge'], ['pt', 'unzip', 'archive-open'],
  // Italian
  ['it', 'firmare un pdf', 'pdf-sign'], ['it', 'comprimere pdf', 'pdf-compress'], ['it', 'ridurre foto', 'photo-resize'], ['it', "testo dall'immagine", 'photo-ocr'],
  ['it', 'da word a pdf', 'docs-word-pdf'], ['it', 'da pdf a word', 'gap-pdf-word'], ['it', 'oscura', 'pdf-redact'], ['it', 'sign a pdf', 'pdf-sign'],
  // Turkish
  ['tr', 'pdf imzala', 'pdf-sign'], ['tr', "PDF'yi imzala", 'pdf-sign'], ['tr', 'PDF’Yİ İMZALA', 'pdf-sign'], ['tr', 'pdf ımzala', 'pdf-sign'], ['tr', 'pdf küçült', 'pdf-compress'],
  ['tr', 'fotoğraf küçült', 'photo-resize'], ['tr', 'fotograf kucult', 'photo-resize'], ['tr', "word'ü pdf'ye çevir", 'docs-word-pdf'], ['tr', "pdf'yi word'e çevir", 'gap-pdf-word'],
  ['tr', "excel'i csv'ye dönüştür", 'sheet-csv'], ['tr', "csv'yi excel'e dönüştür", 'sheet-excel'],
  ['tr', 'şifre', 'utils-password'], ['tr', 'karart', 'pdf-redact'], ['tr', 'heic to jpg', 'gap-heic'],
  // From the reviews: plurals, bare formats, video, HEIC and Cyrillic names
  ['en', 'compress pdfs', 'pdf-compress'], ['en', 'sign pdfs', 'pdf-sign'], ['en', 'split pdfs', 'pdf-split'], ['en', 'rotate pdfs', 'pdf-organize'], ['en', 'word to pdfs', 'docs-word-pdf'], ['en', 'convert pdfs to word', 'gap-pdf-word'], ['en', 'jpgs to pdf', 'photo-pdf'], ['en', 'pdfs', 'tool:pdf'], ['en', 'png to jpg', 'tool:image'], ['en', 'webp to png', 'tool:image'], ['en', 'jpg', 'tool:image'], ['en', 'resize png', 'photo-resize'], ['en', 'heic to png', 'gap-heic'], ['en', 'heic to pdf', 'gap-heic'], ['en', 'convert heic to png', 'gap-heic'], ['en', 'iphone photos to pdf', 'gap-heic'], ['en', 'video to mp3', 'audio-extract'], ['en', 'video to text', 'audio-speech'], ['en', 'convert video to mp3', 'audio-extract'], ['en', 'convert video to text', 'audio-speech'], ['en', 'convert video to mp4', 'video-convert'],
  ['pl', 'konwertuj wideo', 'tool:video'], ['pl', 'wyciągnij dźwięk z wideo', 'audio-extract'], ['pl', 'wideo na tekst', 'audio-speech'],
  ['uk', 'перетворити відео', 'tool:video'], ['uk', 'відео в текст', 'audio-speech'], ['uk', 'стиснути пдф', 'pdf-compress'], ['uk', 'пдф у ворд', 'gap-pdf-word'], ['uk', 'ворд в пдф', 'docs-word-pdf'], ['uk', 'підписати ПДФ', 'pdf-sign'], ['uk', 'пдф', 'tool:pdf'],
  ['en', 'cut a video', 'video-trim'], ['en', 'shorten mp4', 'video-trim'], ['en', 'trim mov', 'video-trim'], ['en', 'mov to mp4', 'video-convert'], ['en', 'video to gif', 'video-convert'], ['en', 'gif to mp4', 'video-convert'],
  ['pl', 'przytnij film', 'video-trim'], ['pl', 'wytnij fragment wideo', 'video-trim'], ['fr', 'couper une vidéo', 'video-trim'], ['it', 'tagliare un video', 'video-trim'], ['tr', 'videoyu kırp', 'video-trim'], ['de', 'videos kürzen', 'video-trim'], ['uk', 'вирізати відео', 'video-trim'],
  ['de', 'video umwandeln', 'tool:video'], ['de', 'video in text umwandeln', 'audio-speech'], ['de', 'video in mp3 umwandeln', 'audio-extract'], ['de', 'pdfs verkleinern', 'pdf-compress'], ['de', 'png in jpg umwandeln', 'tool:image'], ['de', 'png in jpg', 'tool:image'],
  ['es', 'convertir vídeo', 'tool:video'], ['es', 'convertir video', 'tool:video'], ['es', 'sacar audio de vídeo', 'audio-extract'], ['es', 'vídeo a texto', 'audio-speech'],
  ['fr', 'convertir vidéo', 'tool:video'], ['fr', 'convertir une vidéo', 'tool:video'], ['fr', 'vidéo en texte', 'audio-speech'],
  ['pt', 'converter vídeo', 'tool:video'], ['pt', 'vídeo em texto', 'audio-speech'], ['pt', 'assinar pdfs', 'pdf-sign'],
  ['it', 'convertire video', 'tool:video'], ['it', 'converti video', 'tool:video'], ['it', 'video in testo', 'audio-speech'],
  ['tr', 'video dönüştür', 'tool:video'], ['tr', 'video metne çevir', 'audio-speech'],
];
