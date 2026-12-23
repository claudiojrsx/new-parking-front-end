import { Component, computed, effect, input, signal } from '@angular/core';
import { environment } from '../../environments/environment';

/**
 * Monta a URL absoluta da foto a partir do caminho relativo que a API
 * devolve (/uploads/parking-lots/...). URL externa antiga (http...) passa
 * direto; sem foto, retorna null.
 */
export function resolvePhotoUrl(photoUrl: string | null | undefined): string | null {
  if (!photoUrl) return null;
  if (/^https?:\/\//i.test(photoUrl)) return photoUrl;
  return `${environment.apiUrl}${photoUrl.startsWith('/') ? '' : '/'}${photoUrl}`;
}

/**
 * Foto de capa do estacionamento, com placeholder elegante no tema
 * (gradiente azul-petróleo/champanhe com a marca "P") quando não há foto
 * ou a imagem falha ao carregar. O tamanho quem manda é a classe do
 * componente pai (card, detalhe, preview do formulário).
 */
@Component({
  selector: 'app-parking-photo',
  template: `
    @if (src() && !failed()) {
      <img
        class="photo-img"
        [src]="src()"
        [alt]="'Foto de ' + name()"
        loading="lazy"
        (error)="failed.set(true)"
      />
    } @else {
      <span class="photo-placeholder" role="img" [attr.aria-label]="'Sem foto de ' + name()">
        <span class="photo-placeholder-mark" aria-hidden="true">P</span>
      </span>
    }
  `,
  styles: `
    :host {
      display: block;
      overflow: hidden;
      background: var(--surface-2);
    }

    .photo-img {
      display: block;
      width: 100%;
      height: 100%;
      object-fit: cover;
    }

    .photo-placeholder {
      display: grid;
      place-items: center;
      width: 100%;
      height: 100%;
      background:
        radial-gradient(120% 140% at 85% 0%, rgb(198 165 107 / 0.35), transparent 55%),
        linear-gradient(135deg, var(--primary) 0%, var(--primary-dark) 100%);
    }

    .photo-placeholder-mark {
      display: grid;
      place-items: center;
      width: 44px;
      height: 44px;
      border-radius: 12px;
      border: 1px solid rgb(198 165 107 / 0.65);
      color: var(--accent);
      font-size: 1.35rem;
      font-weight: 800;
      letter-spacing: -0.02em;
    }
  `,
})
export class ParkingPhoto {
  readonly photoUrl = input<string | null>(null);
  readonly name = input('');
  /** URL já pronta (preview local do arquivo escolhido no formulário). */
  readonly previewUrl = input<string | null>(null);

  protected readonly failed = signal(false);
  protected readonly src = computed(() => this.previewUrl() ?? resolvePhotoUrl(this.photoUrl()));

  constructor() {
    // Foto trocou: tenta carregar de novo, mesmo se a anterior falhou.
    effect(() => {
      this.src();
      this.failed.set(false);
    });
  }
}
