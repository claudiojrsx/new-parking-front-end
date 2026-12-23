import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { PublicParkingLotResponse, PublicParkingSearchParams } from '../shared/models';

/** Busca pública de estacionamentos (sem login): GET /public/parking-lots. */
@Injectable({ providedIn: 'root' })
export class PublicParkingService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiUrl}/public/parking-lots`;

  search(params: PublicParkingSearchParams): Observable<PublicParkingLotResponse[]> {
    let httpParams = new HttpParams();
    if (params.search?.trim()) httpParams = httpParams.set('search', params.search.trim());
    if (params.neighborhood?.trim())
      httpParams = httpParams.set('neighborhood', params.neighborhood.trim());
    if (params.latitude !== undefined && params.longitude !== undefined) {
      httpParams = httpParams
        .set('latitude', params.latitude)
        .set('longitude', params.longitude);
    }
    if (params.radiusKm !== undefined) httpParams = httpParams.set('radiusKm', params.radiusKm);
    if (params.onlyAvailable) httpParams = httpParams.set('onlyAvailable', true);
    if (params.onlyOpenNow) httpParams = httpParams.set('onlyOpenNow', true);
    if (params.amenities?.length)
      httpParams = httpParams.set('amenities', params.amenities.join(','));
    if (params.sort) httpParams = httpParams.set('sort', params.sort);

    return this.http.get<PublicParkingLotResponse[]>(this.baseUrl, { params: httpParams });
  }

  /** Detalhe público compartilhável (GET /public/parking-lots/{id}); 404 se inativo/inexistente. */
  getById(id: string): Observable<PublicParkingLotResponse> {
    return this.http.get<PublicParkingLotResponse>(`${this.baseUrl}/${id}`);
  }
}
