import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: '', title: 'Morph', loadComponent: () => import('./pages/home/home-page').then((m) => m.HomePage) },
  { path: 'json', title: 'JSON formatter · Morph', loadComponent: () => import('./tools/json/ui/json-page').then((m) => m.JsonPage) },
  { path: 'csv', title: 'CSV viewer · Morph', loadComponent: () => import('./tools/csv/ui/csv-page').then((m) => m.CsvPage) },
  { path: 'image', title: 'Image converter · Morph', loadComponent: () => import('./tools/image/ui/image-page').then((m) => m.ImagePage) },
  { path: 'photo', title: 'Image toolkit · Morph', loadComponent: () => import('./tools/photo/ui/photo-page').then((m) => m.PhotoPage) },
  { path: 'pdf', title: 'PDF tools · Morph', loadComponent: () => import('./tools/pdf/ui/pdf-page').then((m) => m.PdfPage) },
  { path: 'video', title: 'Video converter · Morph', loadComponent: () => import('./tools/video/ui/video-page').then((m) => m.VideoPage) },
  { path: 'hash', title: 'Hash, Base64 & JWT · Morph', loadComponent: () => import('./tools/hash/ui/hash-page').then((m) => m.HashPage) },
  { path: 'qr', title: 'QR code · Morph', loadComponent: () => import('./tools/qr/ui/qr-page').then((m) => m.QrPage) },
  { path: 'ids', title: 'UUID & ULID · Morph', loadComponent: () => import('./tools/ids/ui/ids-page').then((m) => m.IdsPage) },
  { path: 'time', title: 'Time & cron · Morph', loadComponent: () => import('./tools/time/ui/time-page').then((m) => m.TimePage) },
  { path: 'color', title: 'Color · Morph', loadComponent: () => import('./tools/color/ui/color-page').then((m) => m.ColorPage) },
  { path: 'yaml', title: 'YAML ⇄ JSON · Morph', loadComponent: () => import('./tools/yaml/ui/yaml-page').then((m) => m.YamlPage) },
  { path: 'encode', title: 'Encode & decode · Morph', loadComponent: () => import('./tools/encode/ui/encode-page').then((m) => m.EncodePage) },
  { path: 'types', title: 'JSON to types · Morph', loadComponent: () => import('./tools/types/ui/types-page').then((m) => m.TypesPage) },
  { path: 'text', title: 'Text tools · Morph', loadComponent: () => import('./tools/text/ui/text-page').then((m) => m.TextPage) },
  { path: 'utils', title: 'Everyday utilities · Morph', loadComponent: () => import('./tools/utils/ui/utils-page').then((m) => m.UtilsPage) },
  { path: 'imgedit', title: 'Image editor · Morph', loadComponent: () => import('./tools/imgedit/ui/imgedit-page').then((m) => m.ImgeditPage) },
  { path: 'privacy', title: 'Privacy · Morph', loadComponent: () => import('./pages/privacy/privacy-page').then((m) => m.PrivacyPage) },
  { path: '**', redirectTo: '' },
];
