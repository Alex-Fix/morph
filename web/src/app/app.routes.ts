import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: '', title: 'Morph', loadComponent: () => import('./pages/home/home-page').then((m) => m.HomePage) },
  { path: 'json', title: 'JSON formatter · Morph', loadComponent: () => import('./tools/json/ui/json-page').then((m) => m.JsonPage) },
  { path: '**', redirectTo: '' },
];
