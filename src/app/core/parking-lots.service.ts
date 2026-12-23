import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import {
  AvailabilityResponse,
  ParkingLotResponse,
  UpdateAvailabilityRequest,
  UpsertParkingLotRequest,
} from '../shared/models';

@Injectable({ providedIn: 'root' })
export class ParkingLotsService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiUrl}/parking-lots`;

  listMine(): Observable<ParkingLotResponse[]> {
    return this.http.get<ParkingLotResponse[]>(this.baseUrl);
  }

  getById(id: string): Observable<ParkingLotResponse> {
    return this.http.get<ParkingLotResponse>(`${this.baseUrl}/${id}`);
  }

  create(request: UpsertParkingLotRequest): Observable<ParkingLotResponse> {
    return this.http.post<ParkingLotResponse>(this.baseUrl, request);
  }

  update(id: string, request: UpsertParkingLotRequest): Observable<ParkingLotResponse> {
    return this.http.put<ParkingLotResponse>(`${this.baseUrl}/${id}`, request);
  }

  delete(id: string): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${id}`);
  }

  updateAvailability(id: string, request: UpdateAvailabilityRequest): Observable<AvailabilityResponse> {
    return this.http.patch<AvailabilityResponse>(`${this.baseUrl}/${id}/availability`, request);
  }

  /** Envia/substitui a foto de capa (JPEG, PNG ou WebP, até 5 MB). */
  uploadPhoto(id: string, file: File): Observable<ParkingLotResponse> {
    const formData = new FormData();
    formData.append('file', file);
    // Sem header Content-Type: o HttpClient/navegador define o
    // multipart/form-data com o boundary correto.
    return this.http.post<ParkingLotResponse>(`${this.baseUrl}/${id}/photo`, formData);
  }

  /** Remove a foto de capa. */
  removePhoto(id: string): Observable<ParkingLotResponse> {
    return this.http.delete<ParkingLotResponse>(`${this.baseUrl}/${id}/photo`);
  }
}
