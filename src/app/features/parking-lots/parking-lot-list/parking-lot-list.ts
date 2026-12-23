import { CurrencyPipe, DatePipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { apiErrorMessage } from '../../../core/api-error';
import { ParkingLotsService } from '../../../core/parking-lots.service';
import { ParkingLotResponse } from '../../../shared/models';
import { AmenityChips } from '../../../shared/amenities';
import { OpeningBadge } from '../../../shared/opening-badge';
import { ParkingPhoto } from '../../../shared/parking-photo';

@Component({
  selector: 'app-parking-lot-list',
  imports: [CurrencyPipe, DatePipe, FormsModule, RouterLink, ParkingPhoto, OpeningBadge, AmenityChips],
  templateUrl: './parking-lot-list.html',
  styleUrl: './parking-lot-list.css',
})
export class ParkingLotList implements OnInit {
  private readonly service = inject(ParkingLotsService);

  readonly lots = signal<ParkingLotResponse[]>([]);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly feedback = signal<string | null>(null);
  /** Ids com PATCH de disponibilidade em andamento. */
  readonly savingIds = signal<ReadonlySet<string>>(new Set());
  readonly deletingId = signal<string | null>(null);
  readonly confirmDeleteId = signal<string | null>(null);
  /** Valor digitado no campo de vagas livres, por estacionamento. */
  readonly drafts: Record<string, number> = {};

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.service.listMine().subscribe({
      next: (lots) => {
        this.lots.set(lots);
        for (const lot of lots) this.drafts[lot.id] = lot.availability.availableSpots;
        this.loading.set(false);
      },
      error: (err: unknown) => {
        this.loading.set(false);
        this.error.set(apiErrorMessage(err, 'Não foi possível carregar seus estacionamentos.'));
      },
    });
  }

  occupancy(lot: ParkingLotResponse): number {
    const { totalSpots, availableSpots } = lot.availability;
    if (totalSpots <= 0) return 0;
    return Math.round(((totalSpots - availableSpots) / totalSpots) * 100);
  }

  /** Botões +/- : atualização otimista com rollback em erro. */
  changeSpots(lot: ParkingLotResponse, delta: number): void {
    const next = lot.availability.availableSpots + delta;
    this.saveSpots(lot, next);
  }

  applyDraft(lot: ParkingLotResponse): void {
    const value = this.drafts[lot.id];
    if (value === undefined || value === null || Number.isNaN(value)) return;
    this.saveSpots(lot, Math.trunc(value));
  }

  private saveSpots(lot: ParkingLotResponse, next: number): void {
    const total = lot.availability.totalSpots;
    const clamped = Math.max(0, Math.min(total, next));
    if (clamped === lot.availability.availableSpots || this.savingIds().has(lot.id)) {
      this.drafts[lot.id] = lot.availability.availableSpots;
      return;
    }

    const previous = lot.availability;
    this.feedback.set(null);
    this.error.set(null);
    this.setSaving(lot.id, true);
    // Otimista: reflete na tela antes da resposta.
    this.patchLot(lot.id, { ...previous, availableSpots: clamped });
    this.drafts[lot.id] = clamped;

    this.service.updateAvailability(lot.id, { availableSpots: clamped }).subscribe({
      next: (availability) => {
        this.patchLot(lot.id, availability);
        this.drafts[lot.id] = availability.availableSpots;
        this.setSaving(lot.id, false);
        this.feedback.set(`Vagas de “${lot.name}” atualizadas: ${availability.availableSpots} livres.`);
      },
      error: (err: unknown) => {
        // Rollback
        this.patchLot(lot.id, previous);
        this.drafts[lot.id] = previous.availableSpots;
        this.setSaving(lot.id, false);
        this.error.set(apiErrorMessage(err, 'Não foi possível atualizar as vagas.'));
      },
    });
  }

  private patchLot(id: string, availability: ParkingLotResponse['availability']): void {
    this.lots.update((lots) =>
      lots.map((lot) => (lot.id === id ? { ...lot, availability } : lot)),
    );
  }

  private setSaving(id: string, saving: boolean): void {
    this.savingIds.update((ids) => {
      const next = new Set(ids);
      if (saving) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  askDelete(id: string): void {
    this.confirmDeleteId.set(id);
  }

  cancelDelete(): void {
    this.confirmDeleteId.set(null);
  }

  delete(lot: ParkingLotResponse): void {
    this.deletingId.set(lot.id);
    this.error.set(null);
    this.service.delete(lot.id).subscribe({
      next: () => {
        this.lots.update((lots) => lots.filter((item) => item.id !== lot.id));
        this.deletingId.set(null);
        this.confirmDeleteId.set(null);
        this.feedback.set(`“${lot.name}” foi excluído.`);
      },
      error: (err: unknown) => {
        this.deletingId.set(null);
        this.error.set(apiErrorMessage(err, 'Não foi possível excluir o estacionamento.'));
      },
    });
  }
}
