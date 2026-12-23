import {
  Component,
  ElementRef,
  OnDestroy,
  OnInit,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { Title } from '@angular/platform-browser';
import { ActivatedRoute, RouterLink } from '@angular/router';
import * as L from 'leaflet';
import { Subscription } from 'rxjs';
import { apiErrorMessage } from '../../core/api-error';
import { PublicParkingService } from '../../core/public-parking.service';
import { PublicParkingLotResponse } from '../../shared/models';
import { AmenityChips } from '../../shared/amenities';
import { OpeningBadge } from '../../shared/opening-badge';
import { DAY_NAMES, WEEK_ORDER, openingDayLabel, todayInSaoPaulo } from '../../shared/opening-hours';
import { ParkingPhoto } from '../../shared/parking-photo';

type DetailState = 'loading' | 'ready' | 'not-found' | 'error';

/**
 * Página pública compartilhável de um estacionamento (/estacionamento/:id),
 * sem login: foto, aberto agora, horários da semana, preços, vagas,
 * mini-mapa e ações (como chegar, WhatsApp, ligar, compartilhar).
 */
@Component({
  selector: 'app-parking-detail',
  imports: [RouterLink, ParkingPhoto, OpeningBadge, AmenityChips],
  templateUrl: './parking-detail.html',
  styleUrl: './parking-detail.css',
})
export class ParkingDetail implements OnInit, OnDestroy {
  private readonly publicParking = inject(PublicParkingService);
  private readonly route = inject(ActivatedRoute);
  private readonly title = inject(Title);

  private readonly mapEl = viewChild<ElementRef<HTMLDivElement>>('mapEl');
  private map: L.Map | null = null;
  private subscription: Subscription | null = null;
  private copiedTimer: ReturnType<typeof setTimeout> | null = null;

  readonly state = signal<DetailState>('loading');
  readonly lot = signal<PublicParkingLotResponse | null>(null);
  readonly error = signal<string | null>(null);
  readonly linkCopied = signal(false);
  readonly canShare = typeof navigator !== 'undefined' && 'share' in navigator;

  /** Horários da semana (segunda a domingo) com o dia de hoje marcado. */
  readonly weekHours = computed(() => {
    const lot = this.lot();
    if (!lot || lot.weeklyHours.length === 0) return [];
    const byDay = new Map(lot.weeklyHours.map((hour) => [hour.dayOfWeek, hour]));
    const today = todayInSaoPaulo();
    return WEEK_ORDER.map((day) => {
      const entry = byDay.get(day);
      return {
        day,
        name: DAY_NAMES[day],
        label: entry ? openingDayLabel(entry) : 'Fechado',
        isToday: day === today,
      };
    });
  });

  constructor() {
    // O mini-mapa nasce quando o detalhe carrega e o elemento entra no DOM.
    effect(() => {
      const element = this.mapEl()?.nativeElement;
      const lot = this.lot();
      if (element && lot && !this.map) this.initMap(element, lot);
    });
  }

  ngOnInit(): void {
    const id = this.route.snapshot.paramMap.get('id');
    if (!id) {
      this.state.set('not-found');
      return;
    }
    this.load(id);
  }

  ngOnDestroy(): void {
    this.subscription?.unsubscribe();
    if (this.copiedTimer) clearTimeout(this.copiedTimer);
    this.map?.remove();
    this.map = null;
  }

  retry(): void {
    const id = this.route.snapshot.paramMap.get('id');
    if (id) this.load(id);
  }

  private load(id: string): void {
    this.state.set('loading');
    this.error.set(null);
    this.subscription?.unsubscribe();
    this.subscription = this.publicParking.getById(id).subscribe({
      next: (lot) => {
        this.lot.set(lot);
        this.state.set('ready');
        this.title.setTitle(`${lot.name} · Parking`);
      },
      error: (err: unknown) => {
        if (err instanceof HttpErrorResponse && err.status === 404) {
          this.state.set('not-found');
          this.title.setTitle('Estacionamento não encontrado · Parking');
          return;
        }
        this.state.set('error');
        this.error.set(
          apiErrorMessage(err, 'Não foi possível carregar o estacionamento agora.'),
        );
      },
    });
  }

  private initMap(element: HTMLDivElement, lot: PublicParkingLotResponse): void {
    this.map = L.map(element, {
      // Sem zoom na roda do mouse: rolar a página não fica preso no mapa.
      scrollWheelZoom: false,
    }).setView([lot.latitude, lot.longitude], 16);

    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>',
    }).addTo(this.map);

    L.marker([lot.latitude, lot.longitude], {
      title: lot.name,
      keyboard: true,
      icon: L.divIcon({
        className: 'parking-pin-wrap',
        // HTML estático (só classes nossas) — nenhum dado do usuário entra aqui.
        html: '<span class="parking-pin is-selected"><span>P</span></span>',
        iconSize: [36, 44],
        iconAnchor: [18, 42],
      }),
    }).addTo(this.map);

    requestAnimationFrame(() => this.map?.invalidateSize());
  }

  // ----- compartilhar -----

  private shareUrl(): string {
    return window.location.href;
  }

  async share(): Promise<void> {
    const lot = this.lot();
    if (!lot) return;
    if (this.canShare) {
      try {
        await navigator.share({
          title: `${lot.name} · Parking`,
          text: `${lot.name} — estacionamento em Santos${lot.neighborhood ? ` (${lot.neighborhood})` : ''}`,
          url: this.shareUrl(),
        });
        return;
      } catch {
        // Usuário cancelou ou o navegador recusou: cai para copiar o link.
      }
    }
    await this.copyLink();
  }

  async copyLink(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.shareUrl());
    } catch {
      // Sem permissão de clipboard: seleciona via prompt como último recurso.
      window.prompt('Copie o link do estacionamento:', this.shareUrl());
      return;
    }
    this.linkCopied.set(true);
    if (this.copiedTimer) clearTimeout(this.copiedTimer);
    this.copiedTimer = setTimeout(() => this.linkCopied.set(false), 2500);
  }

  whatsAppShareUrl(): string | null {
    const lot = this.lot();
    if (!lot) return null;
    const text = `${lot.name} — estacionamento em Santos${lot.neighborhood ? ` (${lot.neighborhood})` : ''}: ${this.shareUrl()}`;
    return `https://wa.me/?text=${encodeURIComponent(text)}`;
  }

  // ----- formatação e links (mesmos da busca pública) -----

  formatMoney(value: number): string {
    return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  }

  updatedLabel(isoDate: string): string {
    const minutes = Math.floor((Date.now() - new Date(isoDate).getTime()) / 60000);
    if (minutes < 1) return 'atualizado agora mesmo';
    if (minutes < 60) return `atualizado há ${minutes} min`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `atualizado há ${hours} h`;
    const formatted = new Date(isoDate).toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
    return `atualizado em ${formatted}`;
  }

  directionsUrl(lot: PublicParkingLotResponse): string {
    return `https://www.google.com/maps/dir/?api=1&destination=${lot.latitude},${lot.longitude}`;
  }

  whatsAppUrl(lot: PublicParkingLotResponse): string | null {
    const digits = (lot.whatsApp ?? '').replace(/\D/g, '');
    if (digits.length < 10) return null;
    return `https://wa.me/${digits.length <= 11 ? `55${digits}` : digits}`;
  }

  phoneUrl(lot: PublicParkingLotResponse): string | null {
    const digits = (lot.phone ?? '').replace(/\D/g, '');
    if (digits.length < 10) return null;
    return `tel:+${digits.length <= 11 ? `55${digits}` : digits}`;
  }
}
