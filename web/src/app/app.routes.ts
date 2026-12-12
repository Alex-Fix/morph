import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: '', title: 'Morph', loadComponent: () => import('./pages/home/home-page').then((m) => m.HomePage) },
  { path: 'json', title: 'JSON formatter · Morph', loadComponent: () => import('./tools/json/ui/json-page').then((m) => m.JsonPage) },
  { path: 'csv', title: 'CSV viewer · Morph', loadComponent: () => import('./tools/csv/ui/csv-page').then((m) => m.CsvPage) },
  { path: 'image', title: 'Image converter · Morph', loadComponent: () => import('./tools/image/ui/image-page').then((m) => m.ImagePage) },
  { path: 'pdf', title: 'PDF tools · Morph', loadComponent: () => import('./tools/pdf/ui/pdf-page').then((m) => m.PdfPage) },
  { path: 'video', title: 'Video converter · Morph', loadComponent: () => import('./tools/video/ui/video-page').then((m) => m.VideoPage) },
  { path: 'hash', title: 'Hash, Base64 & JWT · Morph', loadComponent: () => import('./tools/hash/ui/hash-page').then((m) => m.HashPage) },
  { path: 'qr', title: 'QR code · Morph', loadComponent: () => import('./tools/qr/ui/qr-page').then((m) => m.QrPage) },
  { path: 'privacy', title: 'Privacy · Morph', loadComponent: () => import('./pages/privacy/privacy-page').then((m) => m.PrivacyPage) },
  { path: '**', redirectTo: '' },
];
