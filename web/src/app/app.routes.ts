import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: '', loadComponent: () => import('./pages/home/home-page').then((m) => m.HomePage) },
  { path: 'json', loadComponent: () => import('./tools/json/ui/json-page').then((m) => m.JsonPage) },
  { path: 'csv', loadComponent: () => import('./tools/csv/ui/csv-page').then((m) => m.CsvPage) },
  { path: 'image', loadComponent: () => import('./tools/image/ui/image-page').then((m) => m.ImagePage) },
  { path: 'photo', loadComponent: () => import('./tools/photo/ui/photo-page').then((m) => m.PhotoPage) },
  { path: 'pdf', loadComponent: () => import('./tools/pdf/ui/pdf-page').then((m) => m.PdfPage) },
  { path: 'video', loadComponent: () => import('./tools/video/ui/video-page').then((m) => m.VideoPage) },
  { path: 'hash', loadComponent: () => import('./tools/hash/ui/hash-page').then((m) => m.HashPage) },
  { path: 'svg', loadComponent: () => import('./tools/svg/ui/svg-page').then((m) => m.SvgPage) },
  { path: 'qr', loadComponent: () => import('./tools/qr/ui/qr-page').then((m) => m.QrPage) },
  { path: 'ids', loadComponent: () => import('./tools/ids/ui/ids-page').then((m) => m.IdsPage) },
  { path: 'time', loadComponent: () => import('./tools/time/ui/time-page').then((m) => m.TimePage) },
  { path: 'color', loadComponent: () => import('./tools/color/ui/color-page').then((m) => m.ColorPage) },
  { path: 'yaml', loadComponent: () => import('./tools/yaml/ui/yaml-page').then((m) => m.YamlPage) },
  { path: 'encode', loadComponent: () => import('./tools/encode/ui/encode-page').then((m) => m.EncodePage) },
  { path: 'types', loadComponent: () => import('./tools/types/ui/types-page').then((m) => m.TypesPage) },
  { path: 'text', loadComponent: () => import('./tools/text/ui/text-page').then((m) => m.TextPage) },
  { path: 'docs', loadComponent: () => import('./tools/docs/ui/docs-page').then((m) => m.DocsPage) },
  { path: 'utils', loadComponent: () => import('./tools/utils/ui/utils-page').then((m) => m.UtilsPage) },
  { path: 'audio', loadComponent: () => import('./tools/audio/ui/audio-page').then((m) => m.AudioPage) },
  { path: 'imgedit', loadComponent: () => import('./tools/imgedit/ui/imgedit-page').then((m) => m.ImgeditPage) },
  { path: 'gen', loadComponent: () => import('./tools/gen/ui/gen-page').then((m) => m.GenPage) },
  { path: 'format', loadComponent: () => import('./tools/format/ui/format-page').then((m) => m.FormatPage) },
  { path: 'crypto', loadComponent: () => import('./tools/crypto/ui/crypto-page').then((m) => m.CryptoPage) },
  { path: 'batch', loadComponent: () => import('./tools/batch/ui/batch-page').then((m) => m.BatchPage) },
  { path: 'topdf', loadComponent: () => import('./tools/topdf/ui/topdf-page').then((m) => m.ToPdfPage) },
  { path: 'privacy', loadComponent: () => import('./pages/privacy/privacy-page').then((m) => m.PrivacyPage) },
<<<<<<< HEAD
  { path: 'guide', loadComponent: () => import('./pages/guide/guide-page').then((m) => m.GuidePage) },
=======
>>>>>>> origin/main
  { path: 'feedback', loadComponent: () => import('./pages/feedback/feedback-page').then((m) => m.FeedbackPage) },
  { path: '**', redirectTo: '' },
];
