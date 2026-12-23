import { Component, computed, inject, signal } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { AuthService } from './core/auth.service';
import { PwaPrompts } from './shared/pwa-prompts';

@Component({
  selector: 'app-root',
  imports: [RouterLink, RouterOutlet, PwaPrompts],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  readonly user = this.auth.user;
  readonly isAuthenticated = this.auth.isAuthenticated;

  private readonly currentUrl = signal(this.router.url);
  /** Login/cadastro têm o próprio painel de marca; o topo global some neles. */
  readonly showTopbar = computed(() => {
    const url = this.currentUrl();
    return !url.startsWith('/login') && !url.startsWith('/register');
  });

  constructor() {
    this.router.events
      .pipe(filter((event): event is NavigationEnd => event instanceof NavigationEnd))
      .subscribe((event) => this.currentUrl.set(event.urlAfterRedirects));
  }

  logout(): void {
    this.auth.logout();
    void this.router.navigate(['/']);
  }
}
