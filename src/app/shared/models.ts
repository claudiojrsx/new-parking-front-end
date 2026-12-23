/** Models espelhando os DTOs de Parking.Application/Dtos do backend. */

import type { AmenityCode } from './amenities';

export type { AmenityCode };

export interface RegisterRequest {
  name: string;
  email: string;
  password: string;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface ForgotPasswordRequest {
  email: string;
}

export interface ResetPasswordRequest {
  token: string;
  newPassword: string;
}

/** Resposta simples dos fluxos de recuperação de senha. */
export interface MessageResponse {
  message: string;
}

export interface UserResponse {
  id: string;
  name: string;
  email: string;
}

export interface AuthResponse {
  token: string;
  expiresAt: string;
  user: UserResponse;
}

export interface PriceTableRequest {
  firstHour: number;
  additionalHour: number;
  dailyRate: number | null;
  monthlyRate: number | null;
}

/**
 * Horário de um dia da semana (dayOfWeek: 0 = domingo … 6 = sábado).
 * Fechado, 24 horas ou personalizado com opensAt/closesAt "HH:mm"
 * (fechar antes de abrir = virada de madrugada, ex.: 18:00–02:00).
 */
export interface OpeningHourRequest {
  dayOfWeek: number;
  opensAt: string | null;
  closesAt: string | null;
  isClosed: boolean;
  is24Hours: boolean;
}

export type OpeningHourResponse = OpeningHourRequest;

export interface UpsertParkingLotRequest {
  name: string;
  address: string;
  neighborhood: string | null;
  latitude: number;
  longitude: number;
  phone: string | null;
  whatsApp: string | null;
  /** Texto livre legado; o front não edita mais (null preserva o atual na edição). */
  openingHours: string | null;
  /**
   * Horário estruturado: null = não mexe; [] = remove;
   * 7 dias = substitui a semana inteira.
   */
  weeklyHours: OpeningHourRequest[] | null;
  /**
   * Comodidades pelos códigos da API (covered, pix...). Na edição,
   * null = não mexe; [] limpa; lista preenchida substitui o conjunto.
   */
  amenities: AmenityCode[] | null;
  priceTable: PriceTableRequest;
  totalSpots: number;
  availableSpots: number | null;
}

export interface UpdateAvailabilityRequest {
  availableSpots: number;
}

export interface PriceTableResponse {
  firstHour: number;
  additionalHour: number;
  dailyRate: number | null;
  monthlyRate: number | null;
}

export interface AvailabilityResponse {
  totalSpots: number;
  availableSpots: number;
  updatedAt: string;
}

export interface ParkingLotResponse {
  id: string;
  ownerId: string;
  name: string;
  address: string;
  neighborhood: string | null;
  latitude: number;
  longitude: number;
  phone: string | null;
  whatsApp: string | null;
  openingHours: string | null;
  photoUrl: string | null;
  /** Comodidades pelos códigos da API; vazio = nenhuma. */
  amenities: AmenityCode[];
  isActive: boolean;
  priceTable: PriceTableResponse;
  availability: AvailabilityResponse;
  /** Horário estruturado (segunda a domingo); vazio = não informado. */
  weeklyHours: OpeningHourResponse[];
  /** Aberto agora (America/Sao_Paulo); null = horário não informado. */
  isOpenNow: boolean | null;
  openingStatusLabel: string | null;
  todayHoursLabel: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Visão pública de um estacionamento (GET /public/parking-lots) — sem dados do dono. */
export interface PublicParkingLotResponse {
  id: string;
  name: string;
  address: string;
  neighborhood: string | null;
  latitude: number;
  longitude: number;
  phone: string | null;
  whatsApp: string | null;
  openingHours: string | null;
  photoUrl: string | null;
  /** Comodidades pelos códigos da API; vazio = nenhuma. */
  amenities: AmenityCode[];
  priceTable: PriceTableResponse;
  availability: AvailabilityResponse;
  /** Horário estruturado (segunda a domingo); vazio = não informado. */
  weeklyHours: OpeningHourResponse[];
  /** Aberto agora (America/Sao_Paulo); null = horário não informado. */
  isOpenNow: boolean | null;
  /** Ex.: "Aberto agora · fecha às 22:00", "Fechado · abre amanhã às 08:00". */
  openingStatusLabel: string | null;
  /** Horário de hoje: "08:00–22:00", "24 horas" ou "Fechado". */
  todayHoursLabel: string | null;
  /** Distância em km até o ponto de referência da busca; null sem coordenadas. */
  distanceKm: number | null;
}

export interface PublicParkingSearchParams {
  search?: string;
  neighborhood?: string;
  latitude?: number;
  longitude?: number;
  radiusKm?: number;
  onlyAvailable?: boolean;
  onlyOpenNow?: boolean;
  /** Comodidades exigidas (lógica E: precisa ter todas). */
  amenities?: AmenityCode[];
  /** distance | priceAsc | priceDesc | name; omitido = padrão da API. */
  sort?: string;
}
