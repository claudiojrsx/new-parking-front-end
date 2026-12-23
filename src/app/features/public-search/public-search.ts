import {
  AfterViewInit,
  Component,
  ElementRef,
  OnDestroy,
  ViewChild,
  computed,
  inject,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import * as L from 'leaflet';
import { Subscription } from 'rxjs';
import { apiErrorMessage } from '../../core/api-error';
import { PublicParkingService } from '../../core/public-parking.service';
import { PublicParkingLotResponse } from '../../shared/models';
import { AmenityChips, AmenityCode } from '../../shared/amenities';
import { OpeningBadge } from '../../shared/opening-badge';
import { ParkingPhoto } from '../../shared/parking-photo';

/** Centro de Santos — ponto de referência padrão da busca e do mapa. */
const SANTOS_CENTER = { latitude: -23.9608, longitude: -46.3336 };

interface ReferencePoint {
  latitude: number;
  longitude: number;
}

@Component({
  selector: 'app-public-search',
  imports: [RouterLink, ParkingPhoto, OpeningBadge, AmenityChips],
  templateUrl: './public-search.html',
  styleUrl: './public-search.css',
})
export class PublicSearch implements AfterViewInit, OnDestroy {
  private readonly publicParking = inject(PublicParkingService);

  @ViewChild('mapEl', { static: true }) private mapEl!: ElementRef<HTMLDivElement>;

  readonly results = signal<PublicParkingLotResponse[]>([]);
  readonly loading = signal(true);
  readonly hasLoaded = signal(false);
  readonly error = signal<string | null>(null);
  readonly selectedId = signal<string | null>(null);
  /** Bairros já vistos nos resultados (acumula, para o select não encolher ao filtrar). */
  readonly neighborhoods = signal<string[]>([]);

  readonly searchText = signal('');
  readonly neighborhood = signal('');
  readonly onlyAvailable = signal(false);
  readonly onlyOpenNow = signal(false);
  readonly radiusKm = signal<number | null>(null);
  /** Comodidades exigidas no filtro (lógica E). */
  readonly selectedAmenities = signal<AmenityCode[]>([]);
  /** '' = padrão da API (distância); distance/priceAsc/priceDesc/name. */
  readonly sort = signal('');

  readonly userLocation = signal<ReferencePoint | null>(null);
  readonly locating = signal(false);
  readonly locationError = signal<string | null>(null);

  readonly referenceLabel = computed(() =>
    this.userLocation() ? 'Distâncias a partir da sua localização.' : 'Distâncias a partir do centro de Santos.',
  );

  private map: L.Map | null = null;
  private markersLayer: L.LayerGroup | null = null;
  private userMarker: L.Marker | null = null;
  private readonly markerById = new Map<string, L.Marker>();
  private searchSubscription: Subscription | null = null;
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;

  ngAfterViewInit(): void {
    this.map = L.map(this.mapEl.nativeElement, { scrollWheelZoom: true }).setView(
      [SANTOS_CENTER.latitude, SANTOS_CENTER.longitude],
      13,
    );
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>',
    }).addTo(this.map);
    this.markersLayer = L.layerGroup().addTo(this.map);
    this.load(true);
  }

  ngOnDestroy(): void {
    if (this.debounceTimer) clearTimeout(this.debounceTimer);
    this.searchSubscription?.unsubscribe();
    this.map?.remove();
    this.map = null;
  }

  // ----- filtros -----

  onSearchInput(event: Event): void {
    this.searchText.set((event.target as HTMLInputElement).value);
    if (this.debounceTimer) clearTimeout(this.debounceTimer);
    // Digitar não recentraliza o mapa a cada tecla: só atualiza lista e pinos.
    this.debounceTimer = setTimeout(() => this.load(false), 350);
  }

  onNeighborhoodChange(event: Event): void {
    this.neighborhood.set((event.target as HTMLSelectElement).value);
    this.load(true);
  }

  onRadiusChange(event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    this.radiusKm.set(value === '' ? null : Number(value));
    this.load(true);
  }

  onOnlyAvailableChange(event: Event): void {
    this.onlyAvailable.set((event.target as HTMLInputElement).checked);
    this.load(true);
  }

  onOnlyOpenNowChange(event: Event): void {
    this.onlyOpenNow.set((event.target as HTMLInputElement).checked);
    this.load(true);
  }

  onAmenityToggle(code: AmenityCode): void {
    this.selectedAmenities.update((selected) =>
      selected.includes(code)
        ? selected.filter((item) => item !== code)
        : [...selected, code],
    );
    this.load(true);
  }

  onSortChange(event: Event): void {
    this.sort.set((event.target as HTMLSelectElement).value);
    // Ordenar não recentraliza o mapa: só a lista muda de ordem.
    this.load(false);
  }

  clearFilters(): void {
    this.searchText.set('');
    this.neighborhood.set('');
    this.onlyAvailable.set(false);
    this.onlyOpenNow.set(false);
    this.radiusKm.set(null);
    this.selectedAmenities.set([]);
    this.sort.set('');
    this.load(true);
  }

  retry(): void {
    this.load(true);
  }

  useMyLocation(): void {
    if (!navigator.geolocation) {
      this.locationError.set('Seu navegador não oferece localização. A busca continua a partir do centro de Santos.');
      return;
    }
    this.locating.set(true);
    this.locationError.set(null);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        this.locating.set(false);
        this.userLocation.set({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        });
        this.renderUserMarker();
        this.load(true);
      },
      (geoError) => {
        this.locating.set(false);
        this.locationError.set(
          geoError.code === geoError.PERMISSION_DENIED
            ? 'Você não autorizou a localização. Sem problema: a busca continua a partir do centro de Santos.'
            : 'Não consegui obter sua localização agora. A busca continua a partir do centro de Santos.',
        );
      },
      { timeout: 10000, maximumAge: 60000 },
    );
  }

  // ----- seleção lista <-> mapa -----

  private selectFromMarker(lot: PublicParkingLotResponse): void {
    this.selectedId.set(lot.id);
    this.updatePinSelection();
    document
      .getElementById(`lot-card-${lot.id}`)
      ?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  // ----- dados -----

  private load(fitBoundsAfter: boolean): void {
    const reference = this.userLocation() ?? SANTOS_CENTER;
    this.loading.set(true);
    this.error.set(null);
    this.searchSubscription?.unsubscribe();
    this.searchSubscription = this.publicParking
      .search({
        search: this.searchText(),
        neighborhood: this.neighborhood(),
        latitude: reference.latitude,
        longitude: reference.longitude,
        radiusKm: this.radiusKm() ?? undefined,
        onlyAvailable: this.onlyAvailable(),
        onlyOpenNow: this.onlyOpenNow(),
        amenities: this.selectedAmenities(),
        sort: this.sort() || undefined,
      })
      .subscribe({
        next: (lots) => {
          this.results.set(lots);
          this.loading.set(false);
          this.hasLoaded.set(true);
          this.accumulateNeighborhoods(lots);
          if (this.selectedId() && !lots.some((lot) => lot.id === this.selectedId())) {
            this.selectedId.set(null);
          }
          this.renderMarkers();
          if (fitBoundsAfter) this.fitToResults();
        },
        error: (err: unknown) => {
          this.loading.set(false);
          this.hasLoaded.set(true);
          this.error.set(
            apiErrorMessage(err, 'Não foi possível buscar estacionamentos agora. Tente de novo.'),
          );
        },
      });
  }

  private accumulateNeighborhoods(lots: PublicParkingLotResponse[]): void {
    const known = new Set(this.neighborhoods());
    for (const lot of lots) {
      if (lot.neighborhood?.trim()) known.add(lot.neighborhood.trim());
    }
    this.neighborhoods.set([...known].sort((a, b) => a.localeCompare(b, 'pt-BR')));
  }

  // ----- mapa -----

  private renderMarkers(): void {
    if (!this.map || !this.markersLayer) return;
    this.markersLayer.clearLayers();
    this.markerById.clear();

    for (const lot of this.results()) {
      const marker = L.marker([lot.latitude, lot.longitude], {
        icon: this.pinIcon(lot),
        title: lot.name,
        keyboard: true,
      });
      marker.bindPopup(this.buildPopup(lot));
      marker.on('click', () => this.selectFromMarker(lot));
      marker.addTo(this.markersLayer);
      this.markerById.set(lot.id, marker);
    }
    this.renderUserMarker();
  }

  private pinIcon(lot: PublicParkingLotResponse): L.DivIcon {
    const full = lot.availability.availableSpots === 0;
    const selected = lot.id === this.selectedId();
    // HTML estático (só classes nossas) — nenhum dado do usuário entra aqui.
    return L.divIcon({
      className: 'parking-pin-wrap',
      html: `<span class="parking-pin${full ? ' is-full' : ''}${selected ? ' is-selected' : ''}"><span>P</span></span>`,
      iconSize: [36, 44],
      iconAnchor: [18, 42],
      popupAnchor: [0, -40],
    });
  }

  /** Atualiza o destaque dos pinos sem recriar marcadores (não fecha o popup aberto). */
  private updatePinSelection(): void {
    for (const lot of this.results()) {
      const pin = this.markerById
        .get(lot.id)
        ?.getElement()
        ?.querySelector('.parking-pin');
      pin?.classList.toggle('is-selected', lot.id === this.selectedId());
    }
  }

  /** Popup montado com textContent: nome/endereço do cadastro nunca viram HTML. */
  private buildPopup(lot: PublicParkingLotResponse): HTMLElement {
    const container = document.createElement('div');
    container.className = 'parking-popup';

    const title = document.createElement('strong');
    title.textContent = lot.name;
    container.appendChild(title);

    const address = document.createElement('p');
    address.textContent = lot.neighborhood ? `${lot.address} · ${lot.neighborhood}` : lot.address;
    container.appendChild(address);

    const meta = document.createElement('p');
    const spots =
      lot.availability.availableSpots === 0
        ? 'Sem vagas livres agora'
        : `${lot.availability.availableSpots} de ${lot.availability.totalSpots} vagas livres`;
    meta.textContent = `${spots} · 1ª hora ${this.formatMoney(lot.priceTable.firstHour)}`;
    container.appendChild(meta);

    if (lot.openingStatusLabel) {
      const status = document.createElement('p');
      status.className = lot.isOpenNow ? 'popup-open' : 'popup-closed';
      status.textContent = lot.openingStatusLabel;
      container.appendChild(status);
    }

    const link = document.createElement('a');
    link.className = 'popup-link';
    link.href = `/estacionamento/${lot.id}`;
    link.textContent = 'Ver detalhes';
    container.appendChild(link);

    return container;
  }

  private renderUserMarker(): void {
    const location = this.userLocation();
    if (!this.map || !location) return;
    if (this.userMarker) this.userMarker.remove();
    this.userMarker = L.marker([location.latitude, location.longitude], {
      icon: L.divIcon({
        className: 'parking-pin-wrap',
        html: '<span class="user-location-dot"></span>',
        iconSize: [18, 18],
        iconAnchor: [9, 9],
      }),
      title: 'Você está aqui',
      interactive: false,
    }).addTo(this.map);
  }

  private fitToResults(): void {
    if (!this.map) return;
    const points: L.LatLngExpression[] = this.results().map((lot) => [lot.latitude, lot.longitude]);
    const location = this.userLocation();
    if (location) points.push([location.latitude, location.longitude]);
    if (points.length === 0) return;
    if (points.length === 1) {
      this.map.setView(points[0], 15);
      return;
    }
    this.map.fitBounds(L.latLngBounds(points), { padding: [36, 36], maxZoom: 15 });
  }

  // ----- formatação e links -----

  formatDistance(distanceKm: number | null): string {
    if (distanceKm === null) return '';
    if (distanceKm < 1) return `${Math.max(10, Math.round((distanceKm * 1000) / 10) * 10)} m`;
    return `${distanceKm.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km`;
  }

  formatMoney(value: number): string {
    return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  }

}
