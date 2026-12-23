import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, input, output } from '@angular/core';

/** Códigos de comodidade da API (lista fechada, espelha o backend). */
export type AmenityCode =
  | 'covered'
  | 'cameras'
  | 'valet'
  | 'motorcycles'
  | 'evCharging'
  | 'accessible'
  | 'pix'
  | 'creditCard';

export interface AmenityOption {
  code: AmenityCode;
  label: string;
}

/** Catálogo na ordem de exibição (mesma ordem das respostas da API). */
export const AMENITIES: AmenityOption[] = [
  { code: 'covered', label: 'Coberto' },
  { code: 'cameras', label: 'Câmeras' },
  { code: 'valet', label: 'Manobrista' },
  { code: 'motorcycles', label: 'Aceita moto' },
  { code: 'evCharging', label: 'Carregador elétrico' },
  { code: 'accessible', label: 'Acessível' },
  { code: 'pix', label: 'Aceita Pix' },
  { code: 'creditCard', label: 'Aceita cartão' },
];

export function amenityLabel(code: string): string {
  return AMENITIES.find((amenity) => amenity.code === code)?.label ?? code;
}

/**
 * Chips de comodidades. Dois usos:
 * - exibição (cards/detalhe): spans com ícone + rótulo, `max` limita e
 *   mostra "+N" para o restante;
 * - seleção (formulário e filtro da busca): botões alternáveis com
 *   aria-pressed, emitindo o código clicado em `toggle`.
 */
@Component({
  selector: 'app-amenity-chips',
  template: `
    @if (selectable()) {
      @for (option of AMENITIES; track option.code) {
        <button
          type="button"
          class="amenity-chip is-toggle"
          [class.is-selected]="isSelected(option.code)"
          [attr.aria-pressed]="isSelected(option.code)"
          (click)="toggle.emit(option.code)"
        >
          <ng-container [ngTemplateOutlet]="icon" [ngTemplateOutletContext]="{ code: option.code }" />
          {{ option.label }}
        </button>
      }
    } @else {
      @for (code of visible(); track code) {
        <span class="amenity-chip">
          <ng-container [ngTemplateOutlet]="icon" [ngTemplateOutletContext]="{ code }" />
          {{ amenityLabel(code) }}
        </span>
      }
      @if (hiddenCount() > 0) {
        <span class="amenity-chip amenity-more">+{{ hiddenCount() }}</span>
      }
    }

    <ng-template #icon let-code="code">
      <svg
        width="14"
        height="14"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2.1"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        @switch (code) {
          @case ('covered') {
            <path d="M3 11 12 4l9 7" /><path d="M5 10v9M19 10v9M5 19h14" />
          }
          @case ('cameras') {
            <path d="m3 8 13-3 2 6-13 3z" /><path d="M8 12v4M5 20h7" />
          }
          @case ('valet') {
            <circle cx="8" cy="15" r="4.5" /><path d="m11.2 11.8 8.3-8.3M16 6l3 3M13.5 8.5l2.5 2.5" />
          }
          @case ('motorcycles') {
            <circle cx="5.5" cy="16.5" r="3" /><circle cx="18.5" cy="16.5" r="3" />
            <path d="M5.5 16.5 9 10h4l2.5 6.5M13 10l1.5-3H17" />
          }
          @case ('evCharging') {
            <path d="M13 2 4.5 13.5H11L9.5 22 19 10h-6.5z" />
          }
          @case ('accessible') {
            <circle cx="13" cy="4.5" r="1.8" />
            <path d="M13 8v5h5l2 5M13 11H9.5M15.5 16.5a5 5 0 1 1-6.8-5" />
          }
          @case ('pix') {
            <path d="M12 3.5 20.5 12 12 20.5 3.5 12z" /><circle cx="12" cy="12" r="2.6" />
          }
          @case ('creditCard') {
            <rect x="3" y="6" width="18" height="13" rx="2" /><path d="M3 10h18" />
          }
        }
      </svg>
    </ng-template>
  `,
  styles: `
    :host {
      display: flex;
      flex-wrap: wrap;
      gap: 0.45rem;
    }

    .amenity-chip {
      display: inline-flex;
      align-items: center;
      gap: 0.38rem;
      padding: 0.22rem 0.7rem;
      border-radius: 999px;
      background: var(--surface-2);
      border: 1px solid var(--border);
      color: var(--text-2);
      font-size: 0.83rem;
      font-weight: 600;
      white-space: nowrap;
    }

    .amenity-chip svg {
      flex: none;
      color: var(--primary);
    }

    .amenity-more {
      color: var(--muted);
    }

    button.amenity-chip.is-toggle {
      min-height: 38px;
      padding: 0.4rem 0.85rem;
      font: inherit;
      font-size: 0.88rem;
      cursor: pointer;
      background: var(--surface);
      transition:
        border-color 0.15s ease,
        background-color 0.15s ease,
        color 0.15s ease;
      -webkit-tap-highlight-color: transparent;
    }

    button.amenity-chip.is-toggle:hover {
      border-color: var(--border-strong);
    }

    button.amenity-chip.is-toggle.is-selected {
      background: var(--primary);
      border-color: var(--primary);
      color: #fff;
    }

    button.amenity-chip.is-toggle.is-selected svg {
      color: var(--accent);
    }
  `,
  imports: [NgTemplateOutlet],
})
export class AmenityChips {
  protected readonly AMENITIES = AMENITIES;
  protected readonly amenityLabel = amenityLabel;

  /** Códigos exibidos (exibição) ou selecionados (seleção). */
  readonly amenities = input<readonly string[]>([]);
  /** true = botões alternáveis com o catálogo inteiro. */
  readonly selectable = input(false);
  /** Limite de chips na exibição (0 = todos); o resto vira "+N". */
  readonly max = input(0);

  readonly toggle = output<AmenityCode>();

  protected readonly visible = computed(() => {
    const all = this.amenities();
    const max = this.max();
    return max > 0 ? all.slice(0, max) : all;
  });

  protected readonly hiddenCount = computed(() =>
    Math.max(0, this.amenities().length - this.visible().length),
  );

  protected isSelected(code: AmenityCode): boolean {
    return this.amenities().includes(code);
  }
}
