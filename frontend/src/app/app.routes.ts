import { Routes } from '@angular/router';
import { authGuard, guestGuard } from './core/guards/auth.guard';

export const routes: Routes = [
  {
    path: 'login',
    canActivate: [guestGuard],
    loadComponent: () =>
      import('./features/auth/login/login.component').then((m) => m.LoginComponent)
  },
  {
    path: 'register',
    canActivate: [guestGuard],
    loadComponent: () =>
      import('./features/auth/register/register.component').then((m) => m.RegisterComponent)
  },
  {
    path: 'notes',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/notes/notes-workspace.component').then((m) => m.NotesWorkspaceComponent)
  },
  {
    path: 'notes/:id',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/notes/notes-workspace.component').then((m) => m.NotesWorkspaceComponent)
  },
  {
    path: 'chats',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/chats/chats-workspace.component').then((m) => m.ChatsWorkspaceComponent)
  },
  {
    path: 'chats/:id',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/chats/chats-workspace.component').then((m) => m.ChatsWorkspaceComponent)
  },
  {
    path: 'api-keys',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/api-keys/api-keys.component').then((m) => m.ApiKeysComponent)
  },
  {
    path: 'oauth/authorize',
    loadComponent: () =>
      import('./features/oauth/oauth-authorize.component').then((m) => m.OAuthAuthorizeComponent)
  },
  {
    path: '',
    pathMatch: 'full',
    canActivate: [guestGuard],
    loadComponent: () =>
      import('./features/landing/landing.component').then((m) => m.LandingComponent)
  },
  {
    path: '**',
    redirectTo: ''
  }
];
