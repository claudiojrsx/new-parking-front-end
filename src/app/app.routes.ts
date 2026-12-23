import { Routes } from '@angular/router';
import { authGuard, guestGuard } from './core/auth.guard';

export const routes: Routes = [
  {
    // Busca pública com mapa — página inicial, sem login.
    path: '',
    loadComponent: () =>
      import('./features/public-search/public-search').then((m) => m.PublicSearch),
    title: 'Parking · Estacionamentos em Santos',
  },
  {
    // Página pública compartilhável do estacionamento, sem login.
    path: 'estacionamento/:id',
    loadComponent: () =>
      import('./features/parking-detail/parking-detail').then((m) => m.ParkingDetail),
    title: 'Estacionamento · Parking',
  },
  {
    path: 'login',
    canActivate: [guestGuard],
    loadComponent: () => import('./features/auth/login/login').then((m) => m.Login),
    title: 'Entrar · Parking',
  },
  {
    path: 'register',
    canActivate: [guestGuard],
    loadComponent: () => import('./features/auth/register/register').then((m) => m.Register),
    title: 'Criar conta · Parking',
  },
  {
    // Recuperação de senha, sem login e sem guestGuard: o link do e-mail
    // precisa funcionar mesmo se já houver uma sessão aberta no navegador.
    path: 'esqueci-minha-senha',
    loadComponent: () =>
      import('./features/auth/forgot-password/forgot-password').then((m) => m.ForgotPassword),
    title: 'Esqueci minha senha · Parking',
  },
  {
    path: 'redefinir-senha',
    loadComponent: () =>
      import('./features/auth/reset-password/reset-password').then((m) => m.ResetPassword),
    title: 'Redefinir senha · Parking',
  },
  {
    path: 'meus-estacionamentos',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/parking-lots/parking-lot-list/parking-lot-list').then(
        (m) => m.ParkingLotList,
      ),
    title: 'Meus estacionamentos · Parking',
  },
  {
    path: 'parking-lots/new',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/parking-lots/parking-lot-form/parking-lot-form').then(
        (m) => m.ParkingLotForm,
      ),
    title: 'Novo estacionamento · Parking',
  },
  {
    path: 'parking-lots/:id/edit',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/parking-lots/parking-lot-form/parking-lot-form').then(
        (m) => m.ParkingLotForm,
      ),
    title: 'Editar estacionamento · Parking',
  },
  { path: '**', redirectTo: '' },
];
