import {
  Component,
  ElementRef,
  OnDestroy,
  OnInit,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import {
  AbstractControl,
  FormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import * as L from 'leaflet';
import { Subscription, debounceTime, firstValueFrom, merge } from 'rxjs';
import { apiErrorMessage } from '../../../core/api-error';
import { ParkingLotsService } from '../../../core/parking-lots.service';
import {
  OpeningHourRequest,
  OpeningHourResponse,
  UpsertParkingLotRequest,
} from '../../../shared/models';
import { AmenityChips, AmenityCode } from '../../../shared/amenities';
import { ParkingPhoto } from '../../../shared/parking-photo';

/** Centro de Santos: ponto de partida do seletor de localização. */
const SANTOS_CENTER = { latitude: -23.9608, longitude: -46.3336 };

/**
 * Caixa em volta de Santos/Baixada Santista. Vai como `viewbox` (preferência)
 * na busca do Nominatim e também valida o resultado no cliente.
 * Não usamos `bounded=1`: pela documentação do Nominatim, com bounded a
 * busca livre por endereço não é permitida (só busca por amenidade).
 */
/** Foto de capa: mesmos limites que a API valida (JPEG/PNG/WebP, 5 MB). */
const PHOTO_MAX_BYTES = 5 * 1024 * 1024;
const PHOTO_ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

const SANTOS_VIEWBOX = '-46.45,-23.85,-46.20,-24.05';
const SANTOS_REGION = { minLat: -24.1, maxLat: -23.8, minLng: -46.55, maxLng: -46.1 };

interface NominatimResult {
  lat?: string;
  lon?: string;
  display_name?: string;
}

type LocationFeedback = { kind: 'success' | 'error'; text: string };

/** Modo de um grupo de dias no editor de horário. */
type HoursMode = 'custom' | '24h' | 'closed';

interface HoursGroup {
  key: 'weekdays' | 'saturday' | 'sunday';
  label: string;
  /** Dias da semana do grupo (0 = domingo … 6 = sábado). */
  days: number[];
  mode: HoursMode;
  opensAt: string;
  closesAt: string;
}

/** Grupos do editor: segunda a sexta, sábado e domingo. */
function defaultHoursGroups(): HoursGroup[] {
  return [
    { key: 'weekdays', label: 'Segunda a sexta', days: [1, 2, 3, 4, 5], mode: 'custom', opensAt: '08:00', closesAt: '18:00' },
    { key: 'saturday', label: 'Sábado', days: [6], mode: 'custom', opensAt: '08:00', closesAt: '13:00' },
    { key: 'sunday', label: 'Domingo', days: [0], mode: 'closed', opensAt: '08:00', closesAt: '18:00' },
  ];
}

function groupFromEntry(group: HoursGroup, entry: OpeningHourResponse | undefined): HoursGroup {
  if (!entry) return group;
  return {
    ...group,
    mode: entry.isClosed ? 'closed' : entry.is24Hours ? '24h' : 'custom',
    opensAt: entry.opensAt ?? group.opensAt,
    closesAt: entry.closesAt ?? group.closesAt,
  };
}

function sameEntry(a: OpeningHourResponse, b: OpeningHourResponse): boolean {
  return (
    a.isClosed === b.isClosed &&
    a.is24Hours === b.is24Hours &&
    a.opensAt === b.opensAt &&
    a.closesAt === b.closesAt
  );
}

/** Vagas livres não podem passar do total. */
function spotsCoherent(group: AbstractControl): ValidationErrors | null {
  const total = group.get('totalSpots')?.value as number | null;
  const available = group.get('availableSpots')?.value as number | null;
  if (total === null || available === null || available === undefined) return null;
  return available > total ? { availableAboveTotal: true } : null;
}

function round6(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}

function validCoordinates(latitude: unknown, longitude: unknown): boolean {
  const lat = Number(latitude);
  const lng = Number(longitude);
  return (
    latitude !== null &&
    latitude !== '' &&
    longitude !== null &&
    longitude !== '' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

@Component({
  selector: 'app-parking-lot-form',
  imports: [ReactiveFormsModule, RouterLink, ParkingPhoto, AmenityChips],
  templateUrl: './parking-lot-form.html',
  styleUrl: './parking-lot-form.css',
})
export class ParkingLotForm implements OnInit, OnDestroy {
  private readonly fb = inject(FormBuilder);
  private readonly service = inject(ParkingLotsService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  private readonly mapEl = viewChild<ElementRef<HTMLDivElement>>('mapEl');
  private map: L.Map | null = null;
  private marker: L.Marker | null = null;
  private subscriptions = new Subscription();
  private geocodeAbort: AbortController | null = null;
  private destroyed = false;

  readonly editingId = signal<string | null>(null);
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly error = signal<string | null>(null);

  // Foto de capa: atual (edição), arquivo escolhido e remoção pendente.
  // Nada é enviado até salvar — aí o upload/remoção acontece em seguida.
  readonly currentPhotoUrl = signal<string | null>(null);
  readonly selectedPhoto = signal<File | null>(null);
  readonly photoPreviewUrl = signal<string | null>(null);
  readonly photoRemovalPending = signal(false);
  readonly photoError = signal<string | null>(null);

  // Horário de funcionamento: três grupos (seg–sex, sáb, dom) expandidos
  // para os 7 dias ao salvar. Se a edição trouxer dias úteis divergentes
  // entre si e o dono não mexer na seção, o horário original é reenviado
  // como está — nada se perde no agrupamento.
  readonly hoursEnabled = signal(true);
  readonly hoursGroups = signal<HoursGroup[]>(defaultHoursGroups());
  readonly hoursDivergent = signal(false);
  readonly hoursError = signal<string | null>(null);
  private hoursDirty = false;
  private originalWeeklyHours: OpeningHourResponse[] = [];

  /** Comodidades selecionadas (chips do passo 1). */
  readonly selectedAmenities = signal<AmenityCode[]>([]);

  readonly searchingAddress = signal(false);
  readonly locating = signal(false);
  readonly locationFeedback = signal<LocationFeedback | null>(null);
  readonly manualCoordsOpen = signal(false);

  readonly form = this.fb.group(
    {
      name: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(120)]],
      address: ['', [Validators.required, Validators.maxLength(250)]],
      neighborhood: ['', [Validators.maxLength(80)]],
      // Centro de Santos como ponto de partida; o pino no mapa ajusta.
      latitude: [SANTOS_CENTER.latitude, [Validators.required, Validators.min(-90), Validators.max(90)]],
      longitude: [SANTOS_CENTER.longitude, [Validators.required, Validators.min(-180), Validators.max(180)]],
      phone: ['', [Validators.maxLength(20)]],
      whatsApp: ['', [Validators.maxLength(20)]],
      priceTable: this.fb.nonNullable.group({
        firstHour: [0, [Validators.required, Validators.min(0)]],
        additionalHour: [0, [Validators.required, Validators.min(0)]],
        dailyRate: [null as number | null, [Validators.min(0)]],
        monthlyRate: [null as number | null, [Validators.min(0)]],
      }),
      totalSpots: [0, [Validators.required, Validators.min(0)]],
      availableSpots: [null as number | null, [Validators.min(0)]],
    },
    { validators: spotsCoherent },
  );

  constructor() {
    // O formulário só entra no DOM depois do skeleton (edição), então o mapa
    // nasce quando o elemento aparece — já com as coordenadas carregadas.
    effect(() => {
      const element = this.mapEl()?.nativeElement;
      if (element && !this.map) this.initMap(element);
    });
  }

  ngOnInit(): void {
    // Editar latitude/longitude na mão move o pino (com debounce).
    this.subscriptions.add(
      merge(this.form.controls.latitude.valueChanges, this.form.controls.longitude.valueChanges)
        .pipe(debounceTime(500))
        .subscribe(() => this.syncMarkerFromForm()),
    );

    const id = this.route.snapshot.paramMap.get('id');
    if (!id) return;
    this.editingId.set(id);
    this.loading.set(true);
    this.service.getById(id).subscribe({
      next: (lot) => {
        this.form.patchValue({
          name: lot.name,
          address: lot.address,
          neighborhood: lot.neighborhood ?? '',
          latitude: lot.latitude,
          longitude: lot.longitude,
          phone: lot.phone ?? '',
          whatsApp: lot.whatsApp ?? '',
          priceTable: lot.priceTable,
          totalSpots: lot.availability.totalSpots,
          availableSpots: lot.availability.availableSpots,
        });
        this.currentPhotoUrl.set(lot.photoUrl);
        this.selectedAmenities.set([...(lot.amenities ?? [])]);
        this.loadWeeklyHours(lot.weeklyHours ?? []);
        this.loading.set(false);
      },
      error: (err: unknown) => {
        this.loading.set(false);
        this.error.set(apiErrorMessage(err, 'Não foi possível carregar o estacionamento.'));
      },
    });
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.subscriptions.unsubscribe();
    this.geocodeAbort?.abort();
    this.revokePhotoPreview();
    this.map?.remove();
    this.map = null;
    this.marker = null;
  }

  // ----- seletor de localização -----

  private initMap(element: HTMLDivElement): void {
    const { latitude, longitude } = this.form.getRawValue();
    const start = validCoordinates(latitude, longitude)
      ? { latitude: Number(latitude), longitude: Number(longitude) }
      : SANTOS_CENTER;

    this.map = L.map(element, {
      // Sem zoom na roda do mouse: rolar a página não fica preso no mapa.
      scrollWheelZoom: false,
      keyboard: true,
    }).setView([start.latitude, start.longitude], this.editingId() ? 16 : 14);

    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>',
    }).addTo(this.map);

    this.marker = L.marker([start.latitude, start.longitude], {
      draggable: true,
      keyboard: true,
      title: 'Localização do estacionamento — arraste para ajustar',
      icon: L.divIcon({
        className: 'parking-pin-wrap',
        // HTML estático (só classes nossas) — nenhum dado do usuário entra aqui.
        html: '<span class="parking-pin is-picker"><span>P</span></span>',
        iconSize: [36, 44],
        iconAnchor: [18, 42],
      }),
    }).addTo(this.map);

    this.map.on('click', (event: L.LeafletMouseEvent) => {
      this.locationFeedback.set(null);
      this.setCoordinates(event.latlng.lat, event.latlng.lng);
    });
    this.marker.on('drag', () => {
      const latLng = this.marker?.getLatLng();
      if (latLng) this.writeCoordinates(latLng.lat, latLng.lng);
    });
    this.marker.on('dragend', () => {
      const latLng = this.marker?.getLatLng();
      if (!latLng) return;
      this.locationFeedback.set(null);
      this.writeCoordinates(latLng.lat, latLng.lng);
    });

    // O container acabou de aparecer (skeleton -> formulário): recalcula o tamanho.
    requestAnimationFrame(() => this.map?.invalidateSize());
  }

  /** Atualiza form + pino; opcionalmente recentraliza o mapa. */
  private setCoordinates(
    latitude: number,
    longitude: number,
    options: { recenter?: boolean; zoom?: number } = {},
  ): void {
    this.writeCoordinates(latitude, longitude);
    this.marker?.setLatLng([latitude, longitude]);
    if (options.recenter && this.map) {
      this.map.setView(
        [latitude, longitude],
        options.zoom ?? Math.max(this.map.getZoom(), 16),
        { animate: true },
      );
    }
  }

  private writeCoordinates(latitude: number, longitude: number): void {
    // emitEvent: false evita o vai-e-volta com a sincronização manual.
    this.form.patchValue(
      { latitude: round6(latitude), longitude: round6(longitude) },
      { emitEvent: false },
    );
    this.form.controls.latitude.markAsDirty();
    this.form.controls.latitude.markAsTouched();
    this.form.controls.longitude.markAsDirty();
    this.form.controls.longitude.markAsTouched();
  }

  /** Latitude/longitude digitadas na mão movem o pino; valor inválido é ignorado. */
  private syncMarkerFromForm(): void {
    if (!this.map || !this.marker) return;
    const { latitude, longitude } = this.form.getRawValue();
    if (!validCoordinates(latitude, longitude)) return;
    const lat = Number(latitude);
    const lng = Number(longitude);
    const current = this.marker.getLatLng();
    if (Math.abs(current.lat - lat) < 1e-9 && Math.abs(current.lng - lng) < 1e-9) return;
    this.marker.setLatLng([lat, lng]);
    this.map.panTo([lat, lng], { animate: true });
  }

  onManualCoordsToggle(event: Event): void {
    this.manualCoordsOpen.set((event.target as HTMLDetailsElement).open);
  }

  /**
   * Busca explícita do endereço no Nominatim (OpenStreetMap).
   * Só roda no clique — nada de autocomplete a cada tecla — e usa fetch
   * nativo para o interceptor de auth nunca mandar o JWT para fora.
   */
  async searchAddressOnMap(): Promise<void> {
    if (this.searchingAddress() || this.locating()) return;
    const address = this.form.controls.address.value?.trim() ?? '';
    const neighborhood = this.form.controls.neighborhood.value?.trim() ?? '';
    if (!address) {
      this.form.controls.address.markAsTouched();
      this.locationFeedback.set({
        kind: 'error',
        text: 'Preencha o endereço primeiro, aí eu procuro ele no mapa.',
      });
      return;
    }

    const query = [address, neighborhood, 'Santos', 'SP', 'Brasil'].filter(Boolean).join(', ');
    const params = new URLSearchParams({
      q: query,
      format: 'jsonv2',
      limit: '1',
      countrycodes: 'br',
      viewbox: SANTOS_VIEWBOX,
      'accept-language': 'pt-BR',
    });

    this.searchingAddress.set(true);
    this.locationFeedback.set(null);
    const controller = new AbortController();
    this.geocodeAbort = controller;
    const timeout = setTimeout(() => controller.abort(), 10_000);
    try {
      const response = await fetch(`https://nominatim.openstreetmap.org/search?${params}`, {
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });
      if (!response.ok) throw new Error(`Nominatim respondeu ${response.status}`);
      const results = (await response.json()) as NominatimResult[];
      if (this.destroyed) return;

      const first = Array.isArray(results) ? results[0] : undefined;
      const latitude = Number(first?.lat);
      const longitude = Number(first?.lon);
      const inRegion =
        Number.isFinite(latitude) &&
        Number.isFinite(longitude) &&
        latitude >= SANTOS_REGION.minLat &&
        latitude <= SANTOS_REGION.maxLat &&
        longitude >= SANTOS_REGION.minLng &&
        longitude <= SANTOS_REGION.maxLng;

      if (!first || !inRegion) {
        this.locationFeedback.set({
          kind: 'error',
          text: 'Não encontrei esse endereço em Santos. Confira rua, número e bairro — ou marque o local direto no mapa.',
        });
        return;
      }

      this.setCoordinates(latitude, longitude, { recenter: true, zoom: 17 });
      this.locationFeedback.set({
        kind: 'success',
        text: 'Endereço encontrado no mapa. Confira o pino e arraste se precisar ajustar a entrada.',
      });
    } catch {
      if (this.destroyed) return;
      this.locationFeedback.set({
        kind: 'error',
        text: 'Não consegui buscar o endereço agora (rede ou serviço do mapa). Você pode marcar o local direto no mapa.',
      });
    } finally {
      clearTimeout(timeout);
      if (this.geocodeAbort === controller) this.geocodeAbort = null;
      if (!this.destroyed) this.searchingAddress.set(false);
    }
  }

  useMyLocation(): void {
    if (this.locating() || this.searchingAddress()) return;
    if (!navigator.geolocation) {
      this.locationFeedback.set({
        kind: 'error',
        text: 'Seu navegador não oferece localização. Sem problema: marque o local direto no mapa.',
      });
      return;
    }
    this.locating.set(true);
    this.locationFeedback.set(null);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        if (this.destroyed) return;
        this.locating.set(false);
        this.setCoordinates(position.coords.latitude, position.coords.longitude, {
          recenter: true,
          zoom: 17,
        });
        this.locationFeedback.set({
          kind: 'success',
          text: 'Pino colocado na sua localização. Arraste para ajustar a entrada, se precisar.',
        });
      },
      (geoError) => {
        if (this.destroyed) return;
        this.locating.set(false);
        this.locationFeedback.set({
          kind: 'error',
          text:
            geoError.code === geoError.PERMISSION_DENIED
              ? 'Você não autorizou a localização. Sem problema: marque o local direto no mapa.'
              : 'Não consegui obter sua localização agora. Marque o local direto no mapa.',
        });
      },
      { timeout: 10000, maximumAge: 60000 },
    );
  }


  // ----- horário de funcionamento -----

  /** Agrupa os 7 dias salvos nos três grupos do editor. */
  private loadWeeklyHours(weeklyHours: OpeningHourResponse[]): void {
    this.originalWeeklyHours = weeklyHours;
    this.hoursDirty = false;
    this.hoursError.set(null);

    if (weeklyHours.length === 0) {
      this.hoursEnabled.set(false);
      this.hoursGroups.set(defaultHoursGroups());
      this.hoursDivergent.set(false);
      return;
    }

    const byDay = new Map(weeklyHours.map((hour) => [hour.dayOfWeek, hour]));
    const weekdays = [1, 2, 3, 4, 5].map((day) => byDay.get(day));
    this.hoursDivergent.set(
      weekdays.some((entry) => !entry || !sameEntry(entry, weekdays[0]!)),
    );
    this.hoursEnabled.set(true);
    this.hoursGroups.set(
      defaultHoursGroups().map((group) =>
        groupFromEntry(group, byDay.get(group.days[0])),
      ),
    );
  }

  onHoursEnabledChange(event: Event): void {
    this.hoursEnabled.set((event.target as HTMLInputElement).checked);
    this.hoursDirty = true;
    this.hoursError.set(null);
  }

  onHoursModeChange(group: HoursGroup, event: Event): void {
    const mode = (event.target as HTMLSelectElement).value as HoursMode;
    this.updateHoursGroup(group.key, { mode });
  }

  onHoursTimeChange(group: HoursGroup, field: 'opensAt' | 'closesAt', event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.updateHoursGroup(group.key, { [field]: value });
  }

  private updateHoursGroup(key: HoursGroup['key'], changes: Partial<HoursGroup>): void {
    this.hoursGroups.update((groups) =>
      groups.map((group) => (group.key === key ? { ...group, ...changes } : group)),
    );
    this.hoursDirty = true;
    this.hoursError.set(null);
  }

  /**
   * Monta o weeklyHours do payload. Retorna null (e marca hoursError) se
   * algum grupo personalizado estiver incompleto ou com abertura = fechamento.
   */
  private buildWeeklyHours(): OpeningHourRequest[] | null {
    if (!this.hoursEnabled()) return []; // remove o horário (ou segue sem)
    if (!this.hoursDirty && this.originalWeeklyHours.length > 0) {
      // Não mexeu na seção: reenvia o horário salvo como está, mesmo se
      // os dias úteis divergirem entre si.
      return this.originalWeeklyHours.map((hour) => ({ ...hour }));
    }

    const weeklyHours: OpeningHourRequest[] = [];
    for (const group of this.hoursGroups()) {
      if (group.mode === 'custom') {
        if (!group.opensAt || !group.closesAt) {
          this.hoursError.set(
            `Informe o horário de abertura e fechamento de ${group.label.toLowerCase()}, ` +
              'ou escolha Fechado/24 horas.',
          );
          return null;
        }
        if (group.opensAt === group.closesAt) {
          this.hoursError.set(
            `Em ${group.label.toLowerCase()}, abertura e fechamento estão iguais. ` +
              'Se funciona o dia todo, escolha 24 horas.',
          );
          return null;
        }
      }
      for (const dayOfWeek of group.days) {
        weeklyHours.push({
          dayOfWeek,
          opensAt: group.mode === 'custom' ? group.opensAt : null,
          closesAt: group.mode === 'custom' ? group.closesAt : null,
          isClosed: group.mode === 'closed',
          is24Hours: group.mode === '24h',
        });
      }
    }
    return weeklyHours;
  }

  // ----- comodidades -----

  onAmenityToggle(code: AmenityCode): void {
    this.selectedAmenities.update((selected) =>
      selected.includes(code)
        ? selected.filter((item) => item !== code)
        : [...selected, code],
    );
  }

  // ----- foto de capa -----

  onPhotoSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = ''; // permite escolher o mesmo arquivo de novo depois
    if (!file) return;

    if (!PHOTO_ACCEPTED_TYPES.includes(file.type)) {
      this.photoError.set('Formato não aceito. Envie uma imagem JPEG, PNG ou WebP.');
      return;
    }
    if (file.size > PHOTO_MAX_BYTES) {
      this.photoError.set('A foto deve ter no máximo 5 MB.');
      return;
    }

    this.photoError.set(null);
    this.photoRemovalPending.set(false);
    this.selectedPhoto.set(file);
    this.revokePhotoPreview();
    this.photoPreviewUrl.set(URL.createObjectURL(file));
  }

  /** Desfaz a escolha ou marca a foto atual para remoção ao salvar. */
  removePhoto(): void {
    this.photoError.set(null);
    if (this.selectedPhoto()) {
      this.selectedPhoto.set(null);
      this.revokePhotoPreview();
      this.photoPreviewUrl.set(null);
      return;
    }
    if (this.currentPhotoUrl()) this.photoRemovalPending.set(true);
  }

  /** Volta atrás na remoção marcada (antes de salvar). */
  undoPhotoRemoval(): void {
    this.photoRemovalPending.set(false);
  }

  private revokePhotoPreview(): void {
    const preview = this.photoPreviewUrl();
    if (preview) URL.revokeObjectURL(preview);
  }

  /**
   * Depois de criar/editar: envia a foto escolhida ou aplica a remoção.
   * Se falhar, o cadastro já está salvo — avisa e fica na tela (na criação,
   * o formulário passa a editar o registro criado, sem duplicar).
   */
  private async applyPhotoChange(parkingLotId: string): Promise<boolean> {
    const file = this.selectedPhoto();
    try {
      if (file) {
        const updated = await firstValueFrom(this.service.uploadPhoto(parkingLotId, file));
        this.currentPhotoUrl.set(updated.photoUrl);
        this.selectedPhoto.set(null);
        this.revokePhotoPreview();
        this.photoPreviewUrl.set(null);
      } else if (this.photoRemovalPending()) {
        const updated = await firstValueFrom(this.service.removePhoto(parkingLotId));
        this.currentPhotoUrl.set(updated.photoUrl);
        this.photoRemovalPending.set(false);
      }
      return true;
    } catch (err) {
      this.error.set(
        `Estacionamento salvo, mas a foto não foi ${file ? 'enviada' : 'removida'}: ` +
          `${apiErrorMessage(err, 'erro inesperado.')} Tente salvar de novo.`,
      );
      return false;
    }
  }

  async submit(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      // Erro de coordenada mora dentro da seção recolhível: abre para aparecer.
      if (this.form.controls.latitude.invalid || this.form.controls.longitude.invalid) {
        this.manualCoordsOpen.set(true);
      }
      return;
    }
    const weeklyHours = this.buildWeeklyHours();
    if (weeklyHours === null) return; // hoursError já explica na seção

    const value = this.form.getRawValue();
    const emptyToNull = (text: string | null): string | null => {
      const trimmed = text?.trim();
      return trimmed ? trimmed : null;
    };
    const request: UpsertParkingLotRequest = {
      name: value.name!.trim(),
      address: value.address!.trim(),
      neighborhood: emptyToNull(value.neighborhood),
      latitude: Number(value.latitude),
      longitude: Number(value.longitude),
      phone: emptyToNull(value.phone),
      whatsApp: emptyToNull(value.whatsApp),
      // Texto livre legado não é mais editado aqui; null preserva o atual.
      openingHours: null,
      weeklyHours,
      amenities: [...this.selectedAmenities()],
      priceTable: {
        firstHour: Number(value.priceTable.firstHour),
        additionalHour: Number(value.priceTable.additionalHour),
        dailyRate: value.priceTable.dailyRate === null ? null : Number(value.priceTable.dailyRate),
        monthlyRate: value.priceTable.monthlyRate === null ? null : Number(value.priceTable.monthlyRate),
      },
      totalSpots: Math.trunc(Number(value.totalSpots)),
      availableSpots:
        value.availableSpots === null ? null : Math.trunc(Number(value.availableSpots)),
    };

    this.saving.set(true);
    this.error.set(null);
    const id = this.editingId();
    try {
      const saved = await firstValueFrom(
        id ? this.service.update(id, request) : this.service.create(request),
      );
      // Criou agora: daqui em diante o formulário edita esse registro,
      // para uma nova tentativa (ex.: foto falhou) não duplicar o cadastro.
      this.editingId.set(saved.id);
      this.currentPhotoUrl.set(saved.photoUrl);
      if (await this.applyPhotoChange(saved.id)) {
        void this.router.navigate(['/meus-estacionamentos']);
      }
    } catch (err) {
      this.error.set(apiErrorMessage(err, 'Não foi possível salvar o estacionamento.'));
    } finally {
      this.saving.set(false);
    }
  }
}
